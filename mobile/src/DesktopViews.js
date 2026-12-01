import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, FlatList, Image, Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Slider from '@react-native-community/slider';
import { send, useFeed } from './bridge';
import { Button, colors, elapsed, Message, Meter, styles, units } from './ui';

export function Dock({ connection }) {
  const [pending, setPending] = useState('');
  const [message, setMessage] = useState(null);
  const shortcuts = connection.data?.shortcuts || [];

  async function launch(label) {
    setPending(label);
    setMessage(null);
    try {
      const result = await send('/launch', [['app', label]]);
      setMessage({ text: result.message });
    } catch (error) {
      setMessage({ text: error.message, error: true });
    } finally {
      setPending('');
    }
  }

  function open(label) {
    if (label !== 'Lock') return launch(label);
    Alert.alert('Lock the PC?', 'Unlock it from the desktop to resume.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Lock PC', onPress: () => launch(label) },
    ]);
  }

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Message error={Boolean(connection.error)}>
        {connection.error || (connection.data ? '' : 'Reading desktop shortcuts…')}
      </Message>
      <View style={local.grid}>
        {shortcuts.map(({ label, available }) => (
          <Button key={label} label={label === pending ? label + '…' : label} style={local.shortcut}
            disabled={!available || Boolean(pending)} onPress={() => open(label)} />
        ))}
      </View>
      <Message error={message?.error}>{message?.text}</Message>
    </ScrollView>
  );
}

function MediaSlider({ label, value, maximum, disabled, onStart, onCommit }) {
  const dragging = useRef(false);
  const [shown, setShown] = useState(value);
  useEffect(() => {
    if (!dragging.current) setShown(value);
  }, [value]);

  return (
    <Slider accessibilityLabel={label} value={shown} maximumValue={maximum} disabled={disabled}
      minimumTrackTintColor={colors.accent} maximumTrackTintColor={colors.line}
      thumbTintColor={disabled ? colors.muted : colors.accent}
      onSlidingStart={() => { dragging.current = true; onStart(); }}
      onSlidingComplete={next => {
        dragging.current = false;
        setShown(next);
        onCommit(next);
      }}
      style={{ height: 40 }} />
  );
}

export function Music({ active }) {
  const [interacting, setInteracting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [failedArt, setFailedArt] = useState('');
  const { data, error: feedError, refresh } = useFeed('/media', active && !interacting && !busy);
  const player = data || {};
  const art = /^https:\/\//i.test(player.art || '') && player.art !== failedArt;
  const playing = player.status === 'Playing';

  async function command(action, value = '') {
    setInteracting(false);
    setBusy(true);
    setError('');
    try {
      await send('/media', [['action', action], ['value', value],
        ['player', player.player], ['track', player.track || '']]);
    } catch (failure) {
      setError(failure.message);
    } finally {
      refresh();
      setBusy(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <View style={styles.card}>
        {art && <Image source={{ uri: player.art }} style={local.art} onError={() => setFailedArt(player.art)} />}
        <Text style={styles.muted}>{player.source || 'PC playback'}{player.status ? ' · ' + player.status : ''}</Text>
        <Text style={styles.heading}>{player.title || (data ? 'Start playback on your PC' : 'PC media')}</Text>
        {player.artist ? <Text style={styles.muted}>{player.artist}</Text> : null}
        <Message error>{feedError}</Message>
        <MediaSlider key={'position:' + (player.track || '')} label="Playback position"
          value={Math.min(player.length || 1, player.position || 0)} maximum={Math.max(1, player.length || 0)}
          disabled={!player.seek || busy} onStart={() => setInteracting(true)}
          onCommit={value => command('seek', Math.round(value))} />
        {player.length > 0 && (
          <Text style={styles.muted}>{elapsed(player.position / 1e6)} / {elapsed(player.length / 1e6)}</Text>
        )}
        <View style={styles.row}>
          <Button label="Previous" disabled={!player.previous || busy || interacting} onPress={() => command('Previous')} />
          <Button label={playing ? 'Pause' : 'Play'} selected disabled={!player.toggle || busy || interacting}
            onPress={() => command(playing ? 'Pause' : 'Play')} />
          <Button label="Next" disabled={!player.next || busy || interacting} onPress={() => command('Next')} />
        </View>
        <Text style={styles.label}>Player volume</Text>
        <MediaSlider label="Player volume" value={Math.min(1, player.volume || 0)} maximum={1}
          disabled={!player.adjustVolume || busy} onStart={() => setInteracting(true)}
          onCommit={value => command('volume', value)} />
        <Message error>{error}</Message>
      </View>
    </ScrollView>
  );
}

const rate = n => n >= 1e6 ? units(n, ' MB/s', 1e6, 1) : units(n, ' kB/s', 1000, 1);
const memory = n => n >= 1e9 ? units(n, ' GB', 1e9, 1) : units(n, ' MB', 1e6, n < 1e7 ? 1 : 0);

function Metric({ title, value, detail, samples, max, color }) {
  const scale = max || Math.max(1, ...samples);
  return (
    <View style={[styles.card, local.metric]}>
      <Text style={[styles.label, { color }]}>{title}</Text>
      <Text style={styles.heading}>{value}</Text>
      <Text style={styles.muted}>{detail.filter(Boolean).join(' · ') || 'Awaiting readings'}</Text>
      <View importantForAccessibility="no-hide-descendants" style={local.history}>
        {samples.map((sample, index) => (
          <View key={index} style={{ width: '2%', height: Math.max(2, 100 * Math.min(1, sample / scale)) + '%',
            backgroundColor: color, borderRadius: 2 }} />
        ))}
      </View>
    </View>
  );
}

export function Metrics({ active }) {
  const { data, error } = useFeed('/metrics', active, 1000);
  const [history, setHistory] = useState({});

  useEffect(() => {
    if (!data) return;
    const samples = { cpu: data.cpu, gpu: data.gpu, ram: 100 * data.memoryUsed / data.memoryTotal, net: data.download };
    setHistory(previous => Object.fromEntries(Object.entries(samples).map(([key, value]) => [
      key, Number.isFinite(value) ? [...(previous[key] || []).slice(-39), value] : [],
    ])));
  }, [data]);

  const m = data || {};
  const percent = 100 * m.memoryUsed / m.memoryTotal;
  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Message error>{error}</Message>
      <View style={local.grid}>
        <Metric title="CPU" value={units(m.cpu, '%')} color={colors.accent}
          detail={[m.cpuTemp != null && units(m.cpuTemp, ' °C', 1000), m.cpuWatts != null && units(m.cpuWatts, ' W', 1, 1)]}
          samples={history.cpu || []} max={100} />
        <Metric title="GPU" value={units(m.gpu, '%')} color="#b9e580"
          detail={[m.gpuAwake && 'Awake', m.gpuMHz != null && units(m.gpuMHz, ' MHz'),
            m.gpuTemp != null && units(m.gpuTemp, ' °C', 1000), m.gpuWatts != null && units(m.gpuWatts, ' W', 1, 1)]}
          samples={history.gpu || []} max={100} />
        <Metric title="RAM" value={memory(m.memoryUsed)} color="#c7b3ff"
          detail={[m.memoryTotal != null && units(m.memoryTotal, ' GB total', 1e9, 1),
            Number.isFinite(percent) && units(percent, '%')]} samples={history.ram || []} max={100} />
        <Metric title="Network" value={rate(m.download)} color="#ffd28e"
          detail={[m.download != null && '↓ Download', m.upload != null && '↑ ' + rate(m.upload)]}
          samples={history.net || []} />
      </View>
    </ScrollView>
  );
}

export function Processes({ active }) {
  const { data, error, refresh } = useFeed('/processes', active);
  const [sort, setSort] = useState('cpu');
  const [selected, setSelected] = useState('');
  const [status, setStatus] = useState(null);
  const [ending, setEnding] = useState(false);
  const groups = useMemo(() => [...(data?.groups || [])].sort((a, b) =>
    (b[sort] ?? -1) - (a[sort] ?? -1) || a.name.localeCompare(b.name)
  ), [data, sort]);
  const group = groups.find(item => item.name === selected);
  const eligible = group?.members.filter(row => row.endable) || [];
  const peak = groups[0]?.[sort] || 1;
  const { width } = useWindowDimensions();
  const summary = data ?
    [units(data.cpu, '%') + ' total CPU', data.count + ' processes', groups.length + ' groups'].join(' · ') :
    'Reading processes…';

  function confirm(rows, all) {
    const label = all ? rows.length + ' processes in ' + selected : rows[0].name + ' (PID ' + rows[0].pid + ')';
    Alert.alert('End ' + label + '?', 'Unsaved work may be lost.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'End', style: 'destructive', onPress: () => endTasks(rows) },
    ]);
  }

  async function endTasks(rows) {
    setEnding(true);
    setStatus(null);
    try {
      const targets = rows.map(row => ['target', row.pid + ':' + row.start]);
      const result = await send('/processes/end', [['group', selected], ...targets]);
      const skipped = result.skipped ? ' Skipped ' + result.skipped + ' that were no longer eligible.' : '';
      setStatus({ text: 'End signal sent to ' + result.sent + ' process(es).' + skipped });
    } catch (failure) {
      setStatus({ text: failure.message, error: true });
    } finally {
      setEnding(false);
      refresh();
    }
  }

  return (
    <>
      <View style={styles.content}>
        <Message error={Boolean(error)}>{error || summary}</Message>
        <View style={styles.row}>
          <Button label="Sort by CPU" selected={sort === 'cpu'} onPress={() => setSort('cpu')} />
          <Button label="Sort by RAM" selected={sort === 'ram'} onPress={() => setSort('ram')} />
        </View>
      </View>
      <FlatList data={groups} keyExtractor={item => item.name} contentContainerStyle={local.list}
        renderItem={({ item }) => (
          <Pressable accessibilityRole="button" style={[styles.card, local.process]}
            onPress={() => { setStatus(null); setSelected(item.name); }}>
            <View style={styles.split}>
              <Text numberOfLines={1} style={[styles.label, { flex: 1 }]}>{item.name}</Text>
              <Text style={styles.muted}>{item.members.length} · {units(item.cpu, '%', 1, 1)} · {memory(item.ram)}</Text>
            </View>
            <Meter value={100 * item[sort] / peak} />
          </Pressable>
        )} />
      <Modal visible={Boolean(selected)} animationType="slide" onRequestClose={() => { if (!ending) setSelected(''); }}>
        <SafeAreaView style={styles.app}>
          <View style={styles.frame}>
            <View style={styles.content}>
              <View style={styles.split}>
                <Text style={[styles.heading, { flex: 1 }]}>{selected}</Text>
                <Button label="Close" disabled={ending} onPress={() => setSelected('')} />
              </View>
              <Message error={Boolean(error)}>
                {error || (group ? group.members.length + ' processes · ' + memory(group.ram) : 'Process group exited.')}
              </Message>
              <View style={styles.row}>
                <Button label={'End all eligible (' + eligible.length + ')'} danger
                  disabled={ending || !eligible.length} onPress={() => confirm(eligible, true)} />
              </View>
              <Message error={status?.error}>{ending ? 'Sending end request…' : status?.text}</Message>
            </View>
            <FlatList data={group?.members || []} keyExtractor={row => row.pid + ':' + row.start}
              contentContainerStyle={local.list}
              renderItem={({ item }) => (
                <View style={[styles.card, styles.split]}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.label} numberOfLines={width < 450 ? 2 : 1}>{item.name}</Text>
                    <Text style={styles.muted}>PID {item.pid} · {units(item.cpu, '%', 1, 1)} CPU · {memory(item.ram)}</Text>
                  </View>
                  <Button label="End" danger disabled={ending || !item.endable} onPress={() => confirm([item], false)} />
                </View>
              )} />
          </View>
        </SafeAreaView>
      </Modal>
    </>
  );
}

const local = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  shortcut: { width: '31%', flexGrow: 1, minHeight: 62 },
  metric: { width: '46%', flexGrow: 1 },
  art: { width: '100%', maxWidth: 280, aspectRatio: 1, alignSelf: 'center', borderRadius: 12 },
  history: { flexDirection: 'row', gap: '0.5%', justifyContent: 'flex-end', alignItems: 'flex-end', height: 34 },
  list: { paddingHorizontal: 16, paddingBottom: 16, gap: 8 },
  process: { gap: 8 },
});
