# PhoneDeck Native

PhoneDeck uses Kotlin and Jetpack Compose on Android 10 or later. The package name is `com.vmadhav007.phonedeck.nativeapp`. When switching from the original app, pair again and reimport media. Android keeps the two apps’ data separate.

See the [setup guide](../docs/guide.md) for USB, Wi-Fi and desktop controls. Allow notifications for timers and alarms. On Android 12 and later, enable Alarms & reminders for precise delivery. Reopen the app and reschedule alarms after a reboot.

## Controls

Swipe horizontally between screens. Drag the bottom dock down to hide it and swipe up from the lower edge or tap the grip to restore it. Use **…** for theme, pairing and wallpaper. Long-press supported Dock tiles for devices and settings. Some actions affect the PC immediately.

Swipe vertically in Music for the vinyl turntable, turn the record to seek, and use Android Back to leave lyrics. Swipe vertically on the clock to change faces. Its toolbar selects time, stopwatch, alarm, Pomodoro, settings and fullscreen. In Media, import images or video using the folder. Swipe vertically to browse, expand to play and tap to exit. Media video includes audio. Wallpaper video is muted. Deleting a library item removes its private copy. Metrics has a right-hand rail for graphs, process groups and the touchpad. Tap with two fingers or in the bottom-right region for right click. Move two fingers to scroll.

### Clock faces

Swipe vertically or open Clock settings to select World map, Analog, Flip, Seconds Ring or Kubeon. Kubeon displays hours and minutes. Removed face selections open World map.

### Lyrics

Tap Lyrics in Music. Swipe up to cycle through Constellation, Space, Pop, Orbit, Aura, Cover and Poster. Swipe down to go back one style. Android Back returns to Music. The last style is saved. Cover shows album art. Other modes use synchronized lyrics from the desktop bridge and estimate individual beats for line-only timing. Animation stops while paused or offscreen. The Android renderer uses a smaller glow texture and capped frame rates for older phones.

Typography Kubeon by Aexcos. World map uses AKONY by Vladimir Klenov. Seconds Ring uses Super Blocky. The bundled font notices are in the app assets.

## Build and sign

Use JDK 17 or 21, Android SDK platform 35 and Build Tools 35.0.0. Set ANDROID_HOME or create an ignored local.properties with sdk.dir pointing to the installed SDK. The Gradle 8.11.1 wrapper resolves Kotlin, AndroidX and OkHttp from standard Maven repositories. No JavaScript toolchain is used.

```sh
./gradlew testDebugUnitTest assembleDebug
./gradlew assembleRelease
```

The debug application has a separate .qa suffix and a device-test runner. Release uses R8 and resource shrinking. Its output is under app/build/outputs/apk/release. The supplied APK uses a dedicated local release key. Keep release.jks and signing.properties together, private and backed up outside source control. The matching key is required for future in-place updates. A checkout without those files builds an unsigned release. To create a fresh identity in a new checkout, run the following once with a new password.

```sh
umask 077
keytool -genkeypair -keystore release.jks -alias phonedeck -keyalg RSA -keysize 3072 -validity 10000
```

Create signing.properties containing the following values, using the same password for the store and key.

```properties
storeFile=release.jks
alias=phonedeck
password=REPLACE_WITH_LOCAL_PASSWORD
```
