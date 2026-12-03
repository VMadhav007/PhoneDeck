import React, { memo, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Slider from '@react-native-community/slider';
import ClockTools, { ClockSwitch } from './ClockTools';
import { DotMeter } from './Indicators';
import { PixelPressable, PixelView } from './PixelBorder';
import { fonts, Icon, themes, useDeckLayout, useTheme } from './ui';

const palette = {
  Silver: '#bbbbbb', Mint: '#b7f2ca', Lavender: '#c8ceff', Coral: '#ffa6aa',
  Apricot: '#ffca80', Sky: '#c6e2ff', Gold: '#ffe169', Lilac: '#e8cffa',
  Seafoam: '#bffbe9', Teal: '#7acacd', Rose: '#eaa0bb', Sand: '#c4b891',
};
const defaults = { theme: 'Silver', military: false, seconds: true, light: 1 };
const storageKey = 'clockPreferences';
// Two Geist Pixel Square fours advance 1.368 em before Android rounds to pixels.
const digitPairWidth = 1.44;
const colonWidth = 0.38;
const pad = value => String(value).padStart(2, '0');
const dateFormat = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'short', day: 'numeric' });

function useClock(foreground, clockVisible) {
  const [prefs, setPrefs] = useState(defaults);
  const [loaded, setLoaded] = useState(false);
  const [now, setNow] = useState(Date.now);
  const ticking = foreground && clockVisible;

  useEffect(() => {
    let mounted = true;
    AsyncStorage.getItem(storageKey).then(value => {
      if (mounted && value) {
        const { theme, military, seconds, light } = { ...defaults, ...JSON.parse(value) };
        setPrefs({ theme, military, seconds, light });
      }
    }).catch(() => {}).finally(() => {
      if (mounted) setLoaded(true);
    });
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    if (loaded) AsyncStorage.setItem(storageKey, JSON.stringify(prefs)).catch(() => {});
  }, [loaded, prefs]);

  useEffect(() => {
    if (ticking) setNow(Date.now());
  }, [ticking]);

  useEffect(() => {
    if (!ticking) return;
    const timeout = setTimeout(() => setNow(Date.now()), 1000 - Date.now() % 1000);
    return () => clearTimeout(timeout);
  }, [now, ticking]);

  function preference(key, value) {
    setPrefs(previous => ({ ...previous, [key]: value }));
  }

  return { prefs, preference, now };
}

function PreferenceSlider({ label, value, minimumValue = 0, onChange, setSwipeEnabled }) {
  const { mode, colors, styles } = useTheme();
  const local = clockStyles[mode];
  return (
    <View onTouchStart={() => setSwipeEnabled(false)} onTouchEnd={() => setSwipeEnabled(true)}
      onTouchCancel={() => setSwipeEnabled(true)}>
      <Text style={styles.label}>{label} · {Math.round(value * 100)}%</Text>
      <Slider accessibilityLabel={label} value={value} minimumValue={minimumValue} maximumValue={1}
        onSlidingComplete={onChange} minimumTrackTintColor={colors.text}
        maximumTrackTintColor={colors.line} thumbTintColor={colors.text} style={local.slider} />
    </View>
  );
}

export default memo(function Clock({ foreground, visible, hideControls, setHideControls, setSwipeEnabled }) {
  const { mode, styles, colors } = useTheme();
  const local = clockStyles[mode];
  const { prefs, preference, now } = useClock(foreground, visible);
  const { contentWidth, height } = useDeckLayout();
  const date = new Date(now);
  const hour = date.getHours();
  const period = prefs.military ? '' : hour < 12 ? 'AM' : 'PM';
  const digits = [pad(prefs.military ? hour : hour % 12 || 12), pad(date.getMinutes())];
  if (prefs.seconds) digits.push(pad(date.getSeconds()));
  const availableWidth = Math.min(828, contentWidth);
  const digitUnits = digits.length * digitPairWidth + (digits.length - 1) * colonWidth;
  const displayPadding = hideControls ? 40 : 72;
  const size = Math.max(24, Math.min(160, height * .30, (availableWidth - displayPadding) / digitUnits));
  const lineHeight = Math.ceil(size * 1.15);
  const clockColors = { Orange: colors.signal, ...palette };
  const ink = clockInk(clockColors[prefs.theme] || palette.Silver, prefs.theme, mode, colors, prefs.light);

  const timeLabel = [digits.join(':'), period].filter(Boolean).join(' ');
  const time = (
    <Pressable accessibilityRole={hideControls ? 'button' : undefined}
      accessibilityLabel={hideControls ? timeLabel + '. Show clock controls' : dateFormat.format(date) + ', ' + timeLabel}
      onPress={hideControls ? () => setHideControls(false) : undefined}
      style={({ pressed }) => [local.clockFace, !hideControls && local.clockFaceInset, pressed && local.clockFacePressed]}>
      {!hideControls && <View style={[styles.split, local.clockHeader]}>
        <View style={local.clockDateGroup}>
          <Text style={[styles.caption, local.pixelCaption]}>Local time</Text>
          <Text style={styles.label}>{dateFormat.format(date)}</Text>
        </View>
        {period ? <Text style={[styles.caption, { color: ink }]}>{period}</Text> : null}
      </View>}
      <View style={local.digits} importantForAccessibility="no-hide-descendants">
        {digits.map((part, index) => (
          <React.Fragment key={index}>
            {index > 0 && <Text allowFontScaling={false} numberOfLines={1}
              style={[local.colon, { color: ink, fontSize: size * 0.56, width: size * colonWidth }]}>:</Text>}
            <View style={[local.face, { width: size * digitPairWidth, height: lineHeight }]}>
              <Text allowFontScaling={false} numberOfLines={1}
                style={[local.digit, { color: ink, fontSize: size, lineHeight }]}>
                {part}
              </Text>
            </View>
          </React.Fragment>
        ))}
      </View>
      {!hideControls && prefs.seconds && <DotMeter value={date.getSeconds() * 100 / 60}
        style={local.secondsTrack} color={colors.muted} />}
      {hideControls && period ? <Text style={[local.period, { color: ink }]}>{period}</Text> : null}
    </Pressable>
  );
  const timeSettings = (
    <View style={local.settings}>
      <PixelView style={styles.card}>
        <Text accessibilityRole="header" style={styles.subheading}>Display</Text>
        <ClockSwitch label="24-hour time" value={prefs.military} onChange={v => preference('military', v)} />
        <ClockSwitch label="Show seconds" value={prefs.seconds} onChange={v => preference('seconds', v)} />
        <PreferenceSlider label="Clock brightness" value={prefs.light} minimumValue={0.25}
          onChange={v => preference('light', v)} setSwipeEnabled={setSwipeEnabled} />
      </PixelView>
      <PixelView style={styles.card}>
        <Text accessibilityRole="header" style={styles.subheading}>Clock color</Text>
        <View style={styles.row}>
          {Object.entries(clockColors).map(([name, color]) => (
            <PixelPressable key={name} accessibilityRole="button" accessibilityLabel={name}
              accessibilityState={{ selected: prefs.theme === name }} onPress={() => preference('theme', name)}
              style={({ pressed }) => [local.swatch,
                { backgroundColor: color, borderColor: prefs.theme === name ? colors.signal : colors.panel },
                pressed && { opacity: 0.75 }]}>
              {prefs.theme === name && <Icon name="check" size={20}
                color={name === 'Orange' ? colors.ink : '#171714'} />}
            </PixelPressable>
          ))}
        </View>
      </PixelView>
    </View>
  );

  return <ClockTools foreground={foreground} visible={visible} hidden={hideControls}
    military={prefs.military} onFullscreenChange={setHideControls} time={time} timeSettings={timeSettings} />;
});

function makeClockStyles({ styles }) {
  return StyleSheet.create({
    settings: { gap: 12 },
    clockFace: { alignSelf: 'stretch', alignItems: 'center', gap: 10, minHeight: 48 },
    clockFaceInset: { paddingVertical: 12, paddingHorizontal: 16 },
    clockFacePressed: { opacity: 0.72 },
    clockHeader: { gap: 4, width: '100%', maxWidth: 788 },
    clockDateGroup: { flexShrink: 1, gap: 4 },
    pixelCaption: { fontFamily: fonts.pixel, fontSize: 12, letterSpacing: 0.2 },
    digits: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center' },
    face: { alignItems: 'center', justifyContent: 'center' },
    digit: { ...styles.readout, fontFamily: fonts.display, includeFontPadding: false, letterSpacing: 0, textAlign: 'center' },
    colon: { ...styles.readout, fontFamily: fonts.display, textAlign: 'center', includeFontPadding: false },
    period: { ...styles.caption, width: '100%', maxWidth: 788, textAlign: 'right' },
    secondsTrack: { width: '78%', maxWidth: 710 },
    slider: { height: 48 },
    swatch: { width: 48, height: 48, borderWidth: 3, alignItems: 'center', justifyContent: 'center' },
  });
}

const clockStyles = { dark: makeClockStyles(themes.dark), light: makeClockStyles(themes.light) };

function clockInk(swatch, name, mode, colors, brightness) {
  // Darken optional clock colors on the warm paper background so the dots stay readable.
  const tint = name === 'Silver' ? colors.text :
    mode === 'dark' || name === 'Orange' ? swatch : blend(swatch, colors.text, 0.62);
  return blend(colors.background, tint, mode === 'dark' ? brightness : 0.7 + brightness * 0.3);
}

function blend(from, to, amount) {
  return '#' + [1, 3, 5].map(index => {
    const start = parseInt(from.slice(index, index + 2), 16);
    const end = parseInt(to.slice(index, index + 2), 16);
    return Math.round(start + (end - start) * amount).toString(16).padStart(2, '0');
  }).join('');
}
