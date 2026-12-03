"""Relative pointer input through the local GNOME desktop session."""

from math import isfinite
from threading import Lock, Timer
from time import monotonic


SERVICE = "org.gnome.Mutter.RemoteDesktop"
ROOT = "/org/gnome/Mutter/RemoteDesktop"
BUTTONS = {"left": 0x110, "right": 0x111}
IDLE_SECONDS = 30


class MouseError(Exception):
    pass


def parse_events(fields):
    raw = fields.get("event", [])
    if not 0 < len(raw) <= 16:
        raise ValueError("Invalid event count.")
    events = []
    for value in raw:
        kind, *parts = value.split(",")
        if kind in ("move", "scroll") and len(parts) == 2:
            dx, dy = map(float, parts)
            if not all(isfinite(delta) and abs(delta) <= 1600 for delta in (dx, dy)):
                raise ValueError("Invalid pointer displacement.")
            events.append((kind, dx, dy))
        elif kind == "click" and len(parts) == 1 and parts[0] in BUTTONS:
            events.append((kind, BUTTONS[parts[0]]))
        elif kind == "end-scroll" and not parts:
            events.append((kind,))
        else:
            raise ValueError("Invalid pointer event.")
    return events


class Mouse:
    def __init__(self):
        self.lock = Lock()
        self.session = None
        self.idle_timer = None
        self.last_input = 0
        try:
            from gi.repository import Gio, GLib
        except ImportError:
            self.error = "Install python3-gi on the GNOME desktop and restart PhoneDeck."
            return
        self.gio, self.glib = Gio, GLib
        self.error = "Mouse control requires the GNOME desktop session."
        try:
            self.bus = Gio.bus_get_sync(Gio.BusType.SESSION)
            reply = self.bus.call_sync(
                "org.freedesktop.DBus", "/org/freedesktop/DBus", "org.freedesktop.DBus",
                "NameHasOwner", GLib.Variant("(s)", (SERVICE,)), None, Gio.DBusCallFlags.NONE, 1500, None,
            )
            if reply.unpack()[0]:
                self.error = None
        except GLib.Error:
            pass

    def _call(self, path, interface, method, signature=None, values=()):
        arguments = self.glib.Variant(signature, values) if signature else None
        return self.bus.call_sync(
            SERVICE, path, interface, method, arguments, None, self.gio.DBusCallFlags.NONE, 1500, None,
        ).unpack()

    def _notify(self, method, signature=None, values=()):
        return self._call(self.session, SERVICE + ".Session", method, signature, values)

    def _start(self):
        self.session, = self._call(ROOT, SERVICE, "CreateSession")
        self._notify("Start")
        self._schedule_idle_check(IDLE_SECONDS)

    def _schedule_idle_check(self, delay):
        self.idle_timer = Timer(delay, self._expire)
        self.idle_timer.daemon = True
        self.idle_timer.start()

    def _expire(self):
        with self.lock:
            if self.session is None:
                return
            remaining = IDLE_SECONDS - (monotonic() - self.last_input)
            if remaining > 0:
                self._schedule_idle_check(remaining)
            else:
                self._close()

    def _close(self):
        if self.idle_timer is not None:
            self.idle_timer.cancel()
            self.idle_timer = None
        if self.session is not None:
            try:
                self._notify("Stop")
            except self.glib.Error:
                pass
            finally:
                self.session = None

    def close(self):
        with self.lock:
            self._close()

    def command(self, fields):
        events = parse_events(fields)
        if self.error:
            raise MouseError(self.error)
        with self.lock:
            try:
                for kind, *values in events:
                    if self.session is None:
                        if kind == "end-scroll":
                            continue
                        self._start()
                    if kind == "move":
                        self._notify("NotifyPointerMotionRelative", "(dd)", tuple(values))
                    elif kind == "scroll":
                        self._notify("NotifyPointerAxis", "(ddu)", (*values, 4))
                    elif kind == "end-scroll":
                        self._notify("NotifyPointerAxis", "(ddu)", (0.0, 0.0, 5))
                    else:
                        button, = values
                        self._notify("NotifyPointerButton", "(ib)", (button, True))
                        self._notify("NotifyPointerButton", "(ib)", (button, False))
                self.last_input = monotonic()
            except self.glib.Error as error:
                self._close()
                raise MouseError("GNOME could not apply the mouse input. Try again.") from error
