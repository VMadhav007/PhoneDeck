# PhoneDeck on Windows

The bridge targets Windows 10 22H2 and Windows 11 on x64. Windows hardware validation is pending. Run it as your normal signed-in desktop user. Linux keeps its existing commands and dependencies.

## First run

1. Install [64-bit Python 3.12](https://www.python.org/downloads/windows/) with the Python launcher. For USB, install [Android Platform Tools](https://developer.android.com/tools/releases/platform-tools) and put the folder containing `adb.exe` on PATH.
2. Extract the whole bridge folder somewhere writable. Double-click **start-windows.cmd**. It creates a local Python environment and installs the Windows packages on first use. Subsequent launches reuse it. Leave the terminal open. Press Ctrl+C to stop.
3. Install the updated Android APK. The debug build has its own app data and can coexist with the release. Enable USB debugging, connect a data cable, and accept the prompt on Android. Check `adb devices` if needed.
4. Open the Dock. **Windows connected** confirms detection. No OS selector is needed. The bridge also works with older clients, which lack the Windows label and embedded artwork support.

For Wi-Fi, use PowerShell from the extracted directory. Replace the example with the IPv4 address of your PC from `ipconfig`.

```powershell
.\start-windows.cmd --wifi 192.168.1.42
```

Choose **Desktop connection** on the phone and enter the address and temporary key. Use a trusted private network. HTTP is unencrypted. Allow inbound TCP 8765 only on the private network if needed. New Wi-Fi passwords require USB. Changing or disabling the active PC network can disconnect the phone.

## What Windows provides

- **Dock** uses installed apps, Windows settings and browser shortcuts. VS Code needs a standard installation or Code.exe on PATH. Spotify and Discord have web fallbacks. Long-press Mute to choose the default multimedia and console audio output.
- **Music** uses Windows system media controls and Core Audio. The player determines seek, artwork, timeline accuracy and playback availability. Lyrics use the existing LRCLIB lookup and local cache.
- **Wi-Fi and Bluetooth** need enabled adapters and Windows permissions. Allow location access for desktop apps if scanning is denied. Windows may require local confirmation, enterprise credentials, or connecting a paired Bluetooth audio or HID device in Settings. The picker attempts service discovery and reports when Windows needs to finish the connection.
- **Metrics** uses Windows counters for CPU, memory, network and supported GPU engines. For CPU/GPU temperature, power and GPU clock, run [Libre Hardware Monitor](https://github.com/LibreHardwareMonitor/LibreHardwareMonitor) with WMI sensors available. Missing readings stay blank. The bridge does not start a hardware monitor.
- **Processes** reports working-set RAM. Ending an eligible process on Windows forces termination and can lose unsaved data. PhoneDeck rechecks ownership, name, creation time, and critical status before terminating.
- **Mouse** uses Windows SendInput. Elevated apps, the lock screen and UAC prompts can block input.
- **Monitor** requires one Lenovo Legion R24e (LEN67CC), DDC/CI enabled, a compatible display driver and a direct HDMI or DisplayPort connection. Use extended mode for multiple displays. Standard and Custom FPS2 use the same picture logic as Linux. Profiles are stored under `%LOCALAPPDATA%\PhoneDeck\monitor`.

## Verify on a Windows PC

After first launch, run the following in PowerShell from the same directory. These checks read counters and radio inventory without changing the desktop.

```powershell
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
```

Check the Dock, start and pause music, seek, view lyrics and artwork, adjust audio, and compare Metrics with Task Manager. Test pointer motion, both buttons, and scrolling. Check device lists before switching devices. For termination tests, use a new empty Notepad window only. Test monitor controls only on the supported display. Finally unplug and reconnect USB, then verify Wi-Fi pairing separately.
