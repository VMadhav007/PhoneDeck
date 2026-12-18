"""Fixed shortcut targets. Never interpret phone text as a command."""
import ctypes
import os
import shutil
from pathlib import Path

from . import audio, runtime


def open_target(target):
    def launch():
        os.startfile(target)
    return launch


def mute():
    try:
        muted = runtime.run(audio.output, "mute")["outputMuted"]
        return "Muted." if muted else "Unmuted."
    except Exception as error:
        raise OSError("Windows audio unavailable") from error


def blank():
    # SC_MONITORPOWER via a bounded send to the desktop window.
    user = ctypes.windll.user32
    user.GetDesktopWindow.restype = ctypes.c_void_p
    if not user.SendMessageTimeoutW(ctypes.c_void_p(user.GetDesktopWindow()), 0x112,
                                    0xF170, 2, 2, 3000, None):
        raise OSError("Display did not respond")
    return "Screen blanking requested. Press Shift on the PC to wake it."


def lock():
    if not ctypes.windll.user32.LockWorkStation():
        raise OSError("Could not lock desktop")


def installed(executable, *paths):
    binary = shutil.which(executable) or next((str(p) for p in paths if p.is_file()), None)
    return [binary] if binary else None


local = Path(os.getenv("LOCALAPPDATA", Path.home()))
programs = Path(os.getenv("ProgramFiles", "C:/Program Files"))
spotify = Path(os.getenv("APPDATA", Path.home())) / "Spotify/Spotify.exe"
discord = local / "Discord/Update.exe"
radio_settings = {"Wi-Fi": open_target("ms-settings:network-wifi"),
                  "Bluetooth": open_target("ms-settings:bluetooth")}
apps = {
    "Terminal": installed("wt.exe") or open_target("cmd.exe"),
    "VS Code": installed("Code.exe", local / "Programs/Microsoft VS Code/Code.exe",
                         programs / "Microsoft VS Code/Code.exe"),
    "Browser": open_target("https://www.google.com/"),
    "Files": ["explorer.exe", str(Path.home())],
    "Spotify": installed("Spotify.exe", spotify) or open_target("https://open.spotify.com/"),
    "Discord": [str(discord), "--processStart", "Discord.exe"] if discord.is_file()
               else open_target("https://discord.com/app"),
    "Snip": open_target("ms-screenclip:"),
    "Task Manager": ["taskmgr.exe"],
    "Mute": mute, "Screen Off": blank, "Lock": lock,
    "Settings": open_target("ms-settings:"),
    "Wi-Fi": None, "Bluetooth": None,
    "Crunchyroll": open_target("https://www.crunchyroll.com/"),
    "JioHotstar": open_target("https://www.hotstar.com/in"),
    "Notepad": ["notepad.exe"], "Calculator": ["calc.exe"],
}
