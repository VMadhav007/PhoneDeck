"""Linux MPRIS event subscriptions."""
import desktop_media
from playback_core import PlaybackBase, artwork_palette


class PlaybackFeed(PlaybackBase):
    def sample(self):
        return desktop_media.state()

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
