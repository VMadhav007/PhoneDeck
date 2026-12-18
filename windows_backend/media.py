"""Windows system media sessions, sharing one manager across USB and Wi-Fi."""
import asyncio
import base64
import hashlib
import json
from datetime import datetime, timezone
from io import BytesIO

from playback_core import PlaybackBase
from . import audio, runtime


class MediaError(Exception):
    pass


async def thumbnail(reference):
    if not reference:
        return ""
    from PIL import Image
    from winrt.windows.storage.streams import DataReader
    stream = await reference.open_read_async()
    try:
        if not 0 < stream.size <= 2 * 1024 * 1024:
            return ""
        reader = DataReader(stream.get_input_stream_at(0))
        try:
            data = bytearray(await reader.load_async(stream.size))
            reader.read_bytes(data)
        finally:
            reader.close()
    finally:
        stream.close()
    with Image.open(BytesIO(data)) as image:
        if image.width * image.height > 4096 ** 2:
            return ""
        image.thumbnail((256, 256))
        output = BytesIO()
        image.convert("RGB").save(output, "JPEG", quality=82)
    return "data:image/jpeg;base64," + base64.b64encode(output.getvalue()).decode("ascii")


def micros(duration):
    return round(duration.total_seconds() * 1_000_000)


def snapshot(session, info, timeline, props):
    player = session.source_app_user_model_id
    name = player.split("!")[0].split("_")[0].split("\\")[-1].removesuffix(".exe")
    status = {"PLAYING": "Playing", "PAUSED": "Paused"}.get(info.playback_status.name, "Stopped")
    length = max(0, micros(timeline.end_time - timeline.start_time))
    position = micros(timeline.position - timeline.start_time)
    rate = info.playback_rate or 1.
    if status == "Playing":
        updated = timeline.last_updated_time
        age = (datetime.now(timezone.utc) - updated.replace(tzinfo=updated.tzinfo or timezone.utc))
        if 0 <= age.total_seconds() <= 86400:
            position += round(micros(age) * rate)
    artist = props.artist or props.album_artist or ""
    title = props.title or "Unknown track"
    album = props.album_title or ""
    key = json.dumps([player, title, artist, album, length, props.track_number])
    track = hashlib.sha256(key.encode()).hexdigest()[:32]
    controls = info.controls
    return dict(player=player, source="Spotify" if "spotify" in player.lower() else name,
                status=status, track=track, title=title, artist=artist, artists=[artist],
                album=album, length=length, position=max(0, min(length, position)), rate=rate,
                previous=controls.is_previous_enabled, next=controls.is_next_enabled,
                toggle=controls.is_play_pause_toggle_enabled or (
                    controls.is_pause_enabled if status == "Playing" else controls.is_play_enabled),
                seek=bool(length and controls.is_playback_position_enabled), adjustVolume=False)


class Sessions:
    manager = None
    changed = None
    cover_key = None
    cover = ""

    def __init__(self):
        self.listeners = []

    def notify(self, *_):
        if self.changed:
            self.changed()

    def clear(self):
        for remove, token in self.listeners:
            try:
                remove(token)
            except Exception:
                pass  # Player has already gone away.
        self.listeners.clear()

    def listen(self, obj, event):
        try:
            remove = getattr(obj, "remove_" + event)
            token = getattr(obj, "add_" + event)(self.notify)
            self.listeners.append((remove, token))
        except Exception:
            pass  # PlaybackBase still performs periodic corrections.

    async def select(self):
        if self.manager is None:
            from winrt.windows.media.control import GlobalSystemMediaTransportControlsSessionManager
            self.manager = await GlobalSystemMediaTransportControlsSessionManager.request_async()
        if self.changed:
            self.clear()
            self.listen(self.manager, "sessions_changed")
            self.listen(self.manager, "current_session_changed")
        best = None
        for session in self.manager.get_sessions():
            try:
                info = session.get_playback_info()
                player = session.source_app_user_model_id
                rank = ({"PLAYING": 2, "PAUSED": 1}.get(info.playback_status.name, 0),
                        "spotify" in player.lower())
                if self.changed:
                    self.listen(session, "playback_info_changed")
                if best is None or rank > best[0]:
                    best = rank, session, info
            except (OSError, AttributeError):
                continue
        if not best:
            return None
        _, session, info = best
        if self.changed:
            self.listen(session, "media_properties_changed")
            self.listen(session, "timeline_properties_changed")
        props = await session.try_get_media_properties_async()
        if not props:
            return None
        timeline = session.get_timeline_properties()
        return session, snapshot(session, info, timeline, props), props, timeline

    async def read(self, changed=None):
        if changed:
            self.changed = changed
        try:
            result = await audio.output()
        except Exception:
            result = {}
        try:
            selected = await self.select()
        except Exception:
            self.clear()
            self.manager = None
            if result:
                return result
            raise
        if selected:
            _, data, props, _ = selected
            if data["track"] != self.cover_key:
                try:
                    self.cover = await asyncio.wait_for(thumbnail(props.thumbnail), 1.5)
                except Exception:
                    self.cover = ""
                self.cover_key = data["track"]
            if "outputVolume" not in result:
                try:
                    volume = audio.player_volume(data["player"])
                    if volume is not None:
                        data.update(volume=volume, adjustVolume=True)
                except Exception:
                    pass
            result.update(data, art=self.cover)
        return result

    async def control(self, action, player, track, value):
        selected = await self.select()
        if not selected or selected[1]["player"] != player:
            raise MediaError("The active Windows player changed. Try again.")
        session, data, _, timeline = selected
        if action == "volume":
            if audio.player_volume(player, value) is None:
                raise MediaError("The player has no unique Windows mixer session.")
            return
        if action == "seek":
            if data["track"] != track or not data["seek"] or value > data["length"]:
                raise MediaError("This track changed or cannot seek there.")
            # The wire protocol uses microseconds. Windows uses 100 ns ticks.
            ok = await session.try_change_playback_position_async((micros(timeline.start_time) + value) * 10)
        else:
            methods = {"Play": session.try_play_async, "Pause": session.try_pause_async,
                       "Previous": session.try_skip_previous_async, "Next": session.try_skip_next_async}
            controls = session.get_playback_info().controls
            if (action in ("Play", "Pause") and controls.is_play_pause_toggle_enabled
                    and not getattr(controls, "is_" + action.lower() + "_enabled")):
                if (action == "Play") == (data["status"] == "Playing"):
                    return
                ok = await session.try_toggle_play_pause_async()
            else:
                ok = await methods[action]()
        if not ok:
            raise MediaError("The Windows player declined that command.")

    async def close(self):
        self.changed = None
        self.clear()
        self.manager = None


sessions = Sessions()


def state(changed=None):
    try:
        return runtime.run(sessions.read, changed)
    except Exception as error:
        raise MediaError("Windows media unavailable. Check playback and the Windows dependencies.") from error


def command(fields):
    action = fields.get("action", [""])[0]
    value = fields.get("value", [""])[0]
    player = fields.get("player", [""])[0]
    track = fields.get("track", [""])[0]
    if action in ("output-volume", "volume"):
        value = float(value)
        if not 0 <= value <= 1:
            raise ValueError
    elif action == "seek":
        if not value.isascii() or not value.isdigit() or not track or not player:
            raise ValueError
        value = int(value)
    elif action not in ("Play", "Pause", "Previous", "Next") or not player:
        raise ValueError
    try:
        if action == "output-volume":
            runtime.run(audio.output, action, value)
        else:
            runtime.run(sessions.control, action, player, track, value)
    except MediaError:
        raise
    except Exception as error:
        raise MediaError("Windows could not control playback or audio.") from error


class PlaybackFeed(PlaybackBase):
    _listen = None  # Event subscriptions run on the WinRT worker.

    def sample(self):
        return state(self.invalidate)

    def close(self):
        super().close()
        if sessions.changed:
            try:
                runtime.run(sessions.close, timeout=1)
            except Exception:
                pass
