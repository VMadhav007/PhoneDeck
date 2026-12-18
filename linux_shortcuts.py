import os
from pathlib import Path
import shutil

def installed(*commands):
    return next((command for command in commands if shutil.which(command[0])), None)

gnome = "gnome" in os.getenv("XDG_CURRENT_DESKTOP", "").lower()
# Let the session manager handle blanking and wake-on-input together.
screen_off = ["xdg-screensaver", "activate"]
if gnome:
    screen_off = ["busctl", "--user", "call", "org.gnome.ScreenSaver",
                  "/org/gnome/ScreenSaver", "org.gnome.ScreenSaver", "SetActive", "b", "true"]
snip = installed(["gnome-screenshot", "-a"], ["spectacle", "-r"], ["xfce4-screenshooter", "-r"])
if not snip and gnome:
    snip = installed(["gjs", str(Path(__file__).with_name("snip.js").resolve())])
apps = {
    "Terminal": installed(["x-terminal-emulator"], ["gnome-terminal"], ["konsole"]),
    "VS Code": installed(["code"]),
    "Browser": installed(["x-www-browser"], ["sensible-browser"]),
    "Files": installed(["xdg-open", str(Path.home())]),
    "Spotify": installed(["spotify"], ["xdg-open", "https://open.spotify.com/"]),
    "Discord": installed(["discord"], ["xdg-open", "https://discord.com/app"]),
    "Snip": snip,
    "Task Manager": installed(["gnome-system-monitor"], ["plasma-systemmonitor"], ["xfce4-taskmanager"]),
    "Mute": installed(["wpctl", "set-mute", "@DEFAULT_AUDIO_SINK@", "toggle"],
                      ["pactl", "set-sink-mute", "@DEFAULT_SINK@", "toggle"]),
    "Screen Off": installed(screen_off) if gnome or os.getenv("XDG_SESSION_TYPE") == "x11" else None,
    "Lock": installed(["xdg-screensaver", "lock"], ["loginctl", "lock-session"]),
    "Settings": installed(["gnome-control-center"], ["systemsettings"], ["xfce4-settings-manager"]),
    "Wi-Fi": None,
    "Bluetooth": None,
    "Crunchyroll": installed(["xdg-open", "https://www.crunchyroll.com/"]),
    "JioHotstar": installed(["xdg-open", "https://www.hotstar.com/in"]),
}
radio_settings = {
    "Wi-Fi": installed(["gnome-control-center", "wifi"]),
    "Bluetooth": installed(["gnome-control-center", "bluetooth"], ["blueman-manager"]),
}
