"""Windows system media transport controls and default playback endpoint."""
import asyncio
import hashlib
import json
from datetime import datetime, timedelta, timezone

from desktop_media import MediaError

try:
    import comtypes
    from pycaw.pycaw import AudioUtilities
except ImportError:
    AudioUtilities = None

try:
    from winrt.runtime import ApartmentType, init_apartment, uninit_apartment
    from winrt.windows.media.control import GlobalSystemMediaTransportControlsSessionManager as SessionManager
except ImportError:
    SessionManager = None


def audio(action="read", level=None):
    if AudioUtilities is None:
        raise MediaError("Install requirements-windows.txt for Windows audio controls.")
    comtypes.CoInitialize()
    try:
        device = AudioUtilities.GetSpeakers()
        if device is None:
            raise MediaError("Select a playback device in Windows Sound settings.")
        volume = device.EndpointVolume
        if action == "mute":
            volume.SetMute(not volume.GetMute(), None)
        elif action == "output-volume":
            volume.SetMasterVolumeLevelScalar(level, None)
            if level > 0 and volume.GetMute():
                volume.SetMute(False, None)
        return {"outputVolume": volume.GetMasterVolumeLevelScalar(), "outputMuted": bool(volume.GetMute())}
    except (comtypes.COMError, OSError) as error:
        raise MediaError("The Windows audio output is unavailable.") from error
    finally:
        # Release endpoint interfaces before leaving this request's COM apartment.
        volume = device = None
        comtypes.CoUninitialize()


def session_request(*args):
    if SessionManager is None:
        raise MediaError("Install requirements-windows.txt for Windows media sessions.")
    try:
        init_apartment(ApartmentType.MULTI_THREADED)
        try:
            return asyncio.run(asyncio.wait_for(session_operation(*args), timeout=4))
        finally:
            uninit_apartment()
    except (OSError, RuntimeError) as error:
        raise MediaError("Windows could not reach the current media session.") from error


US = timedelta(microseconds=1)


async def session_operation(fields=None):
    manager = await SessionManager.request_async()
    session = manager.get_current_session()
    if not session:
        if fields is None:
            return {}
        raise MediaError("Start playback in a Windows media app.")
    player = session.source_app_user_model_id
    if fields is not None and fields.get("player") != [player]:
        raise MediaError("The current Windows media player changed.")
    if fields is not None and fields["action"] != ["seek"]:
        actions = {"Play": session.try_play_async, "Pause": session.try_pause_async,
                   "Previous": session.try_skip_previous_async, "Next": session.try_skip_next_async}
        if not await actions[fields["action"][0]]():
            raise MediaError("The Windows media player declined the command.")
        return

    meta = await session.try_get_media_properties_async()
    timeline = session.get_timeline_properties()
    info = session.get_playback_info()
    if timeline is None or info is None:
        raise MediaError("The Windows media session stopped providing playback information.")
    controls = info.controls
    title = meta.title if meta else ""
    artist = meta.artist if meta else ""
    album = meta.album_title if meta else ""
    start = timeline.start_time // US
    length = max(0, timeline.end_time // US - start)
    track = hashlib.sha256(json.dumps([player, title, artist, album, length]).encode()).hexdigest() if title else ""
    seek = bool(track and length and controls.is_playback_position_enabled
                and timeline.max_seek_time > timeline.min_seek_time)
    if fields is not None:
        value = fields.get("value", [""])[0]
        if not value.isascii() or not value.isdigit() or len(value) > 18:
            raise ValueError
        position = int(value)
        if not seek or fields.get("track") != [track]:
            raise MediaError("The track changed or seeking is unavailable.")
        absolute = start + position
        if (position > length or not 0 <= absolute * 10 < 2**63 or
                not timeline.min_seek_time // US <= absolute <= timeline.max_seek_time // US):
            raise ValueError
        if not await session.try_change_playback_position_async(absolute * 10):
            raise MediaError("The Windows media player declined the seek.")
        return

    status = info.playback_status.name.title()
    rate = info.playback_rate if info.playback_rate is not None else 1.0
    position = timeline.position // US - start
    if status == "Playing" and timeline.last_updated_time.year >= 1970:
        updated = timeline.last_updated_time.replace(tzinfo=timezone.utc)
        position += round(max(0, (datetime.now(timezone.utc) - updated) // US) * rate)
    return dict(player=player, source=player.split("!")[-1], status=status, track=track,
                title=title or "Unknown track", artist=artist, artists=[artist] if artist else [],
                album=album, length=length, position=max(0, min(position, length)), rate=rate,
                previous=controls.is_previous_enabled, next=controls.is_next_enabled,
                toggle=controls.is_pause_enabled if status == "Playing" else controls.is_play_enabled,
                seek=seek)


def state():
    try:
        output = audio()
    except MediaError:
        output = {}
    try:
        return {**output, **session_request()}
    except MediaError:
        if output:
            return output
        raise


def command(fields):
    action = fields.get("action", [])
    if action == ["output-volume"]:
        level = float(fields.get("value", [""])[0])
        if not 0 <= level <= 1:
            raise ValueError
        audio("output-volume", level)
    elif len(action) == 1 and action[0] in ("Play", "Pause", "Previous", "Next", "seek"):
        session_request(fields)
    else:
        raise ValueError
