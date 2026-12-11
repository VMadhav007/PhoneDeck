# PhoneDeck setup and usage

[Back to the project overview](../README.md)

## Install the standalone Android app

From the repository root, install the mobile dependencies and run the APK build profile. This uses Expo's cloud build service, which uploads the mobile project to Expo. Sign in to an Expo account with access to the linked EAS project, then follow the Android signing prompts on the first build. [Expo APK build guide](https://docs.expo.dev/build-reference/apk/)

```sh
npm ci --prefix mobile
cd mobile
npx eas-cli@latest login --browser
npx eas-cli@latest build --platform android --profile apk
```

For a fork using your own Expo account, remove the upstream `expo.owner` and `expo.extra.eas.projectId` entries from your local copy of [mobile/app.json](../mobile/app.json). From `mobile/`, run `npx eas-cli@latest project:init` to link your fork to a project you own before building.

Download the APK from the build link and open it on the phone to install. If the phone is already connected over USB, you can also run `adb -d install -r /path/to/PhoneDeck.apk`.

The `apk` profile builds a standalone release. It runs directly from the Android launcher without Expo Go or Metro.

### Build the APK locally

To build on your PC instead, set up a JDK and the Android SDK with API 37. From the `mobile` directory, run the following. The generated project's default signing is suitable for personal sideloading. Keep using the same signing key when you update an installed APK. [Expo local Android setup](https://docs.expo.dev/get-started/set-up-your-environment/?buildEnv=local&mode=development-build)

```sh
npx expo prebuild --platform android --no-install
cd android
./gradlew :app:assembleRelease
```

The APK is at `mobile/android/app/build/outputs/apk/release/app-release.apk`, relative to the repository root.

### Connect the installed app to your PC

Enable USB debugging on the phone, connect it with a USB data cable, and accept the debugging prompt. Run these commands on the PC from the PhoneDeck repository root as your normal desktop user.

```sh
python3 phonedeck.py
```

Leave the bridge running and open PhoneDeck from the phone's launcher. With Android Platform Tools (`adb`) installed on the PC, the bridge automatically sets up the USB connection and restores it a few seconds after you replug the cable. If it does not connect, check that `adb devices` shows one USB phone as `device`. Keep the bridge on port 8765 for this APK configuration.

### Connect over Wi-Fi

Install an APK built from this version. Put the phone and PC on the same local network, then run these commands from the repository root.

```sh
ip -br -4 address
python3 phonedeck.py --wifi 192.168.1.42
```

Replace the example address with the PC's LAN IPv4 address. On the phone, open the three-dot menu in the bottom dock and choose **Desktop connection**. Enter the address and pairing key printed by the bridge, then tap **Connect over Wi-Fi**. Allow local network access if Android asks. The bridge issues a fresh key on every restart. Choose **Use USB** to switch back.

Wi-Fi uses unencrypted HTTP for the desktop controls, so use it on a trusted network. Enter passwords for new desktop Wi-Fi networks over USB. If a PC firewall blocks the connection, allow TCP port 8765 from your local network.

## Develop on Android over USB

Use Node.js 22.13 or later from the Node 22 LTS line, Python 3, and Android Platform Tools (`adb`) on the PC. Install [Expo Go for SDK 58](https://expo.dev/go) on the phone. Enable USB debugging, connect with a data cable, and accept the phone's USB debugging prompt. Run these commands from the repository root in your Linux desktop session:

```sh
npm ci --prefix mobile
python3 phonedeck.py --usb
```

The command starts the desktop bridge and Metro on the PC, forwards both ports over USB with `adb reverse`, and opens PhoneDeck in Expo Go. Metro serves changes to `mobile/src/` through Fast Refresh. Press `r` in the terminal if Expo Go resumes an old session after you restart Metro. If you reconnect the cable, restart the command to restore USB forwarding. Press Ctrl+C to stop both services.

Metro uses port 8081 and the desktop bridge uses port 8765 by default. Pass `--port PORT` to select a different bridge port. Both services listen locally, so the phone and PC can be on different networks. Running `python3 phonedeck.py` starts only the desktop bridge.

For a smoother Expo Go preview, stop the development session and run `python3 phonedeck.py --usb --production`. This serves minified production JavaScript. Use the regular `--usb` launch when making edits with Fast Refresh.

If Expo Go reports `Failed to fetch` or a download error, close its old preview and stop the old PhoneDeck session. Check that `adb devices` shows your connected phone as `device`. Run `python3 phonedeck.py --usb --clear` to restart Metro and the bridge and restore USB forwarding. If the default Metro port is still occupied by another session, use a free port such as `--metro-port 8082`. Keep the PC terminal running while using the preview.

## Desktop compatibility

The Linux bridge uses GNOME for Mouse and DDC/CI for the Lenovo R24e Monitor panel. Clock, alarms, wallpapers, and the personal media library run on Android with either desktop.

### Windows setup

Windows support on this branch is experimental and has been reviewed statically. Use a signed-in Windows 10 (version 1809 or newer) or Windows 11 desktop and 64-bit Python 3.12. From a checkout of this branch, open PowerShell in the repository root and run these commands as your normal desktop user.

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-windows.txt
```

**USB.** Install Android SDK Platform Tools, add the directory containing `adb.exe` to your PATH, and enable USB debugging on the phone. Connect the cable and accept the authorization prompt. If Windows does not recognize the phone, install its manufacturer's ADB driver.

```powershell
adb devices
.\.venv\Scripts\python.exe phonedeck.py
```

When the phone appears as `device`, open PhoneDeck on Android and leave the bridge running. To preview this branch's Android source in Expo Go, follow the Node and Expo prerequisites above, run `npm.cmd ci --prefix mobile`, and start the same Python command with `--usb`.

**Wi-Fi.** Use `ipconfig` to find the active adapter's IPv4 address. Substitute it below, then enter the printed address and pairing key in **Desktop connection** on the phone. If Windows Firewall prompts, allow Python on the trusted private network.

```powershell
.\.venv\Scripts\python.exe phonedeck.py --wifi 192.168.1.42
```

| Panel | Windows behavior |
| --- | --- |
| Dock | Launch apps, lock the desktop, mute audio, or open Windows Settings for Wi-Fi, Bluetooth, and sound devices. Radio toggles and in-app device pickers are Linux features. |
| Music | Read the active Windows media session, control playback and seeking when the player allows them, and adjust default output volume. Synced lyrics need a title, artist, duration, and a matching LRCLIB entry. Album artwork and cover palettes are Linux features. |
| Mouse | Move, left-click, right-click, and scroll in ordinary desktop windows. Windows restricts input to elevated windows and the secure desktop. |
| Metrics and processes | View CPU, RAM, network rates, and read-only process groups. Process RAM is the Windows working set. Use the Android app from this branch to display and sort that RAM metric. GPU, temperature, and power counters are Linux features. |
| Monitor | R24e brightness and picture presets require the Linux bridge. |

## Phone and desktop behavior

PhoneDeck opens fullscreen in landscape and keeps the phone screen awake while the app is in the foreground. Swipe left or right to change views. Swipe down on the navigation dock to hide it. Swipe up from the bottom of the app or tap the handle to bring it back. Swipe from the Android system navigation edge to reveal the system buttons temporarily.

PhoneDeck starts in OLED dark mode. Open the three-dot menu in the navigation dock to switch themes or open **Background settings**. The app remembers your theme. Tap **Add art**, select one or more JPG, PNG, GIF, WebP, or MP4 files, then tap a preview to choose your background. The Clock view can hide its controls. Tap the clock face to show them again.

Use the Clock toolbar to switch between Time, Stopwatch, Alarm, and Pomodoro. The settings button opens controls for the selected mode. Enable device notifications for alarm and Pomodoro reminders while PhoneDeck is in the background.

Open **Media** in the navigation dock and tap the folder icon to choose from your saved files. Use **Add media** to import one or more files, or **Remove** to delete a file from the library. The compact panel shows a still preview while your wallpaper keeps playing. Tap the fullscreen icon to play animated images or videos, then tap the media or press Android Back to return to the compact panel. Swipe up or down on the preview or fullscreen media to cycle through your library. PhoneDeck remembers the selection.

In **Metrics**, swipe up or down in the panel to switch between PC Metrics, Processes, and Mouse. Use the buttons on the right to switch without scrolling the process list or moving the mouse. Monitor has its own tab after Media.

The App Dock shows three rows at a time. Swipe vertically to reach additional rows. Tap Wi-Fi or Bluetooth to toggle the desktop radio. Long-press Wi-Fi to choose a network, Bluetooth to choose a device, or Mute to choose the desktop’s audio output. You can enter a Wi-Fi password on the phone. Networks with enterprise settings and Bluetooth devices that require pairing confirmation may need a step on the PC. The Wi-Fi and Bluetooth pickers also have a Desktop settings button. Crunchyroll and JioHotstar open in the desktop’s default browser.

Music uses the Linux desktop's MPRIS session through `busctl`. Start playback in a desktop app that exposes MPRIS. Playback stays on the PC. The volume slider controls the default desktop audio output via WirePlumber or PulseAudio when available.

Tap **Lyrics** in Recorder to open the fullscreen view. Voxel uses BBH Hegarty and a synchronized word stack. Android’s Reduce Motion setting displays synchronized static text. Press Android Back to return to Recorder for playback controls.

Spotify playback is detected through the Linux desktop session without Spotify OAuth. The bridge looks up synchronized lyrics through [LRCLIB](https://lrclib.net/) and stores up to 128 successful lookups in `~/.cache/phonedeck/lyrics-v1` (or the equivalent under `XDG_CACHE_HOME`). Previously matched tracks can use this cache offline. The Linux package `python3-gi` enables immediate MPRIS events. `python3-yaml` enables LRCLIB's native word timings. The optional Linux package `python3-pil` enables palette extraction from Spotify covers.

Processes uses the same RAM calculation as GNOME System Monitor's Memory column on Linux. Compare individual readings by PID in the group details. The group total adds the readings for its members. A dash means a reading is unavailable, and ≥ marks a group with some unavailable readings.

## Monitor control

The Monitor panel uses `ddcutil` on Linux to control a Lenovo Legion R24e over HDMI or DisplayPort. Enable DDC/CI in the monitor’s Port Settings. The desktop user needs read and write access to the corresponding `/dev/i2c-*` device. If the device is missing, load the kernel module with `sudo modprobe i2c-dev`. Run `ddcutil detect` as your desktop user to confirm the display is reachable.

Brightness is available in Standard and Custom FPS2. The other hardware game modes lock the slider. Custom FPS2 samples the picture settings the R24e exposes over DDC/CI, then applies them in Standard with your Standard brightness. The monitor briefly shows FPS2 during the copy. Selecting Standard restores the picture settings saved before applying Custom FPS2 and keeps the current brightness. Use the monitor’s menu for controls its firmware only exposes there.

## Mouse

Open Mouse on the phone and drag inside the outlined trackpad to move the desktop pointer. Tap to click, tap the lower-right corner or use two fingers to right-click, and slide with two fingers to scroll.

Mouse control uses the local GNOME desktop session through Mutter and needs Python’s PyGObject bindings (`python3-gi` on Ubuntu). Start the bridge as your desktop user, then connect the phone over USB as usual.
