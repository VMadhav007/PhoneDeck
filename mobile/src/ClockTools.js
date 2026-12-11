import React, { useEffect, useRef, useState } from 'react';
import { Alert, BackHandler, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { DotMeter } from './Indicators';
import { Button, fonts, Message, PixelInput, useTheme } from './ui';
import { alarmNotification, allowClockNotices, clearClockNotice, pomodoroNotification,
  scheduleClockNotice } from './clockNotifications';
import { minuteMs, nextAlarmTime, nextPomodoro, phaseDuration, phaseLabels, resetPomodoro,
  stopwatchTime, timeLeft } from './clockTimers';

const storageKey = 'clockTools';
const clockModes = [
  { id: 'time', label: 'Time', icon: 'clock' },
  { id: 'stopwatch', label: 'Stopwatch', icon: 'stopwatch' },
  { id: 'alarm', label: 'Alarm', icon: 'bell' },
  { id: 'pomodoro', label: 'Pomodoro', icon: 'hourglass' },
];
const notificationWarning = 'Device notifications are unavailable. PhoneDeck can show alerts while it’s open.';
const emptyStopwatch = { started: null, elapsed: 0, laps: [] };
const stopwatchDefaults = { hundredths: true, lapTotals: false };
const pomodoroFields = [
  ['focus', 'Focus (min)', 180], ['short', 'Short break (min)', 60],
  ['long', 'Long break (min)', 60], ['interval', 'Sessions per long break', 12],
];

export function ClockSwitch({ label, value, onChange }) {
  const { colors, styles } = useTheme();
  return (
    <View style={styles.split}>
      <Text style={[styles.label, local.switchLabel]}>{label}</Text>
      <Switch accessibilityLabel={label} value={value} onValueChange={onChange}
        trackColor={{ false: colors.outline, true: colors.signal }} thumbColor={value ? colors.ink : colors.panel} />
    </View>
  );
}

function Readout({ value }) {
  const { colors } = useTheme();
  return <Text numberOfLines={1} adjustsFontSizeToFit style={[local.readout, { color: colors.signal }]}>{value}</Text>;
}

function formatStopwatch(value, hundredths) {
  const formatted = stopwatchTime(value);
  return hundredths ? formatted : formatted.slice(0, -3);
}

function StopwatchReadout({ stopwatch, hundredths, active, canUpdate }) {
  const { elapsed, started } = stopwatch;
  const [tick, setTick] = useState(() => performance.now());

  useEffect(() => {
    if (started === null || !active) return;
    const displayUnit = hundredths ? 10 : 1000;
    const displayedAt = timestamp => Math.floor((elapsed + Math.max(0, timestamp - started)) / displayUnit);
    function refresh() {
      if (!canUpdate()) return;
      const timestamp = performance.now();
      const display = displayedAt(timestamp);
      setTick(previous => displayedAt(previous) === display ? previous : timestamp);
    }
    refresh();
    const interval = setInterval(refresh, hundredths ? 50 : 200);
    return () => clearInterval(interval);
  }, [active, canUpdate, elapsed, hundredths, started]);

  const displayed = elapsed + (started === null ? 0 : Math.max(0, tick - started));
  return <Readout value={formatStopwatch(displayed, hundredths)} />;
}

function StopwatchPanel({ stopwatch, setStopwatch, preferences, active, canUpdate, hidden }) {
  const { styles } = useTheme();
  const running = stopwatch.started !== null;
  const readout = <StopwatchReadout stopwatch={stopwatch} hundredths={preferences.hundredths}
    active={active} canUpdate={canUpdate} />;

  function toggle() {
    const now = performance.now();
    setStopwatch(previous => previous.started === null ? { ...previous, started: now } :
      { ...previous, elapsed: previous.elapsed + now - previous.started, started: null });
  }

  function lap() {
    const now = performance.now();
    setStopwatch(previous => previous.started === null ? previous : {
      ...previous, laps: [...previous.laps, previous.elapsed + now - previous.started],
    });
  }

  if (hidden) return readout;

  return (
    <>
      {readout}
      <View style={styles.row}>
        <Button label={running ? 'Pause' : stopwatch.elapsed ? 'Resume' : 'Start'}
          icon={running ? 'pause' : 'play'} accent onPress={toggle} />
        <Button label="Lap" disabled={!running} onPress={lap} />
        <Button label="Reset" disabled={!running && !stopwatch.elapsed} onPress={() => setStopwatch(emptyStopwatch)} />
      </View>
      {stopwatch.laps.map((total, index) => (
        <View key={index} style={styles.split}>
          <Text style={styles.label}>Lap {index + 1}</Text>
          <Text style={styles.readout}>{formatStopwatch(preferences.lapTotals ? total : total - (stopwatch.laps[index - 1] ?? 0),
            preferences.hundredths)}</Text>
        </View>
      )).reverse()}
    </>
  );
}

function AlarmPanel({ alarm, due, busy, onConfigure, onClear, military, hidden }) {
  const { styles } = useTheme();
  const target = alarm ? new Date(alarm.at) : null;
  return (
    <>
      <Readout value={target ? target.toLocaleTimeString([], {
          hour: 'numeric', minute: '2-digit', hourCycle: military ? 'h23' : 'h12',
      }) : '--:--'} />
      <Text style={styles.label}>{due ? 'Alarm due' : target ? target.toLocaleDateString([], {
        weekday: 'long', month: 'short', day: 'numeric',
      }) : 'No alarm set'}</Text>
      {alarm?.message ? <Text style={styles.label}>{alarm.message}</Text> : null}
      {alarm && !due && !alarm.scheduled && <Message>{notificationWarning}</Message>}
      {!hidden && (
        <View style={styles.row}>
          {alarm ? <Button label={due ? 'Dismiss alarm' : 'Cancel alarm'} icon={due ? 'check' : 'x'}
            disabled={busy} onPress={onClear} /> :
            <Button label="Set alarm" icon="bell" accent disabled={busy} onPress={onConfigure} />}
        </View>
      )}
    </>
  );
}

function AlarmSettings({ alarm, busy, onSet }) {
  const { colors, styles } = useTheme();
  const target = alarm ? new Date(alarm.at) : null;
  const [hour, setHour] = useState(() => target ? String(target.getHours()).padStart(2, '0') : '');
  const [minute, setMinute] = useState(() => target ? String(target.getMinutes()).padStart(2, '0') : '');
  const [message, setMessage] = useState(alarm?.message ?? '');
  const [error, setError] = useState('');

  return (
    <>
      <View style={styles.row}>
        <View style={local.field}>
          <Text style={styles.caption}>Hour (00–23)</Text>
          <PixelInput accessibilityLabel="Alarm hour" placeholder="HH" placeholderTextColor={colors.muted}
            keyboardType="number-pad" maxLength={2} value={hour} onChangeText={setHour} editable={!busy} />
        </View>
        <View style={local.field}>
          <Text style={styles.caption}>Minute (00–59)</Text>
          <PixelInput accessibilityLabel="Alarm minute" placeholder="MM" placeholderTextColor={colors.muted}
            keyboardType="number-pad" maxLength={2} value={minute} onChangeText={setMinute} editable={!busy} />
        </View>
      </View>
      <View style={local.field}>
        <Text style={styles.caption}>Message (optional)</Text>
        <PixelInput accessibilityLabel="Alarm message" maxLength={160} value={message}
          placeholder="Show with the alarm" placeholderTextColor={colors.muted} onChangeText={setMessage} editable={!busy} />
      </View>
      <Message error>{error}</Message>
      <View style={styles.row}>
        <Button label={busy ? 'Saving alarm…' : alarm ? 'Update alarm' : 'Set alarm'} icon="bell" accent disabled={busy} onPress={() => {
          const at = nextAlarmTime(hour, minute, Date.now());
          setError(at === null ? 'Enter a valid hour and minute.' : '');
          if (at !== null) onSet(at, message.trim());
        }} />
      </View>
    </>
  );
}

function PomodoroSettings({ settings, locked, onSave }) {
  const { styles } = useTheme();
  const [values, setValues] = useState(() => Object.fromEntries(
    pomodoroFields.map(([key]) => [key, String(settings[key])]),
  ));
  const valid = pomodoroFields.every(([key, , max]) => /^\d+$/.test(values[key]) &&
    Number(values[key]) >= 1 && Number(values[key]) <= max);
  return (
    <>
      <View style={styles.row}>
        {pomodoroFields.map(([key, label]) => (
          <View key={key} style={local.field}>
            <Text style={styles.caption}>{label}</Text>
            <PixelInput accessibilityLabel={label} keyboardType="number-pad" maxLength={3} value={values[key]} editable={!locked}
              onChangeText={value => setValues(previous => ({ ...previous, [key]: value }))} />
          </View>
        ))}
      </View>
      {locked && <Message>Finish or reset the current phase to change these settings.</Message>}
      {!valid && <Message error>Use 1–180 focus minutes, 1–60 break minutes, and 1–12 sessions.</Message>}
      <View style={styles.row}>
        <Button label="Apply" icon="check" accent disabled={!valid || locked} onPress={() => onSave(Object.fromEntries(
          Object.entries(values).map(([key, value]) => [key, Number(value)]),
        ))} />
      </View>
    </>
  );
}

function PomodoroProgress({ timer, now, active, canUpdate, nextDeadline, onDeadline }) {
  const { deadline } = timer;
  const [sample, setSample] = useState(null);

  useEffect(() => {
    if (!active || deadline === null || deadline <= now) return;
    let timeout;
    function schedule(timestamp) {
      timeout = setTimeout(refresh, Math.min(Math.max(0, nextDeadline - timestamp), 200));
    }
    function refresh() {
      const timestamp = Date.now();
      if (timestamp >= nextDeadline) {
        onDeadline(timestamp);
      } else {
        if (canUpdate()) setSample({ deadline, base: now, timestamp });
        schedule(timestamp);
      }
    }
    schedule(Date.now());
    return () => clearTimeout(timeout);
  }, [active, canUpdate, deadline, nextDeadline, now, onDeadline]);

  const timestamp = sample?.base === now && sample.deadline === deadline ? sample.timestamp : now;
  const remaining = timeLeft(timer, timestamp);
  const total = Math.ceil(remaining / 1000);
  const count = `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
  return <>
    <Readout value={count} />
    <DotMeter value={100 * (1 - remaining / phaseDuration(timer))} />
  </>;
}

function PomodoroPanel({ timer, now, active, canUpdate, nextDeadline, onDeadline,
  busy, message, onToggle, onSkip, onReset, hidden }) {
  const { styles } = useTheme();
  const running = timer.deadline !== null;
  const status = message || (running && !timer.scheduled ? notificationWarning : '');

  return (
    <>
      <View style={styles.split}>
        <Text style={styles.label}>{phaseLabels[timer.phase]}</Text>
        <Text style={styles.caption}>{timer.completed} completed · Long break every {timer.settings.interval}</Text>
      </View>
      <PomodoroProgress timer={timer} now={now} active={active} canUpdate={canUpdate}
        nextDeadline={nextDeadline} onDeadline={onDeadline} />
      <Message>{status}</Message>
      {!hidden && (
        <View style={styles.row}>
          <Button label={running ? 'Pause' : timer.remaining < phaseDuration(timer) ? 'Resume' : 'Start'}
            icon={running ? 'pause' : 'play'} accent disabled={busy} onPress={onToggle} />
          <Button label="Skip" icon="skip-forward" disabled={busy} onPress={onSkip} />
          <Button label="Reset" disabled={busy} onPress={onReset} />
        </View>
      )}
    </>
  );
}

export default function ClockTools({ bottomInset, foreground, visible, canUpdate, hidden, edgeToEdge,
  military, onFullscreenChange, time, timeSettings }) {
  const { styles } = useTheme();
  const [panel, setPanel] = useState('time');
  const [toolbarHeight, setToolbarHeight] = useState(48);
  const [settingsPanel, setSettingsPanel] = useState(null);
  const settings = settingsPanel === panel;
  const [stopwatch, setStopwatch] = useState(emptyStopwatch);
  const [stopwatchPreferences, setStopwatchPreferences] = useState(stopwatchDefaults);
  const [alarm, setAlarm] = useState(null);
  const [pomodoro, setPomodoro] = useState(resetPomodoro);
  const [ready, setReady] = useState(false);
  const [now, setNow] = useState(Date.now);
  const [problem, setProblem] = useState('');
  const [pomodoroMessage, setPomodoroMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const working = useRef(false);
  const shownAlarm = useRef(null);
  const alarmDue = alarm !== null && alarm.at <= now;
  const nextDeadline = Math.min(...[alarm?.at, pomodoro.deadline].filter(at => at > now));
  const title = clockModes.find(mode => mode.id === panel).label;

  useEffect(() => {
    let mounted = true;
    AsyncStorage.getItem(storageKey).then(value => {
      if (mounted && value) {
        const saved = JSON.parse(value);
        setAlarm(saved.alarm ?? null);
        if (saved.pomodoro) setPomodoro(saved.pomodoro);
        if (saved.stopwatchPreferences) setStopwatchPreferences({ ...stopwatchDefaults, ...saved.stopwatchPreferences });
      }
    }).catch(() => {}).finally(() => { if (mounted) setReady(true); });
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    if (ready) AsyncStorage.setItem(storageKey, JSON.stringify({ alarm, pomodoro, stopwatchPreferences })).catch(() => {});
  }, [alarm, pomodoro, ready, stopwatchPreferences]);

  useEffect(() => {
    if (!visible || (!hidden && !settings)) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      if (hidden) onFullscreenChange(false);
      else setSettingsPanel(null);
      return true;
    });
    return () => back.remove();
  }, [hidden, onFullscreenChange, settings, visible]);

  useEffect(() => {
    if (foreground && ready) setNow(Date.now());
  }, [foreground, panel, ready, settings, visible]);

  useEffect(() => {
    if (!foreground || !ready || !Number.isFinite(nextDeadline)) return;
    let timeout = setTimeout(function refresh() {
      const timestamp = Date.now();
      if (timestamp >= nextDeadline) setNow(timestamp);
      else timeout = setTimeout(refresh, nextDeadline - timestamp);
    }, Math.max(0, nextDeadline - Date.now()));
    return () => clearTimeout(timeout);
  }, [foreground, nextDeadline, ready]);

  useEffect(() => {
    if (!foreground || !alarmDue || alarm.scheduled || shownAlarm.current === alarm.at) return;
    shownAlarm.current = alarm.at;
    Alert.alert('Alarm', alarm.message || 'Your alarm is due.');
  }, [alarm, alarmDue, foreground]);

  useEffect(() => {
    if (!foreground || busy || pomodoro.deadline === null || pomodoro.deadline > now) return;
    const next = nextPomodoro(pomodoro, true);
    const message = `${phaseLabels[pomodoro.phase]} complete. ${phaseLabels[next.phase]} is ready.`;
    setPomodoro(next);
    setPomodoroMessage(message);
    if (!pomodoro.scheduled && (panel !== 'pomodoro' || settings || !visible) && !alarmDue) Alert.alert('Pomodoro', message);
  }, [alarmDue, busy, foreground, now, panel, pomodoro, settings, visible]);

  async function run(action) {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setProblem('');
    try {
      await action();
    } catch {
      setProblem('Could not update the device reminder. Try again.');
    } finally {
      setNow(Date.now());
      working.current = false;
      setBusy(false);
    }
  }

  function setAlarmFor(at, message) {
    return run(async () => {
      const scheduled = await allowClockNotices() &&
        await scheduleClockNotice(alarmNotification, 'Alarm', message || 'Your alarm is due.', at);
      if (!scheduled && alarm?.scheduled) await clearClockNotice(alarmNotification);
      setAlarm({ at, message, scheduled });
      setSettingsPanel(current => current === 'alarm' ? null : current);
    });
  }

  function clearAlarm() {
    return run(async () => {
      if (alarm.scheduled) await clearClockNotice(alarmNotification);
      setAlarm(null);
    });
  }

  function togglePomodoro() {
    return run(async () => {
      if (pomodoro.deadline !== null) {
        const remaining = timeLeft(pomodoro, Date.now());
        if (!remaining) return;
        if (pomodoro.scheduled) await clearClockNotice(pomodoroNotification);
        setPomodoro({ ...pomodoro, remaining, deadline: null, scheduled: false });
        setPomodoroMessage('');
        return;
      }
      const allowed = await allowClockNotices();
      const deadline = Date.now() + pomodoro.remaining;
      const next = nextPomodoro(pomodoro, true);
      const scheduled = allowed && await scheduleClockNotice(pomodoroNotification, `${phaseLabels[pomodoro.phase]} complete`,
        `${phaseLabels[next.phase]} is ready.`, deadline);
      setPomodoro({ ...pomodoro, deadline, scheduled });
      setPomodoroMessage('');
    });
  }

  function setPomodoroStage(next) {
    return run(async () => {
      if (pomodoro.deadline !== null && pomodoro.scheduled) await clearClockNotice(pomodoroNotification);
      setPomodoro(next);
      setPomodoroMessage('');
    });
  }

  function open(name) {
    setProblem('');
    setPanel(name);
    setSettingsPanel(null);
  }

  function fullscreen() {
    setSettingsPanel(null);
    onFullscreenChange(true);
  }

  async function applyPomodoroSettings(values) {
    await setPomodoroStage({
      ...pomodoro, settings: values, remaining: values[pomodoro.phase] * minuteMs,
    });
    setSettingsPanel(current => current === 'pomodoro' ? null : current);
  }

  let content;
  switch (panel) {
    case 'stopwatch':
      content = settings ? (
        <>
          <ClockSwitch label="Show hundredths" value={stopwatchPreferences.hundredths}
            onChange={hundredths => setStopwatchPreferences(current => ({ ...current, hundredths }))} />
          <ClockSwitch label="Show cumulative lap times" value={stopwatchPreferences.lapTotals}
            onChange={lapTotals => setStopwatchPreferences(current => ({ ...current, lapTotals }))} />
        </>
      ) : (
        <StopwatchPanel stopwatch={stopwatch} setStopwatch={setStopwatch}
          preferences={stopwatchPreferences} active={foreground && visible} canUpdate={canUpdate} hidden={hidden} />
      );
      break;
    case 'alarm':
      content = settings ? (
        <AlarmSettings alarm={alarm} busy={busy} onSet={setAlarmFor} />
      ) : (
        <AlarmPanel alarm={alarm} due={alarmDue} busy={busy || !ready} military={military} hidden={hidden}
          onConfigure={() => setSettingsPanel('alarm')} onClear={clearAlarm} />
      );
      break;
    case 'pomodoro':
      content = settings ? (
        <PomodoroSettings settings={pomodoro.settings}
          locked={busy || pomodoro.deadline !== null || pomodoro.remaining < phaseDuration(pomodoro)}
          onSave={applyPomodoroSettings} />
      ) : (
        <PomodoroPanel timer={pomodoro} now={now} active={foreground && visible} canUpdate={canUpdate}
          nextDeadline={nextDeadline} onDeadline={setNow} busy={busy || !ready} hidden={hidden}
          message={pomodoroMessage} onToggle={togglePomodoro}
          onSkip={() => setPomodoroStage(nextPomodoro(pomodoro, false))}
          onReset={() => setPomodoroStage(resetPomodoro(pomodoro.settings))} />
      );
      break;
  }

  const showTimeSettings = panel === 'time' && settings;
  const showFace = panel === 'time' && !showTimeSettings;
  const Container = panel === 'time' ? View : ScrollView;
  return (
    <View style={[styles.frame, !hidden && !showFace && { paddingBottom: bottomInset },
      showFace && edgeToEdge && local.fullWidth]}>
      <Container key={panel === 'time' ? panel : `${panel}-${settings}`} style={local.fill} {...(panel === 'time' ? {} : {
        keyboardShouldPersistTaps: 'handled', contentContainerStyle: [local.body, !settings && local.centered],
      })}>
        {panel === 'time' ? <>
          {showFace && time(hidden ? 0 : Math.max(0, bottomInset + toolbarHeight - 10))}
          {showTimeSettings && <ScrollView
            keyboardShouldPersistTaps="handled" contentContainerStyle={local.body}
            style={local.fill}>
            <View style={local.section}>
              <Text accessibilityRole="header" style={styles.subheading}>Time settings</Text>
              {timeSettings}
            </View>
          </ScrollView>}
        </> : hidden ? (
          <Pressable accessibilityRole="button" accessibilityLabel={`${title}. Exit fullscreen`}
            onPress={() => onFullscreenChange(false)} style={local.section}>
            {content}
          </Pressable>
        ) : (
          <View style={local.section}>
            <Text accessibilityRole="header" style={styles.subheading}>{title}{settings ? ' settings' : ''}</Text>
            {content}
          </View>
        )}
        <Message error>{problem}</Message>
        {alarmDue && visible && (panel !== 'alarm' || settings || hidden) && (
          <View accessibilityLiveRegion="polite" style={[styles.row, local.alarmNotice]}>
            <Text style={[styles.label, local.noticeText]}>{alarm.message ? `Alarm · ${alarm.message}` : 'Alarm due'}</Text>
            <Button label="Dismiss alarm" icon="x" iconOnly disabled={busy} onPress={clearAlarm} />
          </View>
        )}
      </Container>
      {!hidden && (
        <View style={[styles.row, local.toolbar, showFace && [local.faceToolbar, { bottom: bottomInset }]]}
          onLayout={({ nativeEvent: { layout } }) => setToolbarHeight(layout.height)}>
          <View style={local.buttonGroup} accessibilityRole="tablist">
            {clockModes.map(({ id, label, icon }) => (
              <Button key={id} label={label} icon={icon} iconOnly role="tab" outlineSelection selected={panel === id}
                disabled={!ready && (id === 'alarm' || id === 'pomodoro')} onPress={() => open(id)} />
            ))}
          </View>
          <View style={local.buttonGroup}>
            <Button label={settings ? `Back to ${title}` : `${title} settings`} icon="sliders" iconOnly
              outlineSelection selected={settings} onPress={() => setSettingsPanel(settings ? null : panel)} />
            <Button label="Fullscreen" icon="maximize" iconOnly onPress={fullscreen} />
          </View>
        </View>
      )}
    </View>
  );
}

const local = StyleSheet.create({
  fill: { flex: 1 },
  fullWidth: { maxWidth: '100%' },
  body: { flexGrow: 1, alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingVertical: 12 },
  centered: { justifyContent: 'center' },
  section: { width: '100%', maxWidth: 560, gap: 12 },
  toolbar: { justifyContent: 'center', gap: 18, paddingHorizontal: 8 },
  faceToolbar: { position: 'absolute', left: 0, right: 0 },
  buttonGroup: { flexDirection: 'row', gap: 6 },
  alarmNotice: { flexShrink: 0, justifyContent: 'center' },
  noticeText: { flexShrink: 1 },
  switchLabel: { flex: 1 },
  readout: { fontFamily: fonts.display, fontSize: 44, textAlign: 'center', includeFontPadding: false },
  field: { gap: 4 },
});
