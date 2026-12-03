import React, { memo, useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import Slider from '@react-native-community/slider';
import { useAudioPlayer } from 'expo-audio';
import { DotMeter } from './Indicators';
import { Button, elapsed, fonts, Icon, Message, themes, useDeckLayout, useTheme } from './ui';

const palette = {
  Silver: '#bbbbbb', Mint: '#b7f2ca', Lavender: '#c8ceff', Coral: '#ffa6aa',
  Apricot: '#ffca80', Sky: '#c6e2ff', Gold: '#ffe169', Lilac: '#e8cffa',
  Seafoam: '#bffbe9', Teal: '#7acacd', Rose: '#eaa0bb', Sand: '#c4b891',
};
const defaults = { theme: 'Silver', military: false, seconds: true, light: 1, volume: 0.35 };
const storageKey = 'clockPreferences';
const pad = value => String(value).padStart(2, '0');
const dateFormat = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'short', day: 'numeric' });

function useClock(foreground, clockVisible) {
  const [prefs, setPrefs] = useState(defaults);
  const [loaded, setLoaded] = useState(false);
  const [alarm, setAlarm] = useState(0);
  const [timer, setTimer] = useState(0);
  const [watch, setWatch] = useState({ start: null, elapsed: 0 });
  const [notice, setNotice] = useState('');
  const [now, setNow] = useState(Date.now);
  const player = useAudioPlayer(require('../assets/chime.wav'));
  const ticking = foreground && (clockVisible || Boolean(alarm || timer));

  useEffect(() => {
    let mounted = true;
    AsyncStorage.getItem(storageKey).then(value => {
      if (mounted && value) setPrefs({ ...defaults, ...JSON.parse(value) });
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

  useEffect(() => {
    if (!foreground) return;
    const alarmDue = alarm && now >= alarm;
    const timerDue = timer && now >= timer;
    if (!alarmDue && !timerDue) return;

    if (alarmDue) setAlarm(0);
    if (timerDue) setTimer(0);
    setNotice([alarmDue && 'Alarm', timerDue && 'Timer finished'].filter(Boolean).join(' · '));
    if (prefs.volume > 0) {
      player.volume = prefs.volume;
      player.seekTo(0).then(() => player.play()).catch(() => {});
    }
  }, [alarm, foreground, now, player, prefs.volume, timer]);

  function preference(key, value) {
    setPrefs(previous => ({ ...previous, [key]: value }));
  }

  function toggleWatch() {
    const at = Date.now();
    setNow(at);
    setWatch(previous => previous.start === null ?
      { ...previous, start: at } : { start: null, elapsed: previous.elapsed + at - previous.start });
  }

  return { prefs, preference, alarm, setAlarm, timer, setTimer, watch, toggleWatch,
    resetWatch: () => setWatch({ start: null, elapsed: 0 }), notice, clearNotice: () => setNotice(''), now };
}

function PreferenceSwitch({ label, value, onChange }) {
  const { colors, styles } = useTheme();
  return (
    <View style={styles.split}>
      <Text style={[styles.label, { flex: 1 }]}>{label}</Text>
      <Switch accessibilityLabel={label} value={value} onValueChange={onChange}
        trackColor={{ false: colors.outline, true: colors.text }} thumbColor={value ? colors.ink : colors.panel} />
    </View>
  );
}

function PreferenceSlider({ label, value, minimumValue = 0, onChange }) {
  const { mode, colors, styles } = useTheme();
  const local = clockStyles[mode];
  return (
    <View>
      <Text style={styles.label}>{label} · {Math.round(value * 100)}%</Text>
      <Slider accessibilityLabel={label} value={value} minimumValue={minimumValue} maximumValue={1}
        onSlidingComplete={onChange} minimumTrackTintColor={colors.text}
        maximumTrackTintColor={colors.line} thumbTintColor={colors.text} style={local.slider} />
    </View>
  );
}

export default memo(function Clock({ foreground, visible, openMusic, hideControls, setHideControls, reduceMotion }) {
  const { mode, styles, colors } = useTheme();
  const local = clockStyles[mode];
  const clock = useClock(foreground, visible);
  const [settings, setSettings] = useState(false);
  const [minutes, setMinutes] = useState('5');
  const [timerError, setTimerError] = useState('');
  const { contentWidth, height } = useDeckLayout();
  const { prefs, preference, alarm, setAlarm, timer, setTimer, watch, now, notice } = clock;
  const date = new Date(now);
  const hour = date.getHours();
  const period = prefs.military ? '' : hour < 12 ? 'AM' : 'PM';
  const digits = [pad(prefs.military ? hour : hour % 12 || 12), pad(date.getMinutes())];
  if (prefs.seconds) digits.push(pad(date.getSeconds()));
  const availableWidth = Math.min(828, contentWidth);
  const digitUnits = digits.length * 1.37 + (digits.length - 1) * 0.38;
  const displayPadding = hideControls ? 40 : 72;
  const size = Math.max(24, Math.min(160, height * .30, (availableWidth - displayPadding) / digitUnits));
  const ink = clockInk(palette[prefs.theme] || palette.Silver, prefs.theme, mode, colors, prefs.light);

  function toggleAlarm() {
    if (alarm) {
      setAlarm(0);
      return;
    }
    DateTimePickerAndroid.open({
      value: new Date(), mode: 'time', is24Hour: prefs.military,
      onValueChange: (_, chosen) => {
        const next = new Date();
        next.setHours(chosen.getHours(), chosen.getMinutes(), 0, 0);
        if (next.getTime() <= Date.now()) next.setDate(next.getDate() + 1);
        clock.clearNotice();
        setAlarm(next.getTime());
      },
    });
  }

  function toggleTimer() {
    setTimerError('');
    if (timer) {
      setTimer(0);
      return;
    }
    const amount = Number(minutes.replace(',', '.'));
    if (!Number.isFinite(amount) || amount < .1 || amount > 1440) {
      setTimerError('Enter between 0.1 and 1440 minutes.');
      return;
    }
    clock.clearNotice();
    setTimer(Date.now() + amount * 60000);
  }

  const timeLabel = [digits.join(':'), period].filter(Boolean).join(' ');
  return (
    <ScrollView style={local.fill} contentContainerStyle={[styles.content, local.clock]}>
      <Pressable accessibilityRole={hideControls ? 'button' : undefined}
        accessibilityLabel={hideControls ? timeLabel + '. Show clock controls' : dateFormat.format(date) + ', ' + timeLabel}
        onPress={hideControls ? () => setHideControls(false) : undefined}
        style={({ pressed }) => [local.clockFace, !hideControls && local.clockPanel, pressed && local.clockFacePressed]}>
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
              {index > 0 && <Text allowFontScaling={false}
                style={[local.colon, { color: ink, fontSize: size * 0.56, width: size * 0.38 }]}>:</Text>}
              <View style={[local.face, { width: size * 1.37 }]}>
                <Text allowFontScaling={false} style={[local.digit, { color: ink, fontSize: size }]}>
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
      <Message>{notice}</Message>
      {!hideControls && (
        <View style={[styles.row, local.controls]}>
          <Button label="Clock controls" icon="sliders" onPress={() => setSettings(true)} />
          <Button label="Music" icon="music" onPress={openMusic} />
          <Button label="Hide controls" icon="maximize" onPress={() => setHideControls(true)} />
        </View>
      )}
      <Modal visible={settings} statusBarTranslucent navigationBarTranslucent
        animationType={reduceMotion ? 'none' : 'fade'} onRequestClose={() => setSettings(false)}>
        <SafeAreaView style={styles.app}>
          <View style={styles.frame}>
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
              <View style={styles.split}>
                <Text accessibilityRole="header" style={[styles.heading, { flex: 1 }]}>Clock controls</Text>
                <Button label="Close clock controls" icon="x" iconOnly onPress={() => setSettings(false)} />
              </View>
              <View style={styles.card}>
                <Text accessibilityRole="header" style={styles.subheading}>Display</Text>
                <PreferenceSwitch label="24-hour time" value={prefs.military} onChange={v => preference('military', v)} />
                <PreferenceSwitch label="Show seconds" value={prefs.seconds} onChange={v => preference('seconds', v)} />
                <PreferenceSlider label="Clock brightness" value={prefs.light} minimumValue={0.25}
                  onChange={v => preference('light', v)} />
                <PreferenceSlider label="Alert volume" value={prefs.volume} onChange={v => preference('volume', v)} />
              </View>
              <View style={styles.card}>
                <Text accessibilityRole="header" style={styles.subheading}>Clock color</Text>
                <View style={styles.row}>
                  {Object.entries(palette).map(([name, color]) => (
                    <Pressable key={name} accessibilityRole="button" accessibilityLabel={name}
                      accessibilityState={{ selected: prefs.theme === name }} onPress={() => preference('theme', name)}
                      style={({ pressed }) => [local.swatch,
                        { backgroundColor: color, borderColor: prefs.theme === name ? colors.text : colors.panel },
                        pressed && { opacity: 0.75 }]}>
                      {prefs.theme === name && <Icon name="check" size={20} color={'#171714'} />}
                    </Pressable>
                  ))}
                </View>
              </View>
              <View style={styles.card}>
                <Text accessibilityRole="header" style={styles.subheading}>Alarm</Text>
                <View style={styles.row}>
                  <Button label={alarm ? 'Cancel alarm' : 'Set alarm'} icon="bell" onPress={toggleAlarm} />
                  {alarm ? <Text style={styles.muted}>{new Date(alarm).toLocaleTimeString([], {
                    hour: '2-digit', minute: '2-digit', hour12: !prefs.military,
                  })}</Text> : null}
                </View>
              </View>
              <View style={styles.card}>
                <Text accessibilityRole="header" style={styles.subheading}>Timer (minutes)</Text>
                <View style={styles.row}>
                  <TextInput style={styles.input} accessibilityLabel="Timer minutes" value={minutes}
                    onChangeText={setMinutes} keyboardType="decimal-pad" editable={!timer} />
                  <Button label={timer ? 'Cancel timer' : 'Start timer'} icon="clock" onPress={toggleTimer} />
                  {timer ? <Text style={styles.muted}>{elapsed(Math.ceil((timer - now) / 1000))}</Text> : null}
                </View>
                <Message error>{timerError}</Message>
              </View>
              <View style={styles.card}>
                <Text accessibilityRole="header" style={styles.subheading}>Stopwatch</Text>
                <Text style={local.stopwatch}>{elapsed((watch.elapsed + (watch.start === null ? 0 : now - watch.start)) / 1000)}</Text>
                <View style={styles.row}>
                  <Button label={watch.start === null ? 'Start' : 'Pause'} onPress={clock.toggleWatch} />
                  <Button label="Reset" onPress={clock.resetWatch} />
                </View>
              </View>
              <Message>{notice}</Message>
            </ScrollView>
          </View>
        </SafeAreaView>
      </Modal>
    </ScrollView>
  );
});

function makeClockStyles({ styles }) {
  return StyleSheet.create({
    fill: { flex: 1 },
    clock: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', gap: 28 },
    clockFace: { alignSelf: 'stretch', alignItems: 'center', gap: 10, minHeight: 48 },
    clockPanel: { ...styles.card, paddingVertical: 12, paddingHorizontal: 16, gap: 10 },
    clockFacePressed: { opacity: 0.72 },
    clockHeader: { gap: 4, width: '100%', maxWidth: 788 },
    clockDateGroup: { flexShrink: 1, gap: 4 },
    pixelCaption: { fontFamily: fonts.pixel, fontSize: 12, letterSpacing: 0.2 },
    digits: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center' },
    face: { alignItems: 'center', justifyContent: 'center' },
    digit: { ...styles.readout, fontFamily: fonts.display, includeFontPadding: false, letterSpacing: 0 },
    colon: { ...styles.readout, fontFamily: fonts.display, textAlign: 'center', includeFontPadding: false },
    period: { ...styles.caption, width: '100%', maxWidth: 788, textAlign: 'right' },
    secondsTrack: { width: '78%', maxWidth: 710 },
    controls: { justifyContent: 'center' },
    slider: { height: 48 },
    swatch: { width: 48, height: 48, borderRadius: 24, borderWidth: 3, alignItems: 'center', justifyContent: 'center' },
    stopwatch: { ...styles.readout, fontFamily: fonts.display, fontSize: 28 },
  });
}

const clockStyles = { dark: makeClockStyles(themes.dark), light: makeClockStyles(themes.light) };

function clockInk(swatch, name, mode, colors, brightness) {
  // Darken optional clock colors on the warm paper background so the dots stay readable.
  const tint = name === 'Silver' ? colors.text : mode === 'dark' ? swatch : blend(swatch, colors.text, 0.62);
  return blend(colors.background, tint, mode === 'dark' ? brightness : 0.7 + brightness * 0.3);
}

function blend(from, to, amount) {
  return '#' + [1, 3, 5].map(index => {
    const start = parseInt(from.slice(index, index + 2), 16);
    const end = parseInt(to.slice(index, index + 2), 16);
    return Math.round(start + (end - start) * amount).toString(16).padStart(2, '0');
  }).join('');
}
