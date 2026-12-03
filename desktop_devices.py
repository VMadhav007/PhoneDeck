"""List and select desktop network, Bluetooth, and audio devices."""

import importlib.util
import json
import re
import shutil
import subprocess
from threading import Lock
from time import monotonic, sleep

import desktop_media
import desktop_radios


PICKERS = {"Wi-Fi": "wifi", "Bluetooth": "bluetooth", "Mute": "audio"}
NM_SERVICE = "org.freedesktop.NetworkManager"
NM_ROOT = "/org/freedesktop/NetworkManager"
BLUEZ = "org.bluez"
ADAPTER = "org.bluez.Adapter1"
DEVICE = "org.bluez.Device1"
locks = {kind: Lock() for kind in PICKERS.values()}


class DeviceError(Exception):
    pass


def picker(label):
    kind = PICKERS.get(label)
    if kind == "audio":
        if shutil.which("pactl") or (shutil.which("wpctl") and shutil.which("pw-dump")):
            return kind
    elif kind and desktop_radios.available(label) and importlib.util.find_spec("gi"):
        return kind
    return None


def bus_call(bus, service, path, interface, method, signature=None, values=(), timeout=5000):
    from gi.repository import Gio, GLib

    params = GLib.Variant(signature, values) if signature else None
    return bus.call_sync(service, path, interface, method, params, None, Gio.DBusCallFlags.NONE,
                         timeout, None).unpack()


def wifi_security(nm, ap):
    flags = ap.get_wpa_flags() | ap.get_rsn_flags()
    cipher = getattr(nm, "80211ApSecurityFlags")
    if flags & cipher.KEY_MGMT_PSK:
        return "wpa-psk"
    if flags & cipher.KEY_MGMT_SAE:
        return "sae"
    if flags & cipher.KEY_MGMT_OWE:
        return "owe"
    return "unsupported" if ap.get_flags() & getattr(nm, "80211ApFlags").PRIVACY else "open"


def wifi_access_points():
    import gi
    gi.require_version("NM", "1.0")
    from gi.repository import NM

    client = NM.Client.new(None)
    if not client.get_nm_running():
        raise DeviceError("NetworkManager is unavailable on the desktop.")
    if not client.wireless_get_enabled():
        raise DeviceError("Turn on Wi-Fi in the Dock, then open the network list again.")
    networks = {}
    for device in client.get_devices():
        if not isinstance(device, NM.DeviceWifi) or not device.get_managed():
            continue
        current = device.get_active_access_point()
        saved = [connection for connection in client.get_connections() if device.connection_valid(connection)]
        for ap in device.get_access_points():
            ssid = ap.get_ssid()
            if not ssid:
                continue
            raw_name = bytes(ssid.get_data())
            if not raw_name:
                continue
            profile = next((connection for connection in saved if ap.connection_valid(connection)), None)
            security = wifi_security(NM, ap)
            selected = current is not None and current.get_path() == ap.get_path()
            item = {
                "id": ap.get_path(), "label": raw_name.decode("utf-8", errors="replace"),
                "detail": ("Connected" if selected else "Saved" if profile else
                           "Open network" if security in ("open", "owe") else
                           "Password required" if security in ("wpa-psk", "sae") else
                           "Set up in desktop settings"),
                "selected": selected, "strength": ap.get_strength(),
                "passwordRequired": not profile and security in ("wpa-psk", "sae"),
                "selectable": bool(profile or security != "unsupported"),
            }
            key = raw_name, security
            old = networks.get(key)
            if not old or (selected, bool(profile), item["strength"]) > (
                old[0]["selected"], bool(old[3]), old[0]["strength"]
            ):
                networks[key] = item, device, raw_name, profile, security
    return sorted(networks.values(), key=lambda entry: (
        not entry[0]["selected"], -entry[0]["strength"], entry[0]["label"].casefold(),
    ))


def scan_wifi():
    # Let NetworkManager handle scan throttling. Its cache is still usable if a scan is already underway.
    try:
        desktop_radios.run("nmcli", "--wait", "2", "device", "wifi", "list", "--rescan", "yes")
    except subprocess.SubprocessError:
        pass
    return [entry[0] for entry in wifi_access_points()]


def select_wifi(identifier, password):
    import gi
    gi.require_version("NM", "1.0")
    from gi.repository import Gio, GLib, NM

    entry = next((entry for entry in wifi_access_points() if entry[0]["id"] == identifier), None)
    if not entry:
        raise DeviceError("That network is no longer in range. Scan again.")
    item, device, ssid, profile, security = entry
    if item["selected"]:
        return [entry[0] for entry in wifi_access_points()]
    if not item["selectable"]:
        raise DeviceError("Set up this network in the desktop Wi-Fi settings first.")
    if item["passwordRequired"] and not password:
        raise ValueError("A Wi-Fi password is required.")
    bus = Gio.bus_get_sync(Gio.BusType.SYSTEM)
    # NM.Device.get_path() returns the hardware path. Activation takes the D-Bus object path.
    device_path = NM.Object.get_path(device)
    settings_path = None
    if profile:
        active, = bus_call(bus, NM_SERVICE, NM_ROOT, NM_SERVICE, "ActivateConnection",
                           "(ooo)", (profile.get_path(), device_path, identifier))
    else:
        settings = {"802-11-wireless": {"ssid": GLib.Variant("ay", ssid)}}
        if security != "open":
            wifi = {"key-mgmt": GLib.Variant("s", security)}
            if item["passwordRequired"]:
                wifi["psk"] = GLib.Variant("s", password)
            settings["802-11-wireless-security"] = wifi
        settings_path, active, _ = bus_call(
            bus, NM_SERVICE, NM_ROOT, NM_SERVICE, "AddAndActivateConnection2",
            "(a{sa{sv}}ooa{sv})",
            (settings, device_path, identifier, {"persist": GLib.Variant("s", "memory")}),
        )
    try:
        deadline = monotonic() + 22
        while monotonic() < deadline:
            state, = bus_call(bus, NM_SERVICE, active, "org.freedesktop.DBus.Properties", "Get",
                              "(ss)", (NM_SERVICE + ".Connection.Active", "State"), timeout=1500)
            if state == 2:  # NM_ACTIVE_CONNECTION_STATE_ACTIVATED
                if settings_path:
                    bus_call(bus, NM_SERVICE, settings_path, NM_SERVICE + ".Settings.Connection", "Save")
                break
            if state >= 3:
                raise DeviceError("Could not join this Wi-Fi network. Check the password and try again.")
            sleep(0.25)
        else:
            raise DeviceError("Wi-Fi connection timed out. Check the desktop’s network settings.")
    except (GLib.Error, DeviceError):
        if settings_path:
            try:
                bus_call(bus, NM_SERVICE, settings_path, NM_SERVICE + ".Settings.Connection", "Delete")
            except GLib.Error:
                pass
        raise
    return [entry[0] for entry in wifi_access_points()]


def bluetooth_objects(bus):
    objects, = bus_call(bus, BLUEZ, "/", "org.freedesktop.DBus.ObjectManager", "GetManagedObjects")
    return objects


def bluetooth_items(objects, adapter_paths):
    devices = []
    for path, interfaces in objects.items():
        device = interfaces.get(DEVICE)
        if not device or device.get("Adapter") not in adapter_paths or device.get("Blocked"):
            continue
        name = device.get("Alias") or device.get("Name")
        if not name or (not device.get("Name") and not device.get("Paired")):
            continue
        connected = bool(device.get("Connected"))
        paired = bool(device.get("Paired"))
        devices.append({"id": path, "label": name,
                        "detail": "Connected" if connected else "Paired" if paired else "Nearby",
                        "selected": connected, "paired": paired, "selectable": True})
    return sorted(devices, key=lambda item: (not item["selected"], not item["paired"], item["label"].casefold()))


def bluetooth(scan=False, identifier=None):
    from gi.repository import Gio, GLib

    bus = Gio.bus_get_sync(Gio.BusType.SYSTEM)
    objects = bluetooth_objects(bus)
    adapters = {path for path, interfaces in objects.items() if interfaces.get(ADAPTER, {}).get("Powered")}
    if not adapters:
        raise DeviceError("Turn on Bluetooth in the Dock, then open the device list again.")
    if scan:
        scanning = []
        try:
            for adapter in sorted(adapters):
                bus_call(bus, BLUEZ, adapter, ADAPTER, "StartDiscovery")
                scanning.append(adapter)
            sleep(5)
            objects = bluetooth_objects(bus)
        finally:
            for adapter in scanning:
                try:
                    bus_call(bus, BLUEZ, adapter, ADAPTER, "StopDiscovery")
                except GLib.Error:
                    pass
    devices = bluetooth_items(objects, adapters)
    if identifier is None:
        return devices
    target = next((device for device in devices if device["id"] == identifier), None)
    if not target:
        raise DeviceError("That Bluetooth device is unavailable. Put it in pairing mode and scan again.")
    if not target["selected"]:
        try:
            if not target["paired"]:
                bus_call(bus, BLUEZ, identifier, DEVICE, "Pair", timeout=27000)
                objects = bluetooth_objects(bus)
                if objects.get(identifier, {}).get(DEVICE, {}).get("Connected"):
                    return bluetooth_items(objects, adapters)
            bus_call(bus, BLUEZ, identifier, DEVICE, "Connect", timeout=15000)
        except GLib.Error as error:
            raise DeviceError("Could not connect. Check for a pairing prompt on the desktop and put the device in pairing mode.") from error
    return bluetooth_items(bluetooth_objects(bus), adapters)


def audio_outputs():
    if shutil.which("wpctl") and shutil.which("pw-dump"):
        try:
            nodes = json.loads(desktop_media.audio_call("pw-dump"))
            sinks = [(node, (node.get("info") or {}).get("props") or {}) for node in nodes]
            sinks = [(node, props) for node, props in sinks
                     if props.get("media.class") == "Audio/Sink" and props.get("node.name")]
            if not sinks:
                return []
            defaults = desktop_media.audio_call("wpctl", "inspect", "@DEFAULT_AUDIO_SINK@")
            current = re.search(r"^id (\d+),", defaults)
            return [(dict(id=props["node.name"], label=props.get("node.description") or props.get("node.nick") or props["node.name"],
                          selected=bool(current and current[1] == str(node["id"])), selectable=True),
                     ("wpctl", "set-default", str(node["id"])))
                    for node, props in sinks]
        except (desktop_media.MediaError, ValueError):
            if not shutil.which("pactl"):
                raise
    default = desktop_media.audio_call("pactl", "get-default-sink")
    sinks = json.loads(desktop_media.audio_call("pactl", "--format=json", "list", "sinks"))
    return [(dict(id=sink["name"], label=sink.get("description") or sink["name"],
                  selected=sink["name"] == default, selectable=True),
             ("pactl", "set-default-sink", sink["name"])) for sink in sinks]


def audio(identifier=None):
    outputs = audio_outputs()
    if identifier is None:
        return [item for item, _ in outputs]
    selected = next((command for item, command in outputs if item["id"] == identifier), None)
    if selected is None:
        raise DeviceError("That audio output is unavailable. Refresh the list.")
    desktop_media.audio_call(*selected)
    for _ in range(3):
        items = [item for item, _ in audio_outputs()]
        if any(item["id"] == identifier and item["selected"] for item in items):
            return items
        sleep(0.15)
    raise DeviceError("The desktop did not switch to that audio output. Refresh and try again.")


def command(fields):
    kind, = fields.get("kind", [])
    action, = fields.get("action", [])
    identifier, = fields.get("id", [""])
    password, = fields.get("password", [""])
    if kind not in locks or action not in ("scan", "select"):
        raise ValueError("Invalid device action.")
    if action == "select" and not identifier:
        raise ValueError("Choose a device first.")
    if len(password.encode("utf-8")) > 64 or "\0" in password or (password and kind != "wifi"):
        raise ValueError("Invalid Wi-Fi password.")
    errors = (desktop_media.MediaError, OSError, subprocess.SubprocessError)
    if kind != "audio":
        try:
            from gi.repository import GLib
        except ImportError as error:
            raise DeviceError("Install python3-gi on the desktop to use this picker.") from error
        errors += (GLib.Error,)
    if not locks[kind].acquire(blocking=False):
        raise DeviceError("A device request is already in progress. Try again in a moment.")
    try:
        if kind == "wifi":
            items = scan_wifi() if action == "scan" else select_wifi(identifier, password)
        elif kind == "bluetooth":
            items = bluetooth(scan=action == "scan", identifier=identifier if action == "select" else None)
        else:
            items = audio(identifier if action == "select" else None)
        return {"items": items}
    except errors as error:
        raise DeviceError("Could not reach the desktop device service.") from error
    finally:
        locks[kind].release()
