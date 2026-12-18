"""Read both radios together and serialize toggle requests."""
from threading import Lock
from time import monotonic

from .runtime import run

_lock = Lock()
_expires = 0
_snapshot = {}
_labels = {"Wi-Fi": "WI_FI", "Bluetooth": "BLUETOOTH"}


class RadioError(Exception):
    pass


async def _radios(label=None):
    from winrt.windows.devices.radios import Radio, RadioState
    if label and (await Radio.request_access_async()).name != "ALLOWED":
        raise RadioError("Allow radio control in Windows privacy settings.")
    radios = await Radio.get_radios_async()
    states = {}
    for name, kind in _labels.items():
        devices = [r for r in radios if r.kind.name == kind and r.state in (RadioState.ON, RadioState.OFF)]
        if not devices:
            continue
        enabled = any(r.state == RadioState.ON for r in devices)
        if label == name:
            target = RadioState.OFF if enabled else RadioState.ON
            for radio in devices:
                if radio.state != target and (await radio.set_state_async(target)).name != "ALLOWED":
                    raise RadioError("Windows denied this change. Check radio privacy settings.")
            enabled = not enabled
        states[name] = enabled
    return states


def available(label):
    return label in _labels


def read_state(label):
    global _expires, _snapshot
    with _lock:
        if monotonic() >= _expires:
            try:
                _snapshot = run(_radios, timeout=2)
            except Exception:
                _snapshot = {}
            _expires = monotonic() + 1
        return _snapshot.get(label)


def toggle(label):
    global _expires
    with _lock:
        _expires = 0
        try:
            return run(_radios, label)[label]
        except RadioError:
            raise
        except Exception as error:
            raise RadioError(f"Check the {label} adapter and Windows permissions.") from error
