"""Control the active Linux desktop media session through MPRIS."""
import json
import re
import subprocess
import sys

PREFIX = "org.mpris.MediaPlayer2."
PATH = "/org/mpris/MediaPlayer2"
PLAYER = "org.mpris.MediaPlayer2.Player"
PROPERTIES = "org.freedesktop.DBus.Properties"


class MediaError(Exception):
    pass


def call(service, path, interface, method, *arguments):
    try:
        result = subprocess.run(
            ["busctl", "--user", "--timeout=2", "--json=short", "call",
             service, path, interface, method, *arguments],
            capture_output=True, text=True, check=True, timeout=3,
        )
    except (OSError, subprocess.SubprocessError) as error:
        raise MediaError("Could not reach the desktop media session.") from error
    if result.stdout.strip():
        return json.loads(result.stdout)["data"][0]


def state():
    if not sys.platform.startswith("linux"):
        raise MediaError("PC media controls currently require a Linux desktop.")
    names = call("org.freedesktop.DBus", "/org/freedesktop/DBus",
                 "org.freedesktop.DBus", "ListNames")
    selected = None
    for name in sorted(names):
        if not name.startswith(PREFIX) or name == PREFIX + "playerctld":
            continue
        try:
            props = call(name, PATH, PROPERTIES, "GetAll", "s", PLAYER)
        except MediaError:
            continue  # A tab or app may close during discovery.
        values = {key: item["data"] for key, item in props.items()}
        status = values.get("PlaybackStatus")
        if selected is None or (status == "Paused" and selected[1] == "Stopped") or status == "Playing":
            selected = name, status, values
        if status == "Playing":
            break
    if selected is None:
        return {}
    name, status, values = selected
    meta = {key: item["data"] for key, item in values.get("Metadata", {}).items()}
    control = values.get("CanControl", False)
    track = meta.get("mpris:trackid", "")
    length = meta.get("mpris:length", 0)
    try:
        identity = call(name, PATH, PROPERTIES, "Get", "ss",
                        "org.mpris.MediaPlayer2", "Identity")["data"]
    except MediaError:
        identity = name[len(PREFIX):].split(".")[0]
    return dict(player=name, source=identity, status=status, track=track,
                title=meta.get("xesam:title") or "Unknown track",
                artist=" · ".join(meta.get("xesam:artist", [])),
                art=meta.get("mpris:artUrl", ""), length=length,
                position=values.get("Position", 0), volume=values.get("Volume"),
                previous=control and values.get("CanGoPrevious", False),
                next=control and values.get("CanGoNext", False),
                toggle=control and values.get("CanPause" if status == "Playing" else "CanPlay", False),
                seek=bool(control and values.get("CanSeek") and length > 0 and track),
                adjustVolume=control and "Volume" in values)


def command(fields):
    name = fields.get("player", [""])[0]
    if not re.fullmatch(r"org\.mpris\.MediaPlayer2\.[A-Za-z0-9_.-]+", name):
        raise ValueError
    action = fields.get("action", [""])[0]
    value = fields.get("value", [""])[0]
    if action in ("Play", "Pause", "Previous", "Next"):
        call(name, PATH, PLAYER, action)
    elif action == "volume" and 0 <= float(value) <= 1:
        call(name, PATH, PROPERTIES, "Set", "ssv", PLAYER, "Volume", "d", str(float(value)))
    elif action == "seek" and value.isascii() and value.isdigit():
        track = fields.get("track", [""])[0]
        if not re.fullmatch(r"/(?:[a-zA-Z0-9_]+/)*[a-zA-Z0-9_]+", track) or int(value) >= 2**63:
            raise ValueError
        call(name, PATH, PLAYER, "SetPosition", "ox", track, value)
    else:
        raise ValueError
