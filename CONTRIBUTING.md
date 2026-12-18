# Contributing to PhoneDeck

PhoneDeck welcomes bug reports, Linux compatibility findings, documentation fixes, and pull requests. You can start by trying a panel on your own hardware and sharing what you find.

## Get a local preview

Follow the [installation steps](README.md#installation) to run the Kotlin client with the desktop bridge. See the [setup guide](docs/guide.md) for pairing and desktop requirements.

| Area | Where to start |
| --- | --- |
| Android screens, themes, and accessibility | [`mobile-native/app/src/main/java/deck/`](mobile-native/app/src/main/java/deck) |
| Desktop bridge and panel routes | [`phonedeck.py`](phonedeck.py) |
| Android USB forwarding | [`usb.py`](usb.py) |
| Desktop bridge tests | [`tests/`](tests) |

## Report a bug or suggest an idea

Search the [existing issues](https://github.com/VMadhav007/PhoneDeck/issues), then [open an issue](https://github.com/VMadhav007/PhoneDeck/issues/new) with one change or problem. For a bug, include the affected panel, steps to reproduce, and what you expected to see. Add your Android version, Linux distribution and desktop environment, and whether you used USB or Wi-Fi. Include the device or monitor model if it matters. Remove pairing keys, passwords, and personal details from logs and screenshots before posting.

## Open a pull request

Keep the PR focused and describe what changed and how you tested it. Include before-and-after screenshots for visual changes. For larger proposals, open an issue first so people can discuss how the change should work.

Run the desktop tests from the repository root when touching bridge behavior.

```sh
python3 -m unittest discover -s tests
```

For Android changes, exercise the affected flow on a phone and list the device, Android version, and connection mode in your PR.
