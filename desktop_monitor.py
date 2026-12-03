"""Hardware picture controls for the Lenovo Legion R24e (EDID product 67cc)."""

import hashlib
import json
import os
import re
import shutil
import subprocess
from pathlib import Path
from tempfile import NamedTemporaryFile
from threading import Lock


MODES = {
    "standard": 0x0A, "fps1": 0x01, "fps2": 0x02, "racing": 0x03,
    "rts": 0x04, "game1": 0x05, "game2": 0x06,
}
MODE_NAMES = {value: name for name, value in MODES.items()}
# RGB gain writes can select the user color preset. Restore the intended preset
# after writing gains, and apply contrast and gamma after the color preset.
GAIN = ("16", "18", "1A")
PICTURE = (*GAIN, "6C", "6E", "70", "14", "86", "E0", "EA", "EF", "12", "72")
GAMMA = {0x5000: "1.8", 0x6400: "2.0", 0x7800: "2.2", 0x8C00: "2.4", 0xA000: "2.6"}


class MonitorError(Exception):
    pass


class MonitorConflict(MonitorError):
    pass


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


class R24e:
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

    def switch(self, mode):
        self.write({"F9": mode})
        if self.read("F9")["F9"][0] != mode:
            raise MonitorError("The R24e did not switch to the requested game mode.")

    def saved_profile(self):
        try:
            saved = json.loads(self.profile.read_text(encoding="utf-8"))
            original, custom = saved["standard"], saved["custom"]
            if not isinstance(original, dict) or not isinstance(custom, dict) or original.keys() != custom.keys():
                raise ValueError
            if any(code not in PICTURE or type(value) is not int or not 0 <= value <= 65535
                   for picture in (original, custom) for code, value in picture.items()):
                raise ValueError
            return original, custom
        except FileNotFoundError:
            return None
        except (OSError, ValueError, KeyError, TypeError) as error:
            raise MonitorError("PhoneDeck could not read the saved monitor profile.") from error

    def save_profile(self, standard, custom):
        temporary = None
        try:
            self.profile.parent.mkdir(parents=True, exist_ok=True)
            with NamedTemporaryFile(mode="w", encoding="utf-8", dir=self.profile.parent,
                                    delete=False) as stream:
                temporary = Path(stream.name)
                json.dump({"standard": standard, "custom": custom}, stream)
            temporary.replace(self.profile)
        except OSError as error:
            raise MonitorError("PhoneDeck could not save the monitor profile.") from error
        finally:
            if temporary is not None:
                temporary.unlink(missing_ok=True)

    def apply_picture(self, picture):
        readings = self.read("F9", *picture)
        if readings["F9"][0] != MODES["standard"]:
            raise MonitorConflict("Switch the monitor to Standard before applying picture settings.")
        changes = {code: picture[code] for code in PICTURE if code in picture and readings[code][0] != picture[code]}
        if any(code in changes for code in GAIN):
            changes["14"] = picture["14"]
        if "14" in changes:
            changes.update({code: picture[code] for code in ("12", "72")})
        # Reuse the picture ordering if a dependent setting was added.
        self.write({code: changes[code] for code in PICTURE if code in changes})
        if changes:
            verified = self.read("F9", *picture)
            if verified["F9"][0] != MODES["standard"] or not picture_matches(verified, picture):
                raise MonitorError("The R24e did not apply all the picture settings.")

    def clear_profile(self):
        try:
            self.profile.unlink(missing_ok=True)
        except OSError as error:
            raise MonitorError("PhoneDeck could not clear the saved monitor profile.") from error


def picture_matches(readings, picture):
    return all(readings.get(code, (None,))[0] == value for code, value in picture.items())


class Monitor:
    def __init__(self, drm=Path("/sys/class/drm"), profiles=None):
        state_home = Path(os.environ.get("XDG_STATE_HOME") or Path.home() / ".local/state")
        self.profiles = profiles if profiles is not None else state_home / "phonedeck/monitor"
        self.drm = drm
        self.lock = Lock()

    def state(self):
        with self.lock:
            return self._state(R24e(self.drm, self.profiles))

    def _state(self, display):
        saved = display.saved_profile()
        optional = tuple(dict.fromkeys(("10", "12", "72", *(saved[1] if saved else ()))))
        readings = display.read("F9", optional=optional)
        mode = MODE_NAMES.get(readings["F9"][0], "unknown")
        if mode == "standard" and saved and picture_matches(readings, saved[1]):
            mode = "custom"
        brightness, maximum = readings.get("10", (None, None))
        return {
            "mode": mode, "brightness": brightness, "maximum": maximum,
            "brightnessEnabled": readings["F9"][0] == MODES["standard"] and bool(maximum),
            "contrast": readings.get("12", (None,))[0], "gamma": GAMMA.get(readings.get("72", (None,))[0]),
        }

    def command(self, action, value):
        if action == "brightness":
            if not re.fullmatch(r"[0-9]{1,5}", value):
                raise ValueError
            brightness = int(value)
        elif action != "mode" or value not in (*MODES, "custom"):
            raise ValueError
        with self.lock:
            display = R24e(self.drm, self.profiles)
            if action == "brightness":
                self._brightness(display, brightness)
            else:
                self._mode(display, value)
            return self._state(display)

    def _brightness(self, display, value):
        before = display.read("F9", optional=("10",))
        if before["F9"][0] != MODES["standard"]:
            raise MonitorConflict("Brightness is available in Standard and Custom FPS2.")
        current, maximum = before.get("10", (None, None))
        if not maximum:
            raise MonitorError("The monitor’s brightness control is unavailable.")
        if not 0 <= value <= maximum:
            raise ValueError
        if current != value:
            display.write({"10": value})
            after = display.read("F9", "10")
            if after["F9"][0] != MODES["standard"] or after["10"][0] != value:
                raise MonitorConflict("The R24e did not accept that brightness. Check its game mode, HDR and DCR settings.")

    def _mode(self, display, name):
        mode = display.read("F9")["F9"][0]
        standard = MODES["standard"]
        saved = display.saved_profile()
        if name == "custom":
            self._custom(display, mode, saved)
        else:
            target = MODES[name]
            if saved and (mode == standard or target == standard):
                if mode != standard:
                    display.switch(standard)
                display.apply_picture(saved[0])
                display.clear_profile()
                mode = standard
            if mode != target:
                display.switch(target)

    def _custom(self, display, mode, saved):
        standard, fps2 = MODES["standard"], MODES["fps2"]
        if saved and mode == standard:
            display.apply_picture(saved[1])
            return

        # A preset switch restores the monitor's Standard brightness. Capture
        # FPS2 live and leave that Standard brightness outside the saved profile.
        if mode not in MODE_NAMES:
            raise MonitorConflict("Select a known game mode on the monitor before copying FPS2.")
        try:
            if mode != fps2:
                display.switch(fps2)
            source = display.read("F9", *PICTURE)
            if source["F9"][0] != fps2:
                raise MonitorConflict("The monitor left FPS2 while PhoneDeck was reading it.")
            display.switch(standard)
            base = display.read("F9", *PICTURE)
            if base["F9"][0] != standard:
                raise MonitorConflict("The monitor left Standard while PhoneDeck was reading it.")
            before = saved[0] if saved else {code: base[code][0] for code in PICTURE}
            custom = {code: source[code][0] for code in PICTURE}
            display.save_profile(before, custom)
            display.apply_picture(custom)
        except MonitorError as error:
            # Keep the saved Standard values available if recovery also fails.
            try:
                current = display.read("F9")["F9"][0]
                if current == standard:
                    pending = display.saved_profile()
                    if pending:
                        display.apply_picture(pending[0])
                        display.clear_profile()
                if current != mode:
                    display.switch(mode)
            except MonitorError as recovery:
                raise MonitorError(f"{error} The previous mode could not be restored. Select Standard to retry.") from recovery
            raise
