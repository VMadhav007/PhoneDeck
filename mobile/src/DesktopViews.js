import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, FlatList, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { send, useFeed } from './bridge';
import { DotHistory, DotMeter } from './Indicators';
import { Button, fonts, Icon, Message, themes, units, useDeckLayout, useTheme } from './ui';

const shortcutIcons = new Map(Object.entries({
  Terminal: 'terminal', 'VS Code': 'code', Browser: 'globe', Files: 'folder', Spotify: 'music',
  Discord: 'message-circle', Snip: 'scissors', 'Task Manager': 'activity', Mute: 'volume-x',
  'Screen Off': 'monitor', Lock: 'lock', Settings: 'sliders', Notepad: 'file-text', TextEdit: 'edit-3',
  Calculator: 'hash',
}));

export const Dock = memo(function Dock({ active, canUpdate }) {
  const { mode, colors, styles } = useTheme();
  const local = viewStyles[mode];
  const connection = useFeed('/connection', active, 2500, canUpdate);
  const { contentWidth, fontScale, landscape } = useDeckLayout();
  const [pending, setPending] = useState('');
  const [message, setMessage] = useState(null);
  const shortcuts = connection.data?.shortcuts || [];
  const rowCount = Math.min(3, shortcuts.length);
  const columns = Math.max(1, Math.ceil(shortcuts.length / 3));
  const gridWidth = Math.min(880, Math.max(0, contentWidth - 40));
  const tileWidth = (gridWidth - (columns - 1) * 8) / columns;
  const compact = landscape && fontScale <= 1.15;
  const rows = Array.from({ length: rowCount }, (_, index) => shortcuts.slice(
    Math.ceil(index * shortcuts.length / rowCount),
    Math.ceil((index + 1) * shortcuts.length / rowCount),
  ));
  const connectionLabel = connection.error ? 'Desktop disconnected' : connection.data ? 'Desktop connected' : 'Connecting to desktop';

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
    <ScrollView style={local.fill} contentContainerStyle={[styles.content, local.column, compact && local.compactContent]}>
      <View style={[local.dockHeader, compact && local.dockHeaderLandscape]}>
        <Text accessibilityRole="header" style={[styles.heading, compact && local.compactHeading]}>
          App Dock
        </Text>
        <View style={local.connection}>
          <View style={[local.statusDot, {
            backgroundColor: connection.error ? colors.danger : connection.data ? colors.success : colors.muted,
          }]} />
          <Text accessibilityLiveRegion="polite" style={local.dockStatus}>{connectionLabel}</Text>
        </View>
      </View>
      <Message error>{connection.error}</Message>
      {connection.data && !shortcuts.length && <Message>No desktop shortcuts available.</Message>}
      <View style={local.dockGrid}>
        {rows.map((row, index) => (
          <View key={index} style={local.dockRow}>
            {row.map(({ label, available }, column) => (
              <Pressable key={label} accessibilityRole="button" accessibilityLabel={label}
                accessibilityState={{ disabled: !available || Boolean(pending), busy: label === pending }}
                disabled={!available || Boolean(pending)} onPress={() => open(label)}
                android_ripple={{ color: colors.ripple, foreground: true }}
                style={({ pressed, focused }) => [local.shortcut, compact && local.shortcutCompact, { width: tileWidth },
                  !available && local.shortcutDisabled, (pressed || focused) && local.shortcutPressed]}>
                <Icon name={shortcutIcons.get(label) || 'grid'} size={36}
                  color={(index + column) % 2 === 0 ? colors.signal : colors.muted} />
                <Text style={[local.shortcutLabel, compact && local.shortcutLabelCompact]}>
                  {label === pending ? label + '…' : label}
                </Text>
              </Pressable>
            ))}
          </View>
        ))}
      </View>
      <Message error={message?.error}>{message?.text}</Message>
    </ScrollView>
  );
});

const rate = n => n >= 1e6 ? units(n, ' MB/s', 1e6, 1) : units(n, ' kB/s', 1000, 1);
const memory = n => n >= 1e9 ? units(n, ' GB', 1e9, 1) : units(n, ' MB', 1e6, n < 1e7 ? 1 : 0);

function processMemory(n, partial) {
  if (!Number.isFinite(n)) return '—';
  if (n === 0 && !partial) return 'N/A';
  if (n < 1000) return (partial ? '≥' : '') + n + (n === 1 ? ' byte' : ' bytes');
  const suffixes = [' kB', ' MB', ' GB', ' TB', ' PB'];
  let index = 0;
  while (index < suffixes.length - 1 && n >= 1000 ** (index + 2)) index++;
  const scale = 1000 ** (index + 1);
  return partial ? '≥' + units(Math.floor(n * 10 / scale) / 10, suffixes[index], 1, 1)
    : units(n, suffixes[index], scale, 1);
}

function Metric({ title, icon, value, detail, samples = [], max, bars, stack }) {
  const { mode, colors, styles } = useTheme();
  const local = viewStyles[mode];
  const scale = max || Math.max(1, ...samples);
  const [, number, suffix] = value.match(/^(\d+(?:\.\d+)?)(.*)$/) || [];
  const description = detail.filter(Boolean).join(' · ');
  return (
    <View style={[local.metric, stack && local.metricStack]}>
      <View style={local.metricHeader}>
        <Icon name={icon} size={24} color={colors.signal} />
        <Text style={styles.caption}>{title}</Text>
      </View>
      <View style={local.metricMain}>
        <View style={local.metricReading} accessible accessibilityLabel={value === '—' ? 'Awaiting reading' : value}>
          <Text style={[local.metricValue, !number && local.emptyMetricValue]}
            adjustsFontSizeToFit numberOfLines={1} minimumFontScale={0.65}>{number || value}</Text>
          {suffix ? <Text style={local.metricUnit} numberOfLines={1}>{suffix.trim()}</Text> : null}
        </View>
        <View style={local.metricPlot} importantForAccessibility="no-hide-descendants">
          <DotHistory samples={samples} max={scale} bars={bars} />
        </View>
      </View>
      {description || value === '—' ? <Text style={local.metricDetail}>{description || 'Awaiting reading'}</Text> : null}
    </View>
  );
}

export const Metrics = memo(function Metrics({ active, canUpdate }) {
  const { mode, styles } = useTheme();
  const local = viewStyles[mode];
  const { data, error } = useFeed('/metrics', active, 1000, canUpdate);
  const [history, setHistory] = useState({});
  const m = data || {};
  const memoryLoad = Number.isFinite(m.memoryUsed) && Number.isFinite(m.memoryTotal) && m.memoryTotal > 0
    ? 100 * m.memoryUsed / m.memoryTotal : null;

  useEffect(() => {
    if (!data) return;
    const samples = { cpu: data.cpu, gpu: data.gpu, memory: memoryLoad, net: data.download };
    setHistory(previous => Object.fromEntries(Object.entries(samples).map(([key, value]) => [
      key, Number.isFinite(value) ? [...(previous[key] || []).slice(-39), value] : [],
    ])));
  }, [data, memoryLoad]);

  const { contentWidth, fontScale } = useDeckLayout();
  const stack = contentWidth < 440 || fontScale >= 1.35;
  return (
    <ScrollView style={local.fill} contentContainerStyle={[styles.content, local.column, local.compactContent]}>
      <Text accessibilityRole="header" style={[styles.heading, local.compactHeading]}>PC Metrics</Text>
      <Message error>{error}</Message>
      <View style={[local.metricsGrid, stack && local.metricsStack]}>
        <Metric stack={stack} title="CPU load" icon="cpu" value={units(m.cpu, '%')} bars
          detail={[m.cpuTemp != null && units(m.cpuTemp, ' °C', 1000), m.cpuWatts != null && units(m.cpuWatts, ' W', 1, 1)]}
          samples={history.cpu || []} max={100} />
        <Metric stack={stack} title="GPU" icon="layers" value={units(m.gpu, '%')}
          detail={[m.gpuAwake && 'Awake', m.gpuMHz != null && units(m.gpuMHz, ' MHz'),
            m.gpuTemp != null && units(m.gpuTemp, ' °C', 1000), m.gpuWatts != null && units(m.gpuWatts, ' W', 1, 1)]}
          samples={history.gpu || []} max={100} />
        <Metric stack={stack} title="Memory" icon="server" value={units(memoryLoad, '%')} bars
          detail={[Number.isFinite(m.memoryUsed) && memory(m.memoryUsed) + ' used',
            Number.isFinite(m.memoryTotal) && memory(m.memoryTotal) + ' total']}
          samples={history.memory || []} max={100} />
        <Metric stack={stack} title="Download" icon="wifi" value={rate(m.download)}
          detail={[m.upload != null && 'Upload ' + rate(m.upload)]} samples={history.net || []} />
      </View>
    </ScrollView>
  );
});

const processGridPadding = 20;
const compareProcessNames = new Intl.Collator().compare;

function rankProcesses(groups, metric, columns) {
  const ranked = [...groups].sort((a, b) =>
    (b[metric] ?? -1) - (a[metric] ?? -1) || compareProcessNames(a.name, b.name));
  const rows = [];
  for (let index = 0; index < ranked.length; index += columns) {
    // Keep list rows anchored to rank slots when the processes inside them move.
    rows.push({ rank: String(index), groups: ranked.slice(index, index + columns) });
  }
  return { rows, peak: ranked[0]?.[metric] || 1 };
}

const ProcessTile = memo(function ProcessTile({ name, count, cpu, ram, usage, compact, onOpen }) {
  const { mode, colors } = useTheme();
  const local = viewStyles[mode];
  return (
    <Pressable accessibilityRole="button"
      accessibilityLabel={`${name}, ${count} ${count === 1 ? 'process' : 'processes'}, CPU ${cpu}, memory ${ram}`}
      style={({ pressed }) => [local.processTile, pressed && local.processTilePressed]}
      onPress={() => onOpen(name)}>
      <View style={local.processIdentity}>
        <Text numberOfLines={1} style={local.processName}>
          {name}{count > 1 && (!compact || name.length <= 5) && <Text style={local.processCount}>  ×{count}</Text>}
        </Text>
        <DotMeter value={usage} color={colors.muted} />
      </View>
      <View style={local.processStats}>
        <Text style={local.processCPU}>{cpu}</Text>
        <Text style={local.processRAM}>{ram}</Text>
      </View>
    </Pressable>
  );
});

function ProcessSort({ label, selected, disabled = false, onPress }) {
  const { mode } = useTheme();
  const local = viewStyles[mode];
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={'Sort by ' + label}
      accessibilityState={{ selected, disabled }} disabled={disabled} onPress={onPress}
      style={({ pressed }) => [local.sortButton, selected && local.sortButtonSelected,
        disabled ? { opacity: 0.45 } : pressed && { opacity: 0.72 }]}>
      <Text style={[local.sortLabel, selected && local.sortLabelSelected]}>{label}</Text>
    </Pressable>
  );
}

export const Processes = memo(function Processes({ active, canUpdate, canOpen, reduceMotion }) {
  const { mode, styles } = useTheme();
  const local = viewStyles[mode];
  const processList = useRef(null);
  const refreshAfter = useRef(0);
  const canRefresh = useCallback(() => canUpdate() && performance.now() >= refreshAfter.current, [canUpdate]);
  const deferRefresh = useCallback(() => { refreshAfter.current = performance.now() + 200; }, []);
  const { data, error, refresh } = useFeed('/processes', active, 2000, canRefresh);
  const [sort, setSort] = useState('cpu');
  const [selected, setSelected] = useState('');
  const [status, setStatus] = useState(null);
  const [ending, setEnding] = useState(false);
  const { contentWidth, fontScale } = useDeckLayout();
  const columns = contentWidth >= 540 && fontScale < 1.4 ? 2 : 1;
  const compact = contentWidth / columns < 300;
  const hasCurrentRam = data?.ramMetric === 'resident-minus-shared';
  const activeSort = hasCurrentRam ? sort : 'cpu';
  const formatRam = useCallback(({ ram, ramComplete }) =>
    processMemory(hasCurrentRam ? ram : null, ramComplete === false), [hasCurrentRam]);
  const rankings = useMemo(() => {
    const groups = data?.groups || [];
    return { cpu: rankProcesses(groups, 'cpu', columns), ram: rankProcesses(groups, 'ram', columns) };
  }, [data, columns]);
  const { rows, peak } = rankings[activeSort];
  const group = data?.groups.find(item => item.name === selected);
  const eligible = group?.members.filter(row => row.endable) || [];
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
          cpu={units(group.cpu, '%', 1, 1)} ram={formatRam(group)}
          usage={Math.round(100 * (group[activeSort] || 0) / peak)} compact={compact} onOpen={openGroup} />
      ))}
      {item.groups.length < columns && <View style={local.fill} />}
    </View>
  ), [columns, compact, openGroup, peak, activeSort, formatRam, local]);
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
    <View style={local.fill}>
      <View style={local.processToolbar}>
        <View style={local.processHeading}>
          <Text accessibilityRole="header" style={styles.heading}>Processes</Text>
          <Text style={local.processSummary}>
            {error ? 'Readings unavailable' : summary}
          </Text>
          {data && !hasCurrentRam && <Text style={local.processSummary}>Restart the desktop bridge for RAM readings.</Text>}
        </View>
        <View style={local.sortGroup}>
          <ProcessSort label="CPU" selected={activeSort === 'cpu'} onPress={() => changeSort('cpu')} />
          <ProcessSort label="RAM" selected={activeSort === 'ram'} disabled={!hasCurrentRam} onPress={() => changeSort('ram')} />
        </View>
      </View>
      <FlatList ref={processList} data={rows} keyExtractor={item => item.rank}
        contentContainerStyle={local.processGrid}
        windowSize={7} onScrollBeginDrag={deferRefresh} onScroll={deferRefresh} scrollEventThrottle={64}
        renderItem={renderRow} />
      <Modal visible={active && Boolean(selected)} statusBarTranslucent navigationBarTranslucent
        animationType={reduceMotion ? 'none' : 'fade'} onRequestClose={() => { if (!ending) setSelected(''); }}>
        <SafeAreaView style={styles.app}>
          <View style={styles.frame}>
            <View style={styles.content}>
              <View style={styles.split}>
                <Text accessibilityRole="header" style={[styles.heading, { flex: 1 }]}>{selected}</Text>
                <Button label="Close process details" icon="x" iconOnly disabled={ending} onPress={() => setSelected('')} />
              </View>
              <Message error={Boolean(error)}>
                {error || (group
                  ? `${group.members.length} processes · Group RAM ${formatRam(group)}`
                  : 'Process group exited.')}
              </Message>
              <View style={styles.row}>
                <Button label={'End all eligible (' + eligible.length + ')'} icon="stop-circle" danger
                  disabled={ending || !eligible.length} onPress={() => confirm(eligible, true)} />
              </View>
              <Message error={status?.error}>{ending ? 'Sending end request…' : status?.text}</Message>
            </View>
            <FlatList data={group?.members || []} keyExtractor={row => row.pid + ':' + row.start}
              contentContainerStyle={local.list}
              renderItem={({ item }) => (
                <View style={[styles.card, styles.split]}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.label} numberOfLines={contentWidth < 450 ? 2 : 1}>{item.name}</Text>
                    <Text style={styles.muted}>PID {item.pid} · {units(item.cpu, '%', 1, 1)} CPU · {formatRam(item)} RAM</Text>
                  </View>
                  <Button label="End" icon="stop-circle" danger disabled={ending || !item.endable}
                    onPress={() => confirm([item], false)} />
                </View>
              )} />
          </View>
        </SafeAreaView>
      </Modal>
    </View>
  );
});

function makeViewStyles({ colors, styles }) {
  return StyleSheet.create({
    fill: { flex: 1 },
    column: { width: '100%', maxWidth: 920, alignSelf: 'center' },
    compactContent: { paddingVertical: 12, gap: 12 },
    compactHeading: { fontSize: 32, lineHeight: 36, letterSpacing: -1.2 },
    dockHeader: { gap: 8, paddingTop: 12, paddingBottom: 12 },
    dockHeaderLandscape: { ...styles.split, flexWrap: 'wrap', paddingTop: 0, paddingBottom: 4 },
    dockStatus: { ...styles.caption, fontFamily: fonts.body, letterSpacing: 0.45 },
    connection: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    dockGrid: { gap: 8 },
    dockRow: { flexDirection: 'row', gap: 8 },
    shortcut: { ...styles.card, minHeight: 84, alignItems: 'center', justifyContent: 'center', gap: 6,
      padding: 10, overflow: 'hidden' },
    shortcutCompact: { minHeight: 78, padding: 8, gap: 4 },
    shortcutLabel: { ...styles.label, fontFamily: fonts.body, fontSize: 15, textAlign: 'center' },
    shortcutLabelCompact: { fontSize: 14 },
    shortcutDisabled: { opacity: 0.48 },
    shortcutPressed: { borderColor: colors.outline, backgroundColor: colors.panelRaised },
    statusDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.muted },
    metricsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
    metricsStack: { alignItems: 'stretch', flexDirection: 'column' },
    metric: { ...styles.card, width: '46%', flexGrow: 1, minWidth: 0, minHeight: 126, gap: 5, padding: 12 },
    metricStack: { width: '100%', flexGrow: 0 },
    metricHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    metricMain: { flexDirection: 'row', alignItems: 'center', minHeight: 58, gap: 8 },
    metricReading: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'baseline', gap: 5 },
    metricValue: { color: colors.text, fontFamily: fonts.display, fontSize: 40, flexShrink: 1,
      letterSpacing: -1, includeFontPadding: false },
    emptyMetricValue: { fontFamily: fonts.mono, fontSize: 22 },
    metricUnit: { ...styles.caption, letterSpacing: 0 },
    metricDetail: { ...styles.muted, fontSize: 13 },
    metricPlot: { width: '42%', height: 58 },
    list: { paddingHorizontal: 20, paddingBottom: 20, gap: 8 },
    processToolbar: { ...styles.split, flexWrap: 'wrap', padding: processGridPadding },
    processHeading: { flexGrow: 1, flexShrink: 1, gap: 4 },
    processSummary: { ...styles.muted, fontSize: 14 },
    sortGroup: { flexDirection: 'row', gap: 4, alignSelf: 'flex-start' },
    sortButton: { minHeight: 48, minWidth: 48, alignItems: 'center', justifyContent: 'center',
      paddingHorizontal: 8, borderRadius: 6, borderWidth: 1, borderColor: colors.outline },
    sortButtonSelected: { backgroundColor: colors.panelRaised, borderColor: colors.signal },
    sortLabel: { ...styles.caption, color: colors.text },
    sortLabelSelected: { color: colors.signal },
    processGrid: { paddingHorizontal: processGridPadding, paddingBottom: 28, gap: 6 },
    processGridRow: { flexDirection: 'row', gap: 12 },
    processTile: { ...styles.card, flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56,
      paddingHorizontal: 10, paddingVertical: 8, overflow: 'hidden' },
    processTilePressed: { backgroundColor: colors.panelRaised },
    processIdentity: { flex: 1, minWidth: 0, gap: 6 },
    processName: { ...styles.label, includeFontPadding: false },
    processCount: { ...styles.caption },
    processStats: { minWidth: 56, alignItems: 'flex-end', gap: 2 },
    processCPU: { ...styles.readout, fontSize: 13, includeFontPadding: false },
    processRAM: { ...styles.caption, includeFontPadding: false },
  });
}

const viewStyles = { dark: makeViewStyles(themes.dark), light: makeViewStyles(themes.light) };
