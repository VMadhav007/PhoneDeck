<div align="center">
  <img src="mobile/assets/phonedeck-icon.png" alt="" width="88">

  <h1>PhoneDeck</h1>

  <p><strong>Turn a spare Android phone into a control deck for Linux.</strong></p>

  <p>Launch apps, control music, and keep an eye on your PC from a screen that already fits on your desk.</p>

  <p>
    <a href="https://github.com/VMadhav007/PhoneDeck/releases/download/version1/application-e7f6832d-b356-4f09-af53-194a7eaf823c.apk">
      <img src="https://img.shields.io/badge/Download-Android_APK-238636?style=for-the-badge&amp;logo=android&amp;logoColor=white" alt="Download Android APK" width="260">
    </a>
  </p>

  <p>
    <a href="#installation">Installation</a>
    &nbsp;·&nbsp;
    <a href="#screenshots">Screenshots</a>
    &nbsp;·&nbsp;
    <a href="docs/guide.md">Setup guide</a>
    &nbsp;·&nbsp;
    <a href="https://github.com/VMadhav007/PhoneDeck"><strong>★ Star on GitHub</strong></a>
  </p>
</div>

## Demo

https://github.com/user-attachments/assets/f49a7c27-8be3-4c81-afc2-6d925b721a72

## What you can do

| On your phone | At your desk |
| --- | --- |
| **App Dock** | Launch desktop apps and switch Wi-Fi, Bluetooth, and audio devices. |
| **Music & lyrics** | Control desktop music and volume, and watch live animated kinetic lyrics in fullscreen on supported tracks. |
| **Metrics & processes** | Watch live system readings, inspect resource usage, and end eligible processes. |
| **Trackpad & monitor** | Move the pointer from your phone on GNOME and adjust brightness on a compatible Lenovo Legion R24e. |
| **Clock & media** | Leave a fullscreen clock on your desk, start a Pomodoro, or display your own photos, GIFs, and videos. |

PhoneDeck connects to your PC over **USB** or **paired local Wi-Fi**. The Android app is built with Expo and React Native, and a Python bridge runs in your Linux desktop session. In local testing, the bridge used **under 40 MB of RAM** and **about 0.2% CPU**.

## Installation

**Linux is currently the supported desktop platform.** PhoneDeck runs on your Android phone and connects to the Python bridge on your Linux PC over USB or local Wi-Fi.

**Windows preview.** The experimental Windows bridge still needs testing on Windows. Anyone is welcome to try it and share feedback. [Windows branch](https://github.com/VMadhav007/PhoneDeck/tree/codex/windows-compatibility) · [Windows setup and feature availability](https://github.com/VMadhav007/PhoneDeck/blob/codex/windows-compatibility/docs/guide.md#windows-setup)

### 1. Install the Android app

[Download the APK directly](https://github.com/VMadhav007/PhoneDeck/releases/download/version1/application-e7f6832d-b356-4f09-af53-194a7eaf823c.apk) or find it under **Assets** on the [GitHub release page](https://github.com/VMadhav007/PhoneDeck/releases/tag/version1). Open the downloaded APK on your phone and allow installation from your browser or file manager if Android prompts you. The APK runs directly from the Android launcher.

### 2. Set up the desktop bridge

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

### Optional development setup

To preview the app from source, install Node.js 22.13 or later from the Node 22 line and [Expo Go for SDK 58](https://expo.dev/go) on Android. Connect the phone over USB with debugging enabled, then run from the repository root:

```sh
npm ci --prefix mobile
python3 phonedeck.py --usb
```

[Build the APK from source](docs/guide.md#install-the-standalone-android-app) · [Desktop compatibility](docs/guide.md#desktop-compatibility) · [Troubleshooting USB development](docs/guide.md#develop-on-android-over-usb) · [Monitor setup](docs/guide.md#monitor-control)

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

### Windows (experimental)

Use PowerShell from the Windows branch checkout after creating the virtual environment in the Windows setup guide.

```powershell
$root = (Get-Location).Path
$python = (Resolve-Path '.\.venv\Scripts\python.exe').Path
$bridge = (Resolve-Path '.\phonedeck.py').Path
$startup = [Environment]::GetFolderPath('Startup')
$shell = New-Object -ComObject WScript.Shell
$shortcut = $shell.CreateShortcut((Join-Path $startup 'PhoneDeck.lnk'))
$shortcut.TargetPath = $python
$shortcut.Arguments = '"' + $bridge + '"'
$shortcut.WorkingDirectory = $root
$shortcut.Save()
```

To remove it from future sign-ins, run:

```powershell
$startup = [Environment]::GetFolderPath('Startup')
Remove-Item -LiteralPath (Join-Path $startup 'PhoneDeck.lnk')
```

Removing the entry takes effect at the next sign-in. Sign out to stop a bridge that is already running from autostart.

## Screenshots

### App Dock and backgrounds

![PhoneDeck's App Dock connected to a Linux PC](docs/media/dock.webp)

| Expanded App Dock | Background picker |
| :---: | :---: |
| ![Expanded App Dock with the navigation bar tucked away](docs/media/dock-expanded.webp) | ![Background picker with two illustrated scenes and an Add art button](docs/media/background-picker.webp) |

### Music and live kinetic lyrics

Use the **Music** tab to see what’s playing on your Linux PC, skip tracks, pause playback, and adjust volume. Tap **Lyrics** to open a fullscreen view that animates in sync with desktop playback when timed lyrics are available.

![Music panel with the current Spotify track, playback controls, volume slider, and Lyrics button](docs/media/music-playback.webp)

![Fullscreen kinetic lyrics with the active word enlarged in orange](docs/media/lyrics-word.webp)

| Color lyrics | Monochrome lyrics |
| :---: | :---: |
| ![Fullscreen lyrics with a highlighted line against a green and gold background](docs/media/lyrics-line.webp) | ![Fullscreen lyrics with the active word highlighted in a white box](docs/media/lyrics-monochrome.webp) |

### Monitor and system metrics

<p align="center">
  <img src="docs/media/monitor-controls.webp" alt="Monitor presets and brightness slider" width="100%">
  <br><em>Monitor presets and brightness</em>
</p>

| System overview | Process usage |
| :---: | :---: |
| ![Live CPU, GPU, memory, and network readings](docs/media/metrics-overview.webp) | ![Grouped processes ranked by CPU usage, with memory usage alongside](docs/media/metrics-processes.webp) |

### Fullscreen clock faces

<p align="center">
  <img src="docs/media/clock-digital.webp" alt="Fullscreen clock with oversized blue digits over an illustrated storefront" width="100%">
  <br><em>Digital clock</em>
</p>

| Seconds ring | Flip clock |
| :---: | :---: |
| ![Digital clock surrounded by seconds markers](docs/media/clock-seconds-ring.webp) | ![Flip clock with separate hour, minute, and second cards](docs/media/clock-flip.webp) |

| Analog clock | World map |
| :---: | :---: |
| ![Analog clock with hour and minute hands and a day and date display](docs/media/clock-analog.webp) | ![Digital time beside a dotted world map](docs/media/clock-world-map.webp) |

### Media library and fullscreen playback

| Media panel | Media library |
| :---: | :---: |
| ![Media panel displaying artwork with library and fullscreen buttons](docs/media/media-panel.webp) | ![Media library with six thumbnails and an Add media button](docs/media/media-library.webp) |

<p align="center">
  <img src="docs/media/media-fullscreen-manga.webp" alt="Blue manga collage displayed edge to edge" width="100%">
  <br><em>Fullscreen playback</em>
</p>

| Monochrome illustration | Cherry blossom illustration |
| :---: | :---: |
| ![Black-and-white illustration of hands holding swords](docs/media/media-fullscreen-monochrome.webp) | ![Illustrated character standing beneath cherry blossoms](docs/media/media-fullscreen-blossoms.webp) |

## License

A project-wide license has yet to be added. Third-party font notices are in [`mobile/assets/fonts`](mobile/assets/fonts).
