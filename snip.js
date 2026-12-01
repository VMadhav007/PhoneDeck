// Keep the portal request alive while the desktop screenshot picker is open.
const {Gio, GLib} = imports.gi;
const bus = Gio.DBus.session;
const loop = new GLib.MainLoop(null, false);
const portal = 'org.freedesktop.portal.Desktop';
const request = bus.call_sync(portal, '/org/freedesktop/portal/desktop',
    'org.freedesktop.portal.Screenshot', 'Screenshot',
    new GLib.Variant('(sa{sv})', ['', {interactive: new GLib.Variant('b', true)}]),
    new GLib.VariantType('(o)'), Gio.DBusCallFlags.NONE, -1, null);
bus.signal_subscribe(portal, 'org.freedesktop.portal.Request', 'Response',
    request.deepUnpack()[0], null, Gio.DBusSignalFlags.NONE, () => loop.quit());
loop.run();
