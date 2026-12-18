"""Hardware picture controls for the Lenovo Legion R24e (EDID product 67cc)."""

import hashlib
import os
import re
import shutil
import subprocess
from contextlib import nullcontext
from pathlib import Path

from monitor_core import MonitorBase, MonitorError, PictureProfile


def read_vcp(output):
    values = {}
    for line in output.splitlines():
        words = line.split()
        if len(words) < 4 or words[0] != "VCP":
            continue
        _, code, kind, *fields = words
        try:
            if kind == "C":
                current, maximum = map(int, fields)
                if 0 <= current <= maximum <= 65535:
                    values[code.upper()] = (current, maximum)
            elif kind in ("SNC", "CNC", "CND"):
                value = int("".join(field[1:] for field in fields[-2:]), 16)
                if 0 <= value <= 65535:
                    values[code.upper()] = (value, None)
        except ValueError:
            continue
    return values


class R24e(PictureProfile):
    """Resolve the DDC bus by EDID so the laptop panel is never targeted."""

    def __init__(self, drm, profiles):
        self.binary = shutil.which("ddcutil")
        if not self.binary:
            raise MonitorError("Install ddcutil on the Linux desktop to control the monitor.")
        matches = []
        for connector in drm.glob("card*-*"):
            try:
                edid = (connector / "edid").read_bytes()
                bus = (connector / "ddc").resolve(strict=True).name
            except OSError:
                continue
            if edid[8:12] == b"\x30\xae\xcc\x67" and re.fullmatch(r"i2c-[0-9]+", bus):
                matches.append((bus, edid[:128]))
        if not matches:
            raise MonitorError("Connect the Lenovo Legion R24e over HDMI or DisplayPort.")
        if len(matches) > 1:
            raise MonitorError("Connect one Lenovo Legion R24e to use this panel.")
        bus, edid = matches[0]
        device = Path("/dev") / bus
        if not device.exists():
            raise MonitorError("Load the Linux i2c-dev module on the desktop.")
        if not os.access(device, os.R_OK | os.W_OK):
            raise MonitorError("Allow your desktop user to access the monitor’s I²C device.")
        self.bus = bus.removeprefix("i2c-")
        self.profile = profiles / (hashlib.sha256(edid).hexdigest() + ".json")

    def run(self, *args):
        try:
            return subprocess.run(
                [self.binary, "--bus", self.bus, *args], stdin=subprocess.DEVNULL,
                capture_output=True, text=True, timeout=5, env={**os.environ, "LC_ALL": "C"},
            )
        except (OSError, subprocess.SubprocessError) as error:
            raise MonitorError("The monitor’s DDC/CI connection timed out or became unavailable.") from error

    def read(self, *codes, optional=()):
        result = self.run("--terse", "getvcp", *codes, *optional)
        values = read_vcp(result.stdout)
        if any(code not in values for code in codes):
            raise MonitorError("The R24e did not return its readings. Check DDC/CI in the monitor menu.")
        return values

    def write(self, values):
        if not values:
            return
        args = [item for code, value in values.items() for item in (code, str(value))]
        result = self.run("--noverify", "setvcp", *args)
        if result.returncode:
            raise MonitorError("The R24e rejected a DDC/CI setting.")


class Monitor(MonitorBase):
    def __init__(self, drm=Path("/sys/class/drm"), profiles=None):
        state_home = Path(os.environ.get("XDG_STATE_HOME") or Path.home() / ".local/state")
        super().__init__(profiles if profiles is not None else state_home / "phonedeck/monitor")
        self.drm = drm

    def open_display(self):
        return nullcontext(R24e(self.drm, self.profiles))
