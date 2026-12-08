<div align="center">
  <img src="mobile/assets/phonedeck-icon.png" alt="" width="88">

  <h1>PhoneDeck</h1>

  <p><strong>Turn a spare Android phone into a control deck for Linux.</strong></p>

  <p>Launch apps, control music, and keep an eye on your PC from a screen that already fits on your desk.</p>

  <p>
    <a href="#quick-start"><strong>Try PhoneDeck</strong></a>
    &nbsp;·&nbsp;
    <a href="docs/guide.md">Setup guide</a>
    &nbsp;·&nbsp;
    <a href="CONTRIBUTING.md">Contribute</a>
    &nbsp;·&nbsp;
    <a href="https://github.com/VMadhav007/PhoneDeck"><strong>★ Star on GitHub</strong></a>
  </p>

  <p><img src="docs/media/phonedeck-hero.webp" alt="PhoneDeck's landscape App Dock on Android, connected to Linux, with shortcuts for Terminal, Spotify, Task Manager, and more" width="100%"></p>
</div>

## What you can do

| On your phone | At your desk |
| --- | --- |
| **App Dock** | Launch desktop apps and switch Wi-Fi, Bluetooth, and audio devices. |
| **Music & lyrics** | Control desktop playback and volume, and follow synced lyrics in fullscreen when available. |
| **Metrics & processes** | Watch live system readings, inspect resource usage, and end eligible processes. |
| **Trackpad & monitor** | Move the pointer from your phone on GNOME and adjust brightness on a compatible Lenovo Legion R24e. |
| **Clock & media** | Leave a fullscreen clock on your desk, start a Pomodoro, or display your own photos, GIFs, and videos. |

PhoneDeck connects to your PC over **USB** or **paired local Wi-Fi**. The Android app is built with Expo and React Native, and a Python bridge runs in your Linux desktop session.

<details>
<summary>See the Clock and Media views</summary>

| Fullscreen clock | Media panel |
| --- | --- |
| ![PhoneDeck's fullscreen clock with large blue digits over a custom background](docs/media/phonedeck-clock.webp) | ![PhoneDeck's Media panel with a landscape image and library and fullscreen controls](docs/media/phonedeck-media.webp) |

</details>

## Quick start

Start with **Expo Go over USB**. On your Linux PC, install Python 3, Node.js 22.13+ from the Node 22 line, and Android Platform Tools (`adb`). On the phone, install [Expo Go for SDK 58](https://expo.dev/go), enable USB debugging, connect a data cable, and accept the debugging prompt.

```sh
git clone https://github.com/VMadhav007/PhoneDeck.git
cd PhoneDeck
npm ci --prefix mobile
python3 phonedeck.py --usb
```

The command starts the desktop bridge and Metro, forwards both over USB, and opens PhoneDeck on your phone. Leave the terminal running while you use the preview.

**Want PhoneDeck in your Android launcher?** Build a [standalone APK](docs/guide.md#install-the-standalone-android-app), then connect it over [USB](docs/guide.md#connect-the-installed-app-to-your-pc) or [Wi-Fi](docs/guide.md#connect-over-wi-fi).

[Desktop compatibility](docs/guide.md#desktop-compatibility) · [Troubleshooting USB development](docs/guide.md#develop-on-android-over-usb) · [Monitor setup](docs/guide.md#monitor-control)

## Contribute

Try PhoneDeck on your Linux setup and share what works. Compatibility reports, accessibility fixes, UI improvements, and documentation PRs are welcome. The [contribution guide](CONTRIBUTING.md) shows where to start and what to include in a report or PR.

If PhoneDeck gives your spare phone a place on your desk, **star the repository** so more Linux and Android users can find it.

## License

A project-wide license has yet to be added. Third-party font notices are in [`mobile/assets/fonts`](mobile/assets/fonts).
