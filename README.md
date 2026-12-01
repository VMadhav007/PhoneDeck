# PhoneDeck

PhoneDeck is an Android app with five views for your Linux desktop. The App Dock launches shortcuts, Music controls desktop playback, Metrics shows live readings, Processes shows resource usage and lets you end eligible tasks, and Clock provides a fullscreen display, alarm, timer, and stopwatch.

## Develop on Android over USB

Use Node.js 22.13 or later from the Node 22 LTS line, Python 3, and Android Platform Tools (`adb`) on the PC. Install [Expo Go for SDK 58](https://expo.dev/go) on the phone. Enable USB debugging, connect with a data cable, and accept the phone's USB debugging prompt. Run these commands from the repository root in your Linux desktop session:

```sh
npm ci --prefix mobile
python3 phonedeck.py --usb
```

The command starts the desktop bridge and Metro on the PC, forwards both ports over USB with `adb reverse`, and opens PhoneDeck in Expo Go. Metro serves changes to `mobile/src/` through Fast Refresh. Press `r` in the terminal if Expo Go resumes an old session after you restart Metro. If you reconnect the cable, restart the command to restore USB forwarding. Press Ctrl+C to stop both services.

Metro uses port 8081 and the desktop bridge uses port 8765 by default. Pass `--port PORT` to select a different bridge port. Both services listen locally, so the phone and PC can be on different networks. Running `python3 phonedeck.py` starts only the desktop bridge.

For a smoother Expo Go preview, stop the development session and run `python3 phonedeck.py --usb --production`. This serves minified production JavaScript. Use the regular `--usb` launch when making edits with Fast Refresh.

If Expo Go opens an older production preview after reloading, stop the session and run `python3 phonedeck.py --usb --metro-port 8082` to open a fresh development preview.

## Phone and desktop behavior

PhoneDeck stays fullscreen and keeps the phone screen awake while the app is in the foreground. Swipe in from the system navigation edge to reveal Android's buttons temporarily. That edge is normally the bottom in portrait and the side in landscape with three-button navigation. Swipe left or right to change views. The page dots appear during the swipe and disappear one second after the page settles. While the dots are visible, tap one to jump directly to a view. The Clock view can hide its controls. Tap the clock face to show them again. Clock alarms and timers chime while the app is active and report an overdue alert on return.

Music uses the Linux desktop's MPRIS session through `busctl`. Start playback in a desktop app that exposes MPRIS. Playback stays on the PC, and the phone enables the controls the player supports.
