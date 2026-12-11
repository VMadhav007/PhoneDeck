"""Deliver MPRIS playback changes and on-demand lyrics over PhoneDeck HTTP."""
import colorsys
import hashlib
import json
import secrets
from io import BytesIO
from threading import Condition, Lock, Thread
from time import monotonic
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

import desktop_media
from desktop_lyrics import Lyrics, USER_AGENT

PLAYING_CORRECTION = 5
IDLE_CORRECTION = 12


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def artwork_palette(art):
    try:
        from PIL import Image
    except ImportError:
        return {}

    try:
        url = urlsplit(art)
        host = url.hostname or ""
        if (url.scheme != "https" or url.username or url.password or url.port not in (None, 443)
                or not (host == "i.scdn.co" or host.endswith(".spotifycdn.com"))):
            return {}
        limit = 512 * 1024
        request = Request(art, headers={"User-Agent": USER_AGENT})
        with build_opener(NoRedirect).open(request, timeout=2) as response:
            body = response.read(limit + 1)
        if len(body) > limit:
            return {}
        with Image.open(BytesIO(body)) as image:
            if image.width * image.height > 2048 ** 2:
                return {}
            image.thumbnail((32, 32))
            colors = image.convert("RGB").quantize(colors=8).convert("RGB").getcolors()
        ranked = []
        colored_pixels = 0
        for count, rgb in colors:
            hue, saturation, value = colorsys.rgb_to_hsv(*(channel / 255 for channel in rgb))
            if saturation >= 0.24 and value >= 0.15:
                colored_pixels += count
                ranked.append((count * saturation * value, hue, saturation))
        # Keep monochrome artwork neutral. A small colored mark should not tint the whole cover.
        if colored_pixels < 0.12 * sum(count for count, _ in colors):
            return {"accent": "#d8d8d8", "secondary": "#929292"}
        ranked.sort(reverse=True)
        _, hue, saturation = ranked[0]
        secondary = next((h for _, h, _ in ranked if min(abs(h - hue), 1 - abs(h - hue)) > 0.09), (hue + 0.1) % 1)

        def color(h, s, v):
            return "#" + "".join(f"{round(c * 255):02x}" for c in colorsys.hsv_to_rgb(h, s, v))

        return {"accent": color(hue, max(0.58, saturation), 0.96),
                "secondary": color(secondary, 0.64, 0.82)}
    except (OSError, ValueError, Image.DecompressionBombError):
        return {}


class TrackLyrics:
    def __init__(self, media, lyrics):
        self.media = media
        self.lyrics = lyrics
        self.lock = Lock()
        self.expires = 0
        self.result = None
        self.palette_lock = Lock()
        self.palette = None

    def load(self):
        with self.lock:
            if monotonic() < self.expires:
                return self.result
            if self.media["length"] > 0 and self.media["artist"]:
                self.result = self.lyrics.fetch(self.media)
            else:
                self.result = {"status": "unavailable"}
            self.expires = (float("inf") if self.result["status"] in ("ready", "instrumental")
                            else monotonic() + 60)
            return self.result


    def load_palette(self):
        with self.palette_lock:
            if self.palette is None:
                self.palette = artwork_palette(self.media.get("art") or "")
            return self.palette


class PlaybackFeed:
    def __init__(self, media=desktop_media):
        self.media = media
        self.changed = Condition()
        self.sample_lock = Lock()
        self.epoch = secrets.token_hex(6)
        self.revision = 0
        self.reading = None
        self.reading_at = 0
        self.current_track = None
        self.lyrics = Lyrics()
        self.closed = False
        self.loop = None
        self.worker = None

    def invalidate(self):
        with self.changed:
            self.revision += 1
            self.changed.notify_all()

    def _listen(self):
        try:
            from gi.repository import Gio, GLib
        except ImportError:
            return
        context = GLib.MainContext.new()
        context.push_thread_default()
        try:
            bus = Gio.bus_get_sync(Gio.BusType.SESSION)
            loop = GLib.MainLoop.new(context, False)
            subscriptions = (
                bus.signal_subscribe(None, desktop_media.PROPERTIES, "PropertiesChanged",
                                     desktop_media.PATH, desktop_media.PLAYER,
                                     Gio.DBusSignalFlags.NONE, self._event),
                bus.signal_subscribe(None, desktop_media.PLAYER, "Seeked", desktop_media.PATH,
                                     None, Gio.DBusSignalFlags.NONE, self._event),
                bus.signal_subscribe("org.freedesktop.DBus", "org.freedesktop.DBus", "NameOwnerChanged",
                                     "/org/freedesktop/DBus", desktop_media.PREFIX.rstrip("."),
                                     Gio.DBusSignalFlags.MATCH_ARG0_NAMESPACE, self._event),
            )
            try:
                with self.changed:
                    if self.closed:
                        return
                    self.loop = loop
                # Schedule closure on the same main context, including a close
                # that happens after publishing the loop but before run().
                loop.run()
            finally:
                for subscription in subscriptions:
                    bus.signal_unsubscribe(subscription)
        except GLib.Error:
            pass  # Low-frequency snapshots still work without the signal listener.
        finally:
            context.pop_thread_default()

    def _event(self, _bus, _sender, _path, _interface, signal, parameters):
        if signal == "PropertiesChanged":
            _, properties, invalidated = parameters.unpack()
            if not ((properties.keys() | set(invalidated)) - {"Position"}):
                return
        self.invalidate()

    def _token(self):
        return f"{self.epoch}-{self.revision}"

    def wait(self, since):
        with self.changed:
            if self.media is desktop_media and self.worker is None and not self.closed:
                self.worker = Thread(target=self._listen, name="PhoneDeck MPRIS", daemon=True)
                self.worker.start()
            if since == self._token() and self.reading:
                period = PLAYING_CORRECTION if self.reading.get("status") == "Playing" else IDLE_CORRECTION
                if self.media is not desktop_media:
                    period = 2  # Poll desktop players without an MPRIS signal listener.
                delay = max(0, period - (monotonic() - self.reading_at))
                self.changed.wait_for(lambda: self.closed or since != self._token(), timeout=delay)
        with self.sample_lock:
            with self.changed:
                token = self._token()
                if (self.reading and token == self.reading["event"] and monotonic() - self.reading_at < 0.25):
                    return self.reading
            state = self.media.state()
            state["event"] = token
            track_id = None
            if state.get("player") and state.get("title") != "Unknown track":
                metadata = [state.get(field) for field in ("player", "track", "title", "artist", "album", "length", "art")]
                track_id = hashlib.sha256(json.dumps(metadata).encode()).hexdigest()[:32]
                state["trackKey"] = track_id
            with self.changed:
                if not track_id:
                    self.current_track = None
                elif self.current_track is None or self.current_track.media["trackKey"] != track_id:
                    self.current_track = TrackLyrics(state, self.lyrics)
                self.reading = state
                self.reading_at = monotonic()
            return state

    def track_lyrics(self, track, palette=False):
        with self.changed:
            current = self.current_track
        if not current or current.media["trackKey"] != track:
            return {"status": "stale"}
        result = current.load_palette() if palette else current.load()
        with self.changed:
            return result if current is self.current_track else {"status": "stale"}

    def close(self):
        with self.changed:
            self.closed = True
            self.changed.notify_all()
            if self.loop:
                self.loop.get_context().invoke_full(0, self.loop.quit)
