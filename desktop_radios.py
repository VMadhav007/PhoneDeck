"""Quick Wi-Fi and Bluetooth actions for the Linux desktop."""

import os
import re
import shutil
import subprocess
from threading import Lock


COMMANDS = {
    "Wi-Fi": ("nmcli", "radio", "wifi"),
    "Bluetooth": ("bluetoothctl", "power"),
}
lock = Lock()


class RadioError(Exception):
    pass


def available(label):
    command = COMMANDS.get(label)
    return bool(command and shutil.which(command[0]))


def run(*args):
    return subprocess.run(
        args, stdin=subprocess.DEVNULL, capture_output=True, text=True,
        env={**os.environ, "LC_ALL": "C"}, timeout=3, check=True,
    ).stdout


def enabled(label):
    if label == "Wi-Fi":
        value = run(*COMMANDS[label]).strip()
        if value in ("enabled", "disabled"):
            return value == "enabled"
    else:
        value = re.search(r"^\s*Powered:\s+(yes|no)\s*$",
                          run("bluetoothctl", "show"), re.MULTILINE)
        if value:
            return value[1] == "yes"
    raise RadioError(f"{label} state is unavailable on the desktop.")


def read_state(label):
    if not available(label):
        return None
    try:
        return enabled(label)
    except (OSError, subprocess.SubprocessError, RadioError):
        return None


def toggle(label):
    if not available(label):
        raise RadioError(f"{label} control is unavailable on the desktop.")
    try:
        with lock:
            target = not enabled(label)
            run(*COMMANDS[label], "on" if target else "off")
            if enabled(label) != target:
                raise RadioError(f"The desktop did not change {label}. Check its settings.")
    except (OSError, subprocess.SubprocessError) as error:
        raise RadioError(f"Could not change {label}. Check its desktop settings.") from error
    return target
