"""Core Audio endpoints, always called on the WinRT worker."""


async def output(action=None, value=None):
    from pycaw.utils import AudioUtilities
    volume = AudioUtilities.GetSpeakers().EndpointVolume
    if action == "mute":
        volume.SetMute(int(not volume.GetMute()), None)
    elif action == "output-volume":
        volume.SetMasterVolumeLevelScalar(value, None)
        if value > 0 and volume.GetMute():
            volume.SetMute(0, None)
    return dict(outputVolume=volume.GetMasterVolumeLevelScalar(), outputMuted=bool(volume.GetMute()))


async def devices(identifier):
    import asyncio
    from pycaw.constants import ERole
    from pycaw.utils import AudioUtilities
    outputs = AudioUtilities.GetAllDevices(data_flow=0, device_state=1)
    if identifier:
        if not any(device.id == identifier for device in outputs):
            raise OSError("Output disconnected")
        AudioUtilities.SetDefaultDevice(identifier, [ERole.eConsole, ERole.eMultimedia])
        for _ in range(5):
            if AudioUtilities.GetSpeakers().id == identifier:
                break
            await asyncio.sleep(.1)
        else:
            raise OSError("Output did not switch")
    current = AudioUtilities.GetSpeakers().id
    return [dict(id=d.id, label=d.FriendlyName or d.id, selected=d.id == current,
                 selectable=True) for d in outputs]


def player_volume(player, value=None):
    """Fallback for players whose mixer session can be identified unambiguously."""
    from pycaw.utils import AudioUtilities
    import psutil
    name = player.casefold().split("\\")[-1]
    if name.startswith("spotifyab.spotifymusic_"):
        name = "spotify.exe"
    if not name.endswith(".exe"):
        return None
    matches = []
    for session in AudioUtilities.GetAllSessions():
        try:
            process = session.Process
            if process and process.name().casefold() == name:
                matches.append(session.SimpleAudioVolume)
        except (psutil.Error, OSError):
            continue
    if len(matches) != 1:
        return None
    volume = matches[0]
    if value is not None:
        volume.SetMasterVolume(value, None)
    return volume.GetMasterVolume()
