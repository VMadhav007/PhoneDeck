import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, FlatList, Image, Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Slider from '@react-native-community/slider';
import Svg, { Path } from 'react-native-svg';
import { send, useFeed } from './bridge';
import { Button, colors, elapsed, Message, Meter, styles, units } from './ui';

export const Dock = memo(function Dock({ active, canUpdate }) {
  const connection = useFeed('/connection', active, 2500, canUpdate);
  const { top, bottom } = useSafeAreaInsets();
  const [pending, setPending] = useState('');
  const [message, setMessage] = useState(null);
  const shortcuts = connection.data?.shortcuts || [];
  // Balance unequal screen insets so the grid is centered on the display.
  const verticalPadding = {
    paddingTop: styles.content.padding + Math.max(0, bottom - top),
    paddingBottom: styles.content.padding + Math.max(0, top - bottom),
  };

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
    <ScrollView style={local.dockScroll} contentContainerStyle={[styles.content, local.dockContent, verticalPadding]}>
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
});

function MediaSlider({ label, value, maximum, disabled, onStart, onPreview, onCommit, onCancel, setSwipeEnabled }) {
  const dragging = useRef(false);
  const fraction = Math.max(0, Math.min(1, value / maximum));
  const [shown, setShown] = useState(fraction);
  useEffect(() => {
    if (!dragging.current) setShown(fraction);
  }, [fraction]);
  useEffect(() => () => setSwipeEnabled(true), [setSwipeEnabled]);

  return (
    <View onTouchStart={disabled ? undefined : () => setSwipeEnabled(false)}
      onTouchEnd={() => setSwipeEnabled(true)} onTouchCancel={() => {
        setSwipeEnabled(true);
        if (!dragging.current) return;
        dragging.current = false;
        setShown(fraction);
        onCancel();
      }}>
      <Slider accessibilityLabel={label} value={shown} step={1 / 1024} disabled={disabled}
        minimumTrackTintColor={colors.accent} maximumTrackTintColor={colors.line}
        thumbTintColor={disabled ? colors.muted : colors.accent}
        onSlidingStart={initial => {
          dragging.current = true;
          onStart();
          onPreview?.(initial * maximum);
        }}
        onValueChange={onPreview ? next => { if (dragging.current) onPreview(next * maximum); } : undefined}
        onSlidingComplete={next => {
          if (!dragging.current) return;
          dragging.current = false;
          setShown(next);
          onCommit(next * maximum);
        }}
        style={{ height: 40 }} />
    </View>
  );
}

export const Music = memo(function Music({ active, canUpdate, setSwipeEnabled }) {
  const [interacting, setInteracting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [seekPreview, setSeekPreview] = useState(null);
  const [error, setError] = useState('');
  const [failedArt, setFailedArt] = useState('');
  const { data, error: feedError, refresh } = useFeed('/media', active && !interacting && !busy, 1500, canUpdate);
  const player = data || {};
  const art = /^https:\/\//i.test(player.art || '') && player.art !== failedArt;
  const playing = player.status === 'Playing';

  useEffect(() => {
    setSeekPreview(null);
  }, [data]);

  function cancelSlider() {
    setSeekPreview(null);
    setInteracting(false);
  }

  function previewSeek(value) {
    setSeekPreview(Math.floor(value / 1e6));
  }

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
          disabled={!player.seek || busy} onStart={() => setInteracting(true)} setSwipeEnabled={setSwipeEnabled}
          onPreview={previewSeek} onCancel={cancelSlider}
          onCommit={value => { previewSeek(value); command('seek', Math.round(value)); }} />
        {player.length > 0 && (
          <Text style={styles.muted}>{elapsed(seekPreview ?? player.position / 1e6)} / {elapsed(player.length / 1e6)}</Text>
        )}
        <View style={styles.row}>
          <Button label="Previous" disabled={!player.previous || busy || interacting} onPress={() => command('Previous')} />
          <Button label={playing ? 'Pause' : 'Play'} selected disabled={!player.toggle || busy || interacting}
            onPress={() => command(playing ? 'Pause' : 'Play')} />
          <Button label="Next" disabled={!player.next || busy || interacting} onPress={() => command('Next')} />
        </View>
        <Text style={styles.label}>Player volume</Text>
        <MediaSlider label="Player volume" value={Math.min(1, player.volume || 0)} maximum={1}
          disabled={!player.adjustVolume || busy} onStart={() => setInteracting(true)} setSwipeEnabled={setSwipeEnabled}
          onCancel={cancelSlider} onCommit={value => command('volume', value)} />
        <Message error>{error}</Message>
      </View>
    </ScrollView>
  );
});

const rate = n => n >= 1e6 ? units(n, ' MB/s', 1e6, 1) : units(n, ' kB/s', 1000, 1);
const memory = n => n >= 1e9 ? units(n, ' GB', 1e9, 1) : units(n, ' MB', 1e6, n < 1e7 ? 1 : 0);

function Metric({ title, value, detail, samples, max, color }) {
  const scale = max || Math.max(1, ...samples);
  const historyPath = samples.map((sample, index) => {
    const x = 100 - (samples.length - index) * 2.5;
    const height = Math.max(1, Math.round(34 * Math.min(1, sample / scale)));
    return `M${x} 34v-${height}h2v${height}z`;
  }).join(' ');
  return (
    <View style={[styles.card, local.metric]}>
      <Text style={[styles.label, { color }]}>{title}</Text>
      <Text style={styles.heading}>{value}</Text>
      <Text style={styles.muted}>{detail.filter(Boolean).join(' · ') || 'Awaiting readings'}</Text>
      <Svg width="100%" height={34} viewBox="0 0 100 34" preserveAspectRatio="none"
        importantForAccessibility="no-hide-descendants">
        {historyPath && <Path d={historyPath} fill={color} />}
      </Svg>
    </View>
  );
}

export const Metrics = memo(function Metrics({ active, canUpdate }) {
  const { data, error } = useFeed('/metrics', active, 1000, canUpdate);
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
});

const processGridPadding = 12;
const processGridGap = 8;
const processAccent = '#f277b4';
const processIconColors = ['#a685ee', '#79dfb3', '#9aceef', '#f3a475', '#b4e877', '#e981ba', '#e5d091'];
const compareProcessNames = new Intl.Collator().compare;

function rankProcesses(groups, metric) {
  const ranked = [...groups].sort((a, b) =>
    (b[metric] ?? -1) - (a[metric] ?? -1) || compareProcessNames(a.name, b.name));
  const rows = [];
  for (let index = 0; index < ranked.length; index += 2) {
    // Keep list rows anchored to rank slots when the processes inside them move.
    rows.push({ rank: String(index), groups: ranked.slice(index, index + 2) });
  }
  return { rows, peak: ranked[0]?.[metric] || 1 };
}

const ProcessTile = memo(function ProcessTile({ name, count, cpu, ram, usage, width, onOpen }) {
  const firstCodePoint = name.codePointAt(0) ?? 63;
  const initial = String.fromCodePoint(firstCodePoint).toUpperCase();
  const iconColor = processIconColors[(name.length + firstCodePoint) % processIconColors.length];
  return (
    <Pressable accessibilityRole="button"
      accessibilityLabel={`${name}, ${count} ${count === 1 ? 'process' : 'processes'}, CPU ${cpu}, memory ${ram}`}
      style={({ pressed }) => [local.processTile, { width }, pressed && local.processTilePressed]}
      onPress={() => onOpen(name)}>
      <View style={[local.processIcon, { backgroundColor: iconColor }]}>
        <Text numberOfLines={1} style={local.processInitial}>{initial}</Text>
      </View>
      <View style={local.processIdentity}>
        <Text numberOfLines={1} style={local.processName}>
          {name}{count > 1 && <Text style={local.processCount}>  ×{count}</Text>}
        </Text>
        <Meter value={usage} color={processAccent} trackColor="#302b34" height={2} />
      </View>
      <View style={local.processStats}>
        <Text style={local.processCPU}>{cpu}</Text>
        <Text style={local.processRAM}>{ram}</Text>
      </View>
    </Pressable>
  );
});

function ProcessSort({ label, selected, onPress }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={'Sort by ' + label}
      accessibilityState={{ selected }} onPress={onPress}
      style={[local.sortButton, selected && local.sortButtonSelected]}>
      <Text style={[local.sortLabel, selected && local.sortLabelSelected]}>{label}</Text>
    </Pressable>
  );
}

export const Processes = memo(function Processes({ active, canUpdate, canOpen }) {
  const processList = useRef(null);
  const refreshAfter = useRef(0);
  const canRefresh = useCallback(() => canUpdate() && performance.now() >= refreshAfter.current, [canUpdate]);
  const deferRefresh = useCallback(() => { refreshAfter.current = performance.now() + 200; }, []);
  const { data, error, refresh } = useFeed('/processes', active, 2000, canRefresh);
  const [sort, setSort] = useState('cpu');
  const [selected, setSelected] = useState('');
  const [status, setStatus] = useState(null);
  const [ending, setEnding] = useState(false);
  const [layoutWidth, setLayoutWidth] = useState(0);
  const rankings = useMemo(() => {
    const groups = data?.groups || [];
    return { cpu: rankProcesses(groups, 'cpu'), ram: rankProcesses(groups, 'ram') };
  }, [data]);
  const { rows, peak } = rankings[sort];
  const group = data?.groups.find(item => item.name === selected);
  const eligible = group?.members.filter(row => row.endable) || [];
  const { width } = useWindowDimensions();
  const gridWidth = (layoutWidth || Math.min(width, 1000)) - processGridPadding * 2;
  const tileWidth = Math.floor((gridWidth - processGridGap) / 2);
  useEffect(() => {
    if (!active) setSelected('');
  }, [active]);
  const openGroup = useCallback(name => {
    if (!active || !canOpen()) return;
    setStatus(null);
    setSelected(name);
  }, [active, canOpen]);
  const renderRow = useCallback(({ item }) => (
    <View style={local.processGridRow}>
      {item.groups.map(group => (
        <ProcessTile key={group.name} name={group.name} count={group.members.length}
          cpu={units(group.cpu, '%', 1, 1)} ram={memory(group.ram)}
          usage={Math.round(100 * (group[sort] || 0) / peak)} width={tileWidth} onOpen={openGroup} />
      ))}
    </View>
  ), [openGroup, peak, sort, tileWidth]);
  const summary = data ? `Total CPU ${units(data.cpu, '%')} · ${data.count} processes · ${data.groups.length} groups` :
    'Reading processes…';

  function changeSort(metric) {
    if (metric === sort || !canUpdate()) return;
    deferRefresh();
    processList.current?.scrollToOffset({ offset: 0, animated: false });
    setSort(metric);
  }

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
    <View style={local.processScreen} onLayout={event => setLayoutWidth(event.nativeEvent.layout.width)}>
      <View style={local.processToolbar}>
        <View style={local.processHeading}>
          <Text accessibilityRole="header" style={local.processTitle}>PROCESSES</Text>
          <Text style={local.processSummary}>
            {error ? 'Readings unavailable' : data && layoutWidth >= 600 ? summary + ' · tap a row for details' : summary}
          </Text>
        </View>
        <View style={local.sortGroup}>
          <ProcessSort label="CPU" selected={sort === 'cpu'} onPress={() => changeSort('cpu')} />
          <ProcessSort label="RAM" selected={sort === 'ram'} onPress={() => changeSort('ram')} />
        </View>
      </View>
      <FlatList ref={processList} data={rows} keyExtractor={item => item.rank}
        contentContainerStyle={local.processGrid} ListEmptyComponent={<Message error>{error}</Message>}
        windowSize={7} onScrollBeginDrag={deferRefresh} onScroll={deferRefresh} scrollEventThrottle={64}
        renderItem={renderRow} />
      <Modal visible={active && Boolean(selected)} animationType="slide" onRequestClose={() => { if (!ending) setSelected(''); }}>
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
    </View>
  );
});

const local = StyleSheet.create({
  dockScroll: { flex: 1 },
  dockContent: { flexGrow: 1, justifyContent: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  shortcut: { width: '31%', flexGrow: 1, minHeight: 62 },
  metric: { width: '46%', flexGrow: 1 },
  art: { width: '100%', maxWidth: 280, aspectRatio: 1, alignSelf: 'center', borderRadius: 12 },
  list: { paddingHorizontal: 16, paddingBottom: 16, gap: 8 },
  processScreen: { flex: 1, backgroundColor: '#121017' },
  processToolbar: { ...styles.split, paddingHorizontal: processGridPadding, paddingVertical: 6 },
  processHeading: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 10, rowGap: 2 },
  processTitle: { color: processAccent, fontSize: 12, fontWeight: '800', letterSpacing: 1.5 },
  processSummary: { flexShrink: 1, color: colors.muted, fontSize: 11 },
  sortGroup: { flexDirection: 'row', padding: 3, gap: 3, borderWidth: 1, borderColor: '#332d3b',
    borderRadius: 12, backgroundColor: '#231d29' },
  sortButton: { minHeight: 29, minWidth: 45, alignItems: 'center', justifyContent: 'center',
    paddingHorizontal: 8, borderRadius: 8 },
  sortButtonSelected: { backgroundColor: '#423746' },
  sortLabel: { fontSize: 12, fontWeight: '700', color: colors.muted },
  sortLabelSelected: { color: colors.text },
  processGrid: { paddingHorizontal: processGridPadding, paddingBottom: 12, gap: 5 },
  processGridRow: { flexDirection: 'row', gap: processGridGap },
  processTile: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 38,
    paddingHorizontal: 8, paddingVertical: 4, borderWidth: 1, borderColor: '#322d37', borderRadius: 10,
    backgroundColor: '#1d1921', overflow: 'hidden' },
  processTilePressed: { borderColor: processAccent, backgroundColor: '#302535' },
  processIcon: { width: 24, height: 24, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  processInitial: { color: colors.ink, fontSize: 12, fontWeight: '800', includeFontPadding: false },
  processIdentity: { flex: 1, minWidth: 0, gap: 4 },
  processName: { color: colors.text, fontSize: 13, fontWeight: '700', includeFontPadding: false },
  processCount: { color: colors.muted, fontSize: 10, fontWeight: '500' },
  processStats: { minWidth: 43, alignItems: 'flex-end', gap: 1 },
  processCPU: { color: colors.text, fontSize: 12, fontWeight: '800', fontVariant: ['tabular-nums'], includeFontPadding: false },
  processRAM: { color: colors.muted, fontSize: 10, fontVariant: ['tabular-nums'], includeFontPadding: false },
});
