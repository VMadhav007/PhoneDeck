# PhoneDeck

Run `python3 phonedeck.py` in your Linux desktop session and open the printed address. For a USB-connected Android phone with USB debugging enabled and ADB installed on the PC, run `python3 phonedeck.py --usb`.

Start a song or video in an app that publishes desktop media controls (MPRIS). PhoneDeck uses the system's `busctl` command to find the playing session and display its track. Playback stays on the PC. When playback pauses, the widget prefers a paused session over a stopped one. Controls depend on the app, including track navigation, seeking and player volume. Apps that only output audio without publishing a media session do not appear.
