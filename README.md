# PhoneDeck

Turn a spare Android phone into a control deck for Linux and Windows. The Android client is built with **Kotlin and Jetpack Compose**. A Python bridge runs in your desktop session and accepts commands over USB or paired local Wi-Fi.

## What you can do

| On your phone | At your desk |
| --- | --- |
| **App Dock** | Launch desktop apps and switch Wi-Fi, Bluetooth, and audio devices. |
| **Music & lyrics** | Control desktop music and volume, and watch live animated kinetic lyrics in fullscreen on supported tracks. |
| **Metrics & processes** | Watch live system readings, inspect resource usage, and end eligible processes. |
| **Trackpad & monitor** | Move the pointer from your phone on GNOME or Windows and adjust brightness on a compatible Lenovo Legion R24e. |
| **Clock & media** | Leave a fullscreen clock on your desk, start a Pomodoro, or display your own photos, GIFs, and videos. |

## Installation

PhoneDeck uses one Android app for both desktops. The bridge detects the PC operating system at startup. Follow the instructions for your PC, then choose USB or Wi-Fi.

### 1. Set up the PC

#### Windows 10 or 11 (PowerShell)

Install [Git for Windows](https://git-scm.com/download/win) and [Python 3.12 x64](https://www.python.org/downloads/windows/) with the Python launcher. For USB, install [Android Platform Tools](https://developer.android.com/tools/releases/platform-tools) and add the folder containing `adb.exe` to your PATH. Open a new PowerShell window and run these commands.

```powershell
py -3.12 --version
git clone https://github.com/VMadhav007/PhoneDeck.git
cd PhoneDeck
```

The Windows launcher creates a local `.venv` and installs dependencies on first run. It needs internet access for that step. Windows hardware testing is still pending. See the [Windows guide](docs/windows.md) for permissions, device support and tests.

#### Linux (Ubuntu or Debian)

Install Git, Python 3.10 or newer and ADB, then clone the repository.

```sh
sudo apt update
sudo apt install git python3 adb
git clone https://github.com/VMadhav007/PhoneDeck.git
cd PhoneDeck
```

For GNOME mouse control, media events, Wi-Fi selection, album colors, word timings and monitor controls, install the optional desktop integrations.

```sh
sudo apt install python3-gi gir1.2-nm-1.0 python3-pil python3-yaml ddcutil
```

See the [Linux setup guide](docs/guide.md) for desktop services and monitor permissions.

### 2. Install the Android app

If PhoneDeck is already installed on your Android 10 or newer phone, skip to step 3. To build from source, install JDK 17 or 21, Android SDK Platform 35, Build Tools 35.0.0 and Platform Tools. Enable USB debugging, connect the phone with a data cable and accept the authorization prompt. Run the commands below from the repository root. Adjust the SDK path if yours differs.

**Windows PowerShell**

```powershell
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
$env:Path = "$env:ANDROID_HOME\platform-tools;$env:Path"
adb devices
.\mobile-native\gradlew.bat -p mobile-native :app:installDebug
```

**Linux**

```sh
export ANDROID_HOME="$HOME/Android/Sdk"
export PATH="$ANDROID_HOME/platform-tools:$PATH"
adb devices
./mobile-native/gradlew -p mobile-native :app:installDebug
```

The phone should appear as `device` in the ADB output. The debug app stores its data separately from the release app. See the [Android build guide](mobile-native/README.md#build-and-sign) for signed releases.

### 3. Start the bridge

Run **one** of the following options from the `PhoneDeck` directory as your normal desktop user. Leave the terminal open while using the app. Press Ctrl+C to stop the bridge.

#### USB

Enable USB debugging and authorize the PC if you have not already done so. Connect one phone, then run the commands for your PC.

**Windows PowerShell**

```powershell
adb devices
.\start-windows.cmd
```

**Linux**

```sh
adb devices
python3 phonedeck.py
```

Open PhoneDeck. The bridge sets up USB forwarding automatically and restores it after reconnecting the cable. If the app was paired over Wi-Fi, choose **Desktop connection → Use USB**.

#### Wi-Fi

Connect the PC and phone to the same trusted network. Use the first command to find your PC’s LAN IPv4 address. Replace `192.168.1.42` in the second command with that address.

**Windows PowerShell**

```powershell
ipconfig
.\start-windows.cmd --wifi 192.168.1.42
```

**Linux**

```sh
ip -br -4 address
python3 phonedeck.py --wifi 192.168.1.42
```

On the phone, open **… → Desktop connection**, enter the address and pairing key printed in the terminal, then tap **Connect over Wi-Fi**. The key changes each time the bridge starts. Wi-Fi uses unencrypted HTTP. Only allow TCP port 8765 on a trusted private network. Use USB to enter a new desktop Wi-Fi password.

See the [Android controls](mobile-native/README.md#controls) for clock faces, animated lyrics and media.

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
