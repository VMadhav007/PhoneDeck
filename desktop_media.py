"""Control Linux desktop playback and audio output."""
import json
import os
import re
import subprocess
import sys

PREFIX = "org.mpris.MediaPlayer2."
PATH = "/org/mpris/MediaPlayer2"
PLAYER = "org.mpris.MediaPlayer2.Player"
PROPERTIES = "org.freedesktop.DBus.Properties"
PIPEWIRE_SINK = "@DEFAULT_AUDIO_SINK@"
PULSE_SINK = "@DEFAULT_SINK@"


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


def audio_call(*arguments):
    try:
        return subprocess.run(arguments, capture_output=True, text=True, check=True, timeout=2,
                              env={**os.environ, "LC_ALL": "C"}).stdout.strip()
    except (OSError, subprocess.SubprocessError) as error:
        raise MediaError("Could not control the PC audio output.") from error


def output_audio():
    try:
        reading = audio_call("wpctl", "get-volume", PIPEWIRE_SINK)
        match = re.fullmatch(r"Volume:\s+([0-9]+(?:\.[0-9]+)?)\s*(\[MUTED\])?", reading)
        if match:
            return "wpctl", float(match[1]), bool(match[2])
    except MediaError:
        pass
    try:
        reading = audio_call("pactl", "get-sink-volume", PULSE_SINK)
        levels = re.findall(r"([0-9]+)\s*/\s*[0-9]+%", reading)
        if levels:
            muted = audio_call("pactl", "get-sink-mute", PULSE_SINK) == "Mute: yes"
            return "pactl", max(map(int, levels)) / 65536, muted
    except MediaError:
        pass
    return None


def set_output_volume(value):
    level = float(value)
    if not 0 <= level <= 1:
        raise ValueError
    output = output_audio()
    if not output:
        raise MediaError("PC audio output is unavailable.")
    tool, _, muted = output
    if tool == "wpctl":
        audio_call(tool, "set-volume", PIPEWIRE_SINK, str(level))
        if muted and level > 0:
            audio_call(tool, "set-mute", PIPEWIRE_SINK, "0")
    else:
        audio_call(tool, "set-sink-volume", PULSE_SINK, str(round(level * 65536)))
        if muted and level > 0:
            audio_call(tool, "set-sink-mute", PULSE_SINK, "0")


def state():
    if not sys.platform.startswith("linux"):
        raise MediaError("PC media controls currently require a Linux desktop.")
    output = output_audio()
    output_state = {"outputVolume": output[1], "outputMuted": output[2]} if output else {}
    try:
        names = call("org.freedesktop.DBus", "/org/freedesktop/DBus",
                     "org.freedesktop.DBus", "ListNames")
    except MediaError:
        if output_state:
            return output_state
        raise
    selected = None
    for name in sorted(names, key=lambda name: (not is_spotify(name), name)):
        if not name.startswith(PREFIX) or name == PREFIX + "playerctld":
            continue
        try:
            props = call(name, PATH, PROPERTIES, "GetAll", "s", PLAYER)
        except MediaError:
            continue  # A tab or app may close during discovery.
        values = {key: item["data"] for key, item in props.items()}
        status = values.get("PlaybackStatus")
        rank = ({"Stopped": 0, "Paused": 1, "Playing": 2}.get(status, 0), is_spotify(name))
        if selected is None or rank > selected[0]:
            selected = rank, name, status, values
        if rank[0] == 2:
            break
    if selected is None:
        return output_state
    _, name, status, values = selected
    meta = {key: item["data"] for key, item in values.get("Metadata", {}).items()}
    control = values.get("CanControl", False)
    track = meta.get("mpris:trackid", "")
    length = meta.get("mpris:length", 0)
    try:
        identity = call(name, PATH, PROPERTIES, "Get", "ss",
                        "org.mpris.MediaPlayer2", "Identity")["data"]
    except MediaError:
        identity = name[len(PREFIX):].split(".")[0]
    artists = meta.get("xesam:artist", [])
    return dict(player=name, source=identity, status=status, track=track,
                title=meta.get("xesam:title") or "Unknown track",
                artist=" · ".join(artists), artists=artists, album=meta.get("xesam:album", ""),
                art=meta.get("mpris:artUrl", ""), length=length,
                position=values.get("Position", 0), rate=values.get("Rate", 1), volume=values.get("Volume"),
                previous=control and values.get("CanGoPrevious", False),
                next=control and values.get("CanGoNext", False),
                toggle=control and values.get("CanPause" if status == "Playing" else "CanPlay", False),
                seek=bool(control and values.get("CanSeek") and length > 0 and track),
                adjustVolume=control and "Volume" in values, **output_state)


def is_spotify(name):
    return name.lower().removeprefix(PREFIX.lower()).split(".", 1)[0] == "spotify"


def command(fields):
    action = fields.get("action", [""])[0]
    value = fields.get("value", [""])[0]
    if action == "output-volume":
        set_output_volume(value)
        return
    name = fields.get("player", [""])[0]
    if not re.fullmatch(r"org\.mpris\.MediaPlayer2\.[A-Za-z0-9_.-]+", name):
        raise ValueError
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
