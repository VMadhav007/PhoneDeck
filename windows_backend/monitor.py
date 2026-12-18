"""Open only a uniquely mapped LEN67CC physical monitor, then release its handle."""
import ctypes as c
import hashlib
import os
from contextlib import contextmanager
from pathlib import Path

from monitor_core import MonitorBase, MonitorError, PictureProfile


class Physical(c.Structure):
    _pack_ = 1
    _fields_ = [("handle", c.c_void_p), ("description", c.c_wchar * 128)]


class Display(PictureProfile):
    def __init__(self, api, handle, profile):
        self.api = api
        self.handle = c.c_void_p(handle)
        self.profile = profile

    def read(self, *codes, optional=()):
        result = {}
        for code in (*codes, *optional):
            current, maximum = c.c_uint32(), c.c_uint32()
            if self.api.GetVCPFeatureAndVCPFeatureReply(
                    self.handle, int(code, 16), None, c.byref(current), c.byref(maximum)):
                result[code] = (current.value, maximum.value)
            elif code in codes:
                raise MonitorError("The R24e did not respond. Check DDC/CI and the display cable.")
        return result

    def write(self, values):
        for code, value in values.items():
            if not self.api.SetVCPFeature(self.handle, int(code, 16), value):
                raise MonitorError("The R24e rejected a DDC/CI setting.")


def find_display():
    import win32api
    import pywintypes
    matches = []
    for handle, _, _ in win32api.EnumDisplayMonitors():
        name = win32api.GetMonitorInfo(handle)["Device"]
        ids = []
        for index in range(32):
            try:
                device = win32api.EnumDisplayDevices(name, index, 0)
            except pywintypes.error:
                break
            if device.StateFlags & 1:
                ids.append(device.DeviceID.upper())
        if len(ids) == 1 and ids[0].startswith("MONITOR\\LEN67CC\\"):
            matches.append((int(handle), ids[0]))
    if len(matches) != 1:
        raise MonitorError("Connect one Lenovo Legion R24e in extended display mode.")
    return matches[0]


class Monitor(MonitorBase):
    def __init__(self):
        super().__init__(Path(os.getenv("LOCALAPPDATA", Path.home())) / "PhoneDeck/monitor")

    @contextmanager
    def open_display(self):
        try:
            handle, device = find_display()
            api = c.WinDLL("dxva2")
            count = c.c_uint32()
            if not api.GetNumberOfPhysicalMonitorsFromHMONITOR(c.c_void_p(handle), c.byref(count)) or count.value != 1:
                raise MonitorError("Windows could not isolate the R24e.")
            physical = Physical()
            if not api.GetPhysicalMonitorsFromHMONITOR(c.c_void_p(handle), 1, c.byref(physical)):
                raise MonitorError("Windows could not open the R24e.")
            try:
                profile = self.profiles / (hashlib.sha256(device.encode()).hexdigest() + ".json")
                yield Display(api, physical.handle, profile)
            finally:
                api.DestroyPhysicalMonitor(c.c_void_p(physical.handle))
        except (MonitorError, ValueError):
            raise
        except Exception as error:
            raise MonitorError("Windows monitor control unavailable. Check the driver and DDC/CI.") from error
