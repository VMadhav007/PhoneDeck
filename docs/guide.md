# PhoneDeck setup and usage

Build the [native Android client](../mobile-native/README.md#build-and-sign) or follow the [debug installation steps](../README.md#installation). Run the desktop bridge as your normal desktop user.

## Connect the installed app to your PC

Enable USB debugging on the phone, connect it with a USB data cable, and accept the debugging prompt. Run these commands on the PC from the PhoneDeck repository root as your normal desktop user.

```sh
python3 phonedeck.py
```

Leave the bridge running and open PhoneDeck from the phone's launcher. With Android Platform Tools (`adb`) installed on the PC, the bridge automatically sets up the USB connection and restores it a few seconds after you replug the cable. If it does not connect, check that `adb devices` shows one USB phone as `device`. Keep the bridge on port 8765 for this APK configuration.

## Connect over Wi-Fi

Install an APK built from this version. Put the phone and PC on the same local network, then run these commands from the repository root.

```sh
ip -br -4 address
python3 phonedeck.py --wifi 192.168.1.42
```

Replace the example address with the PC's LAN IPv4 address. On the phone, open the three-dot menu in the bottom dock and choose **Desktop connection**. Enter the address and pairing key printed by the bridge, then tap **Connect over Wi-Fi**. Allow local network access if Android asks. The bridge issues a fresh key on every restart. Choose **Use USB** to switch back.

Wi-Fi uses unencrypted HTTP for the desktop controls, so use it on a trusted network. Enter passwords for new desktop Wi-Fi networks over USB. If a PC firewall blocks the connection, allow TCP port 8765 from your local network.

## Desktop compatibility

Linux is the supported desktop platform. Mouse uses GNOME, and Monitor requires the Linux DDC/CI setup below. On Windows the bridge has basic Dock shortcuts for Files, Notepad, and Calculator, but the Music, Metrics, Processes, Monitor, and Mouse panels currently rely on Linux desktop services. The Clock features run on the Android phone.

## Phone and desktop behavior

PhoneDeck opens fullscreen in landscape and keeps the phone screen awake while the app is in the foreground. Swipe left or right to change views. Swipe down on the navigation dock to hide it. Swipe up from the bottom of the app or tap the handle to bring it back. Swipe from the Android system navigation edge to reveal the system buttons temporarily.

PhoneDeck starts in OLED dark mode. Open the three-dot menu in the navigation dock to switch themes or open **Background settings**. The app remembers your theme. Tap **Add art**, select one or more JPG, PNG, GIF, WebP, or MP4 files, then tap a preview to choose your background. The Clock view can hide its controls. Tap the clock face to show them again.

Use the Clock toolbar to switch between Time, Stopwatch, Alarm, and Pomodoro. The settings button opens controls for the selected mode. Enable device notifications for alarm and Pomodoro reminders while PhoneDeck is in the background.

Open **Media** in the navigation dock and tap the folder icon to choose from your saved files. Use **Add media** to import one or more files, or **Remove** to delete a file from the library. The compact panel shows a still preview while your wallpaper keeps playing. Tap the fullscreen icon to play animated images or videos, then tap the media or press Android Back to return to the compact panel. Swipe up or down on the preview or fullscreen media to cycle through your library. PhoneDeck remembers the selection.

In **Metrics**, swipe up or down in the panel to switch between PC Metrics, Processes, and Mouse. Use the buttons on the right to switch without scrolling the process list or moving the mouse. Monitor has its own tab after Media.

The App Dock shows three rows at a time. Swipe vertically to reach additional rows. Tap Wi-Fi or Bluetooth to toggle the desktop radio. Long-press Wi-Fi to choose a network, Bluetooth to choose a device, or Mute to choose the desktop’s audio output. You can enter a Wi-Fi password on the phone. Networks with enterprise settings and Bluetooth devices that require pairing confirmation may need a step on the PC. The Wi-Fi and Bluetooth pickers also have a Desktop settings button. Crunchyroll and JioHotstar open in the desktop’s default browser.

Music uses the Linux desktop's MPRIS session through `busctl`. Start playback in a desktop app that exposes MPRIS. Playback stays on the PC. The volume slider controls the default desktop audio output via WirePlumber or PulseAudio when available.

Tap **Lyrics** in Recorder to open the fullscreen view. Swipe up or down to change lyric styles. The app remembers your last choice. Android’s Reduce Motion setting displays synchronized static text. Press Android Back to return to Recorder for playback controls.

Spotify playback is detected through the Linux desktop session without Spotify OAuth. The bridge looks up synchronized lyrics through [LRCLIB](https://lrclib.net/) and stores up to 128 successful lookups in `~/.cache/phonedeck/lyrics-v1` (or the equivalent under `XDG_CACHE_HOME`). Previously matched tracks can use this cache offline. The Linux package `python3-gi` enables immediate MPRIS events. `python3-yaml` enables LRCLIB's native word timings. The optional Linux package `python3-pil` enables palette extraction from Spotify covers.

Processes uses the same RAM calculation as GNOME System Monitor's Memory column on Linux. Compare individual readings by PID in the group details. The group total adds the readings for its members. A dash means a reading is unavailable, and ≥ marks a group with some unavailable readings.

## Monitor control

The Monitor panel uses `ddcutil` on Linux to control a Lenovo Legion R24e over HDMI or DisplayPort. Enable DDC/CI in the monitor’s Port Settings. The desktop user needs read and write access to the corresponding `/dev/i2c-*` device. If the device is missing, load the kernel module with `sudo modprobe i2c-dev`. Run `ddcutil detect` as your desktop user to confirm the display is reachable.

Brightness is available in Standard and Custom FPS2. The other hardware game modes lock the slider. Custom FPS2 samples the picture settings the R24e exposes over DDC/CI, then applies them in Standard with your Standard brightness. The monitor briefly shows FPS2 during the copy. Selecting Standard restores the picture settings saved before applying Custom FPS2 and keeps the current brightness. Use the monitor’s menu for controls its firmware only exposes there.

## Mouse

Open Mouse on the phone and drag inside the outlined trackpad to move the desktop pointer. Tap to click, tap the lower-right corner or use two fingers to right-click, and slide with two fingers to scroll.

Mouse control uses the local GNOME desktop session through Mutter and needs Python’s PyGObject bindings (`python3-gi` on Ubuntu). Start the bridge as your desktop user, then connect the phone over USB as usual.
