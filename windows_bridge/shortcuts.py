"""Allowlisted shortcuts for the signed-in Windows desktop."""
import ctypes
import os
from pathlib import Path

from windows_bridge import media

# Shell targets are fixed here. Never pass a request field to startfile.
system_dir = Path(os.environ["SystemRoot"]) / "System32"
targets = {
    "Files": str(Path.home()),
    "Notepad": system_dir / "notepad.exe",
    "Calculator": system_dir / "calc.exe",
    "Terminal": system_dir / "cmd.exe",
    "Task Manager": system_dir / "taskmgr.exe",
    "Settings": "ms-settings:",
    "Snip": "ms-screenclip:",
    "Wi-Fi": "ms-settings:network-wifi",
    "Bluetooth": "ms-settings:bluetooth",
    "Sound": "ms-settings:sound",
    "Spotify": "https://open.spotify.com/",
    "Discord": "https://discord.com/app",
    "Crunchyroll": "https://www.crunchyroll.com/",
    "JioHotstar": "https://www.hotstar.com/in",
}
available = {label: target.is_file() if isinstance(target, Path) else True
             for label, target in targets.items()}
available.update(Mute=media.AudioUtilities is not None, Lock=True)


def launch(label):
    if label == "Mute":
        muted = media.audio("mute")["outputMuted"]
        return "PC audio muted." if muted else "PC audio unmuted."
    if label == "Lock":
        if not ctypes.windll.user32.LockWorkStation():
            raise OSError("Windows could not lock the desktop.")
        return "Desktop lock requested."
    os.startfile(targets[label])
    return f"Opening {label}."
