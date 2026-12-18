"""Enumerate hardware before acting. No passwords in files or command lines."""
import asyncio
from threading import Lock

from . import audio, runtime

picker = {"Wi-Fi": "wifi", "Bluetooth": "bluetooth", "Mute": "audio"}.get
locks = {kind: Lock() for kind in ("wifi", "bluetooth", "audio")}


class DeviceError(Exception):
    pass


async def wifi(identifier, password):
    from winrt.windows.devices.wifi import WiFiAdapter, WiFiReconnectionKind
    from winrt.windows.networking.connectivity import NetworkInformation
    from winrt.windows.security.credentials import PasswordCredential

    if (await WiFiAdapter.request_access_async()).name != "ALLOWED":
        raise DeviceError("Allow Windows location access for desktop apps to scan Wi-Fi.")
    adapters = await WiFiAdapter.find_all_adapters_async()
    if not adapters:
        raise DeviceError("Turn on the Windows Wi-Fi adapter.")
    saved = set()
    for profile in NetworkInformation.get_connection_profiles():
        if profile.is_wlan_connection_profile:
            saved.add(profile.wlan_connection_profile_details.get_connected_ssid())
    choices = {}
    for adapter in adapters:
        await adapter.scan_async()
        profile = await adapter.network_adapter.get_connected_profile_async()
        connected = profile.wlan_connection_profile_details.get_connected_ssid() if profile else None
        for network in adapter.network_report.available_networks:
            ssid = network.ssid
            if not ssid:
                continue
            security = network.security_settings.network_authentication_type.name
            protected = security in ("WPA_PSK", "RSNA_PSK", "WPA3_SAE")
            supported = protected or security in ("OPEN80211", "NONE", "OWE") or ssid in saved
            selected = ssid == connected
            detail = ("Connected" if selected else "Saved" if ssid in saved else
                      "Use Windows settings" if not supported else "Secured" if protected else "Open")
            item = dict(id=network.bssid, label=ssid, detail=detail, selected=selected,
                        passwordRequired=protected and ssid not in saved, selectable=supported,
                        strength=network.signal_bars * 20)
            choices[network.bssid] = item, adapter, network
    if identifier:
        if identifier not in choices:
            raise DeviceError("That network is no longer visible. Scan again.")
        item, adapter, network = choices[identifier]
        if not item["selectable"] or (item["passwordRequired"] and not password):
            raise DeviceError("Enter the password or connect in Windows settings.")
        args = [network, WiFiReconnectionKind.AUTOMATIC]
        if password:
            credential = PasswordCredential()
            credential.password = password
            args.append(credential)
        result = await adapter.connect_async(*args)
        if result.connection_status.name != "SUCCESS":
            raise DeviceError("Windows could not join this network. Check the saved password.")
        for other, _, _ in choices.values():
            other["selected"] = other is item
            if other is item:
                other.update(detail="Connected", passwordRequired=False)
            elif other["detail"] == "Connected":
                other["detail"] = "Saved"
    ordered = sorted(choices.values(), key=lambda row: (not row[0]["selected"], -row[0]["strength"]))
    unique = {}
    for item, _, _ in ordered:
        unique.setdefault(item["label"], item)
    return list(unique.values())


async def discover(cls, paired):
    """AEP watchers actively discover nearby devices, including unpaired ones."""
    from winrt.windows.devices.enumeration import DeviceInformation, DeviceInformationKind
    selector = cls.get_device_selector_from_pairing_state(paired)
    args = (selector, ["System.Devices.Aep.IsConnected"], DeviceInformationKind.ASSOCIATION_ENDPOINT)
    if paired:
        return list(await DeviceInformation.find_all_async(*args))
    watcher = DeviceInformation.create_watcher(*args)
    loop = asyncio.get_running_loop()
    found = {}

    def update(change):
        if change.id in found:
            found[change.id].update(change)

    added = watcher.add_added(lambda _, info: loop.call_soon_threadsafe(found.__setitem__, info.id, info))
    updated = watcher.add_updated(lambda _, change: loop.call_soon_threadsafe(update, change))
    removed = watcher.add_removed(lambda _, change: loop.call_soon_threadsafe(found.pop, change.id, None))
    try:
        watcher.start()
        await asyncio.sleep(5)
        return list(found.values())
    finally:
        watcher.remove_added(added)
        watcher.remove_updated(updated)
        watcher.remove_removed(removed)
        if watcher.status.name in ("STARTED", "ENUMERATION_COMPLETED"):
            watcher.stop()


async def bluetooth(identifier):
    from winrt.windows.devices.bluetooth import BluetoothDevice, BluetoothLEDevice
    choices = {}
    sources = [(cls, paired) for cls in (BluetoothDevice, BluetoothLEDevice) for paired in (True, False)]
    results = await asyncio.gather(*(discover(*source) for source in sources), return_exceptions=True)
    if all(isinstance(group, Exception) for group in results):
        raise DeviceError("Check Bluetooth access in Windows settings.")
    for (cls, paired), found in zip(sources, results):
        if isinstance(found, Exception):
            continue
        for info in found:
            if not info.name:
                continue
            connected = info.properties.get("System.Devices.Aep.IsConnected")
            if connected is not None and not isinstance(connected, bool):
                from winrt.system import unbox_boolean
                connected = unbox_boolean(connected)
            item = dict(id=info.id, label=info.name, paired=paired, selected=bool(connected),
                        detail="Connected" if connected else "Paired" if paired else "Nearby",
                        selectable=paired or info.pairing.can_pair)
            choices[info.id] = item, info, cls
    if identifier:
        if identifier not in choices:
            raise DeviceError("That Bluetooth device is unavailable. Scan again.")
        item, info, cls = choices[identifier]
        if not item["paired"]:
            result = await info.pairing.pair_async()
            if result.status.name not in ("PAIRED", "ALREADY_PAIRED"):
                raise DeviceError("Check for a pairing prompt in Windows Bluetooth settings.")
            item.update(paired=True, detail="Paired")
        device = await cls.from_id_async(info.id)
        if device is None:
            raise DeviceError("Windows could not open this device. Check Bluetooth settings.")
        try:
            from winrt.windows.devices.bluetooth import BluetoothCacheMode
            if device.connection_status.name != "CONNECTED":
                if cls is BluetoothLEDevice:
                    await device.get_gatt_services_async(BluetoothCacheMode.UNCACHED)
                else:
                    await device.get_rfcomm_services_async(BluetoothCacheMode.UNCACHED)
            for _ in range(8):
                if device.connection_status.name == "CONNECTED":
                    item.update(selected=True, detail="Connected")
                    break
                await asyncio.sleep(.25)
            else:
                raise DeviceError("Paired. Windows manages this profile. Finish connecting in Bluetooth settings.")
        finally:
            device.close()
    return sorted((entry[0] for entry in choices.values()),
                  key=lambda item: (not item["selected"], not item["paired"], item["label"].casefold()))


def command(fields):
    kind, = fields.get("kind", [])
    action, = fields.get("action", [])
    identifier, = fields.get("id", [""])
    password, = fields.get("password", [""])
    if (kind not in locks or action not in ("scan", "select") or
            (action == "select") != bool(identifier) or len(password.encode()) > 64 or
            "\0" in password or (password and (kind != "wifi" or not identifier))):
        raise ValueError
    if not locks[kind].acquire(blocking=False):
        raise DeviceError("A device request is already in progress.")
    try:
        operation = {"wifi": wifi, "bluetooth": bluetooth, "audio": audio.devices}[kind]
        args = (identifier, password) if kind == "wifi" else (identifier,)
        return {"items": runtime.run(operation, *args, timeout=42)}
    except DeviceError:
        raise
    except Exception as error:
        raise DeviceError("Check Windows device permissions and the adapter in Settings.") from error
    finally:
        locks[kind].release()
