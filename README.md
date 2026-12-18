# PhoneDeck

Turn a spare Android phone into a control deck for Linux. The Android client is built with **Kotlin and Jetpack Compose**. A Python bridge runs in your desktop session and accepts commands over USB or paired local Wi-Fi.

## What you can do

| On your phone | At your desk |
| --- | --- |
| **App Dock** | Launch desktop apps and switch Wi-Fi, Bluetooth, and audio devices. |
| **Music & lyrics** | Control desktop music and volume, and watch live animated kinetic lyrics in fullscreen on supported tracks. |
| **Metrics & processes** | Watch live system readings, inspect resource usage, and end eligible processes. |
| **Trackpad & monitor** | Move the pointer from your phone on GNOME and adjust brightness on a compatible Lenovo Legion R24e. |
| **Clock & media** | Leave a fullscreen clock on your desk, start a Pomodoro, or display your own photos, GIFs, and videos. |

## Installation

### 1. Set up the desktop bridge

On your Linux PC, install Git and Python 3. For USB, also install Android Platform Tools (`adb`). On Debian or Ubuntu, run:

```sh
sudo apt update
sudo apt install git python3 adb
```

Clone PhoneDeck and enter the repository directory:

```sh
git clone https://github.com/VMadhav007/PhoneDeck.git
cd PhoneDeck
```

### 2. Build and install the Android app

Use Android 10 or newer, JDK 17 or 21, Android SDK Platform 35 and Build Tools 35.0.0. Set `ANDROID_HOME` to your SDK directory. After cloning the repository, connect your phone with USB debugging enabled and authorize the computer.

```sh
cd mobile-native
./gradlew :app:installDebug
cd ..
```

The debug app uses a separate package. For a signed release, follow the [Android build instructions](mobile-native/README.md#build-and-sign).

### 3. Connect your phone

**USB.** Enable USB debugging on Android, plug the phone in with a data cable, and accept the debugging prompt. Run these commands from the PhoneDeck directory as your normal desktop user:

```sh
adb devices
python3 phonedeck.py
```

Your phone should appear as `device` in the first command's output. Leave the bridge running and open PhoneDeck on Android. The bridge sets up USB forwarding automatically.

**Wi-Fi.** Connect both devices to the same trusted local network. Find the PC's LAN IPv4 address, then start the bridge with that address in place of `192.168.1.42`:

```sh
ip -br -4 address
python3 phonedeck.py --wifi 192.168.1.42
```

In PhoneDeck, open the three-dot menu and choose **Desktop connection**. Enter the address and pairing key shown by the bridge, then tap **Connect over Wi-Fi**.

See the [setup guide](docs/guide.md) for PC integration and the [Android controls](mobile-native/README.md#controls) for clock faces, animated lyrics, and media.

## Start the desktop bridge at sign-in

Run the commands from your PhoneDeck checkout. These entries start the bridge in USB mode at your next desktop sign-in.

### Linux (GNOME, KDE Plasma, and other XDG desktops)

```sh
autostart="${XDG_CONFIG_HOME:-$HOME/.config}/autostart"
mkdir -p "$autostart"
cat > "$autostart/phonedeck.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=PhoneDeck
Exec="$(command -v python3)" "$(pwd)/phonedeck.py"
Terminal=false
EOF
```

To remove it from future sign-ins, run:

```sh
rm -f "${XDG_CONFIG_HOME:-$HOME/.config}/autostart/phonedeck.desktop"
```

## License

A project-wide license has yet to be added. Third-party font notices are in [`mobile-native/app/src/main/assets`](mobile-native/app/src/main/assets).
