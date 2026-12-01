import React, { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import Slider from '@react-native-community/slider';
import { useAudioPlayer } from 'expo-audio';
import { Button, colors, elapsed, Message, styles } from './ui';

const palette = {
  Silver: '#bbbbbb', Mint: '#b7f2ca', Lavender: '#c8ceff', Coral: '#ffa6aa',
  Apricot: '#ffca80', Sky: '#c6e2ff', Gold: '#ffe169', Lilac: '#e8cffa',
  Seafoam: '#bffbe9', Teal: '#7acacd', Rose: '#eaa0bb', Sand: '#c4b891',
};
const defaults = { theme: 'Silver', military: false, seconds: true, light: 1, volume: 0.35 };
const storageKey = 'clockPreferences';
const pad = value => String(value).padStart(2, '0');

export function useClock(foreground, clockVisible) {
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
  return (
    <View style={styles.split}>
      <Text style={styles.label}>{label}</Text>
      <Switch accessibilityLabel={label} value={value} onValueChange={onChange}
        trackColor={{ true: '#478978' }} thumbColor={value ? colors.accent : '#c3ccd3'} />
    </View>
  );
}

function PreferenceSlider({ label, value, minimumValue = 0, onChange }) {
  return (
    <View>
      <Text style={styles.label}>{label} · {Math.round(value * 100)}%</Text>
      <Slider accessibilityLabel={label} value={value} minimumValue={minimumValue} maximumValue={1}
        onSlidingComplete={onChange} minimumTrackTintColor={colors.accent}
        maximumTrackTintColor={colors.line} thumbTintColor={colors.accent} style={{ height: 40 }} />
    </View>
  );
}

export default function Clock({ clock, full, setFull, openMusic }) {
  const [settings, setSettings] = useState(false);
  const [hideControls, setHideControls] = useState(false);
  const [minutes, setMinutes] = useState('5');
  const [timerError, setTimerError] = useState('');
  const { width, height } = useWindowDimensions();
  const { prefs, preference, alarm, setAlarm, timer, setTimer, watch, now, notice } = clock;
  const date = new Date(now);
  const hour = date.getHours();
  const period = prefs.military ? '' : hour < 12 ? 'AM' : 'PM';
  const digits = [prefs.military ? pad(hour) : String(hour % 12 || 12), pad(date.getMinutes())];
  if (prefs.seconds) digits.push(pad(date.getSeconds()));
  const size = Math.min(144, height * .28, (width - 42) / (digits.length * 1.36));
  const ink = palette[prefs.theme] || palette.Silver;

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
    <View style={local.clock}>
      <Pressable accessibilityRole={hideControls ? 'button' : undefined}
        accessibilityLabel={hideControls ? timeLabel + '. Show clock controls' : timeLabel}
        onPress={hideControls ? () => setHideControls(false) : undefined} style={{ gap: 5 }}>
        <View style={local.digits} importantForAccessibility="no-hide-descendants">
          {digits.map((part, index) => (
            <View style={[local.face, { width: size * 1.3 }]} key={index}>
              <Text allowFontScaling={false} style={[local.digit, { color: ink, fontSize: size, opacity: prefs.light }]}>
                {part}
              </Text>
              <View style={local.divider} />
            </View>
          ))}
        </View>
        {period ? <Text style={[local.period, { color: ink, opacity: prefs.light }]}>{period}</Text> : null}
      </Pressable>
      <Message>{notice}</Message>
      {!hideControls && (
        <View style={[styles.row, local.controls]}>
          <Button label="Clock controls" onPress={() => setSettings(true)} />
          <Button label={full ? 'Exit fullscreen' : 'Fullscreen'} onPress={() => setFull(!full)} />
          <Button label="Music" onPress={openMusic} />
          <Button label="Hide controls" onPress={() => setHideControls(true)} />
        </View>
      )}
      <Modal visible={settings} animationType="slide" onRequestClose={() => setSettings(false)}>
        <SafeAreaView style={styles.app}>
          <View style={styles.frame}>
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
              <View style={styles.split}>
                <Text style={[styles.heading, { flex: 1 }]}>Clock controls</Text>
                <Button label="Close" onPress={() => setSettings(false)} />
              </View>
              <View style={styles.card}>
                <PreferenceSwitch label="24-hour time" value={prefs.military} onChange={v => preference('military', v)} />
                <PreferenceSwitch label="Show seconds" value={prefs.seconds} onChange={v => preference('seconds', v)} />
                <PreferenceSlider label="Clock brightness" value={prefs.light} minimumValue={0.25}
                  onChange={v => preference('light', v)} />
                <PreferenceSlider label="Alert volume" value={prefs.volume} onChange={v => preference('volume', v)} />
              </View>
              <View style={styles.card}>
                <Text style={styles.label}>Themes</Text>
                <View style={styles.row}>
                  {Object.entries(palette).map(([name, color]) => (
                    <Pressable key={name} accessibilityRole="button" accessibilityLabel={name}
                      accessibilityState={{ selected: prefs.theme === name }} onPress={() => preference('theme', name)}
                      style={[local.swatch, { backgroundColor: color, borderColor: prefs.theme === name ? '#fff' : colors.panel }]}>
                      {prefs.theme === name && <Text style={{ color: colors.ink, fontWeight: '700' }}>✓</Text>}
                    </Pressable>
                  ))}
                </View>
              </View>
              <View style={styles.card}>
                <Text style={styles.label}>Alarm</Text>
                <View style={styles.row}>
                  <Button label={alarm ? 'Cancel alarm' : 'Set alarm'} onPress={toggleAlarm} />
                  {alarm ? <Text style={styles.muted}>{new Date(alarm).toLocaleTimeString([], {
                    hour: '2-digit', minute: '2-digit', hour12: !prefs.military,
                  })}</Text> : null}
                </View>
              </View>
              <View style={styles.card}>
                <Text style={styles.label}>Timer (minutes)</Text>
                <View style={styles.row}>
                  <TextInput style={styles.input} accessibilityLabel="Timer minutes" value={minutes}
                    onChangeText={setMinutes} keyboardType="decimal-pad" editable={!timer} />
                  <Button label={timer ? 'Cancel timer' : 'Start timer'} onPress={toggleTimer} />
                  {timer ? <Text style={styles.muted}>{elapsed(Math.ceil((timer - now) / 1000))}</Text> : null}
                </View>
                <Message error>{timerError}</Message>
              </View>
              <View style={styles.card}>
                <Text style={styles.label}>Stopwatch</Text>
                <Text style={styles.heading}>{elapsed((watch.elapsed + (watch.start === null ? 0 : now - watch.start)) / 1000)}</Text>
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
    </View>
  );
}

const local = StyleSheet.create({
  clock: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 8, gap: 10 },
  digits: { flexDirection: 'row', justifyContent: 'center', gap: 6 },
  face: { backgroundColor: '#202831', borderRadius: 12, alignItems: 'center', justifyContent: 'center',
    overflow: 'hidden', paddingVertical: 4 },
  digit: { fontVariant: ['tabular-nums'], fontWeight: '800', includeFontPadding: false },
  divider: { height: 1, left: 0, right: 0, position: 'absolute', top: '50%', backgroundColor: '#10141988' },
  period: { fontSize: 16, fontWeight: '700', textAlign: 'right' },
  controls: { justifyContent: 'center' },
  swatch: { width: 43, height: 43, borderRadius: 22, borderWidth: 3, alignItems: 'center', justifyContent: 'center' },
});
