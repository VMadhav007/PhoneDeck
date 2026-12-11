import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, FlatList, Modal, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AndroidHaptics, ImpactFeedbackStyle, impactAsync, performAndroidHapticsAsync } from 'expo-haptics';
import { send, useFeed } from './bridge';
import DevicePicker from './DevicePicker';
import { DotHistory, DotMeter, DotTexture } from './Indicators';
import { PixelPressable, PixelView } from './PixelBorder';
import PixelLoader from './PixelLoader';
import { Button, fonts, Icon, Message, PixelUnderline, themes, units, useDeckLayout, useTheme } from './ui';

const shortcutIcons = new Map(Object.entries({
  Terminal: 'terminal', 'VS Code': 'code', Browser: 'globe', Files: 'folder', Spotify: 'music',
  Discord: 'message-circle', Snip: 'scissors', 'Task Manager': 'activity', Mute: 'volume-x',
  'Screen Off': 'monitor', Lock: 'lock', Settings: 'sliders', Notepad: 'file-text', TextEdit: 'edit-3',
  Calculator: 'hash', 'Wi-Fi': 'wifi', Bluetooth: 'bluetooth', Crunchyroll: 'crunchyroll', JioHotstar: 'hotstar',
}));

const shortcutAccents = new Map([
  ['Spotify', 'spotify'], ['Crunchyroll', 'crunchyroll'],
]);

const dockDisplay = themes.dark.colors;
const dockVisibleRows = 3;
const dockGap = 8;
const dockSideInset = 14;

export const Dock = memo(function Dock({ active, canUpdate, reduceMotion }) {
  const { mode, colors, styles } = useTheme();
  const local = viewStyles[mode];
  const connection = useFeed('/connection?radios=1', active, 2500, canUpdate, { skipUnchanged: true });
  const { contentWidth, fontScale, landscape } = useDeckLayout();
  const [viewportHeight, setViewportHeight] = useState(0);
  const launching = useRef(false);
  const [pending, setPending] = useState('');
  const [message, setMessage] = useState(null);
  const [devicePicker, setDevicePicker] = useState(null);
  const shortcuts = connection.data?.shortcuts || [];
  const gridWidth = Math.max(0, Math.min(920, contentWidth) - 2 * dockSideInset);
  const columns = contentWidth >= 520 ? 4 : contentWidth >= 360 ? 3 : 2;
  const tileWidth = (gridWidth - (columns - 1) * dockGap) / columns;
  const compact = landscape && fontScale <= 1.15;
  const rows = Array.from({ length: Math.ceil(shortcuts.length / columns) }, (_, index) =>
    shortcuts.slice(index * columns, (index + 1) * columns));
  const rowHeight = viewportHeight
    ? Math.max(36, Math.floor((viewportHeight - (dockVisibleRows - 1) * dockGap) / dockVisibleRows))
    : 78;
  const rowStride = rowHeight + dockGap;
  const bottomInset = Math.max(0, viewportHeight - dockVisibleRows * rowHeight - (dockVisibleRows - 1) * dockGap);
  const connectionLabel = connection.error ? 'Desktop disconnected' : connection.data ? 'Desktop connected' : 'Connecting to desktop';
  const feedback = connection.error || message?.text || (connection.data && !shortcuts.length
    ? 'No desktop shortcuts available.' : connectionLabel);
  const feedbackError = Boolean(connection.error || message?.error);

  useEffect(() => {
    if (!active) setDevicePicker(null);
  }, [active]);

  async function launch(label, action = 'open') {
    if (!active || !canUpdate() || launching.current) return;
    launching.current = true;
    setPending(label);
    setMessage(null);
    try {
      const result = await send('/launch', [['app', label], ['action', action]]);
      setMessage({ text: result.message });
      if (typeof result.enabled === 'boolean') connection.refresh();
    } catch (error) {
      setMessage({ text: error.message, error: true });
    } finally {
      launching.current = false;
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

  function openOptions(label, picker, settingsAvailable, longPress = false) {
    if (!active || !canUpdate()) return;
    if (longPress && (picker === 'wifi' || picker === 'bluetooth')) {
      const feedback = Platform.OS === 'android'
        ? performAndroidHapticsAsync(AndroidHaptics.Long_Press)
        : impactAsync(ImpactFeedbackStyle.Medium);
      feedback.catch(() => {});
    }
    if (picker) setDevicePicker({ label, kind: picker, settingsAvailable });
    else launch(label, 'settings');
  }

  return (
    <View style={[styles.frame, styles.content, local.column, local.dockContent]}>
      <View style={local.connection}>
        <View style={[local.statusDot, {
          backgroundColor: feedbackError ? colors.danger : connection.data ? colors.success : colors.muted,
        }]} />
        <Text accessibilityLiveRegion="polite" numberOfLines={1}
          style={[local.dockStatus, feedbackError && local.dockError]}>{feedback}</Text>
      </View>
      <ScrollView style={local.dockViewport}
        onLayout={({ nativeEvent: { layout: { height } } }) => setViewportHeight(height)}
        contentContainerStyle={[local.dockGrid, { paddingBottom: bottomInset }]}
        scrollEnabled={rows.length > dockVisibleRows}
        showsVerticalScrollIndicator={rows.length > dockVisibleRows}
        snapToInterval={rowStride} disableIntervalMomentum decelerationRate="fast" overScrollMode="never">
        {rows.map((row, index) => (
          <View key={row[0].label} style={local.dockRow}>
            {row.map(({ label, available, settingsAvailable, picker, enabled }, column) => {
              const hasOptions = Boolean(picker || settingsAvailable);
              const disabled = (!available && !hasOptions) || Boolean(pending);
              const radioStateKnown = typeof enabled === 'boolean';
              const accented = label !== 'JioHotstar' && !radioStateKnown && (index + column) % 2 === 0;
              const iconColor = enabled ? colors.ink : accented ? dockDisplay.signal : dockDisplay.muted;
              const brandColor = dockDisplay[shortcutAccents.get(label)];
              return (
                <PixelPressable key={label} accessibilityRole={radioStateKnown ? 'togglebutton' : 'button'}
                  accessibilityLabel={label}
                  accessibilityHint={picker ? 'Long press to choose a desktop device' :
                    settingsAvailable ? 'Long press to open desktop settings' : undefined}
                  accessibilityActions={hasOptions ? [{ name: 'options', label: 'Open options' }] : undefined}
                  onAccessibilityAction={hasOptions ? ({ nativeEvent: { actionName } }) => {
                    if (actionName === 'options') openOptions(label, picker, settingsAvailable);
                  } : undefined}
                  accessibilityState={{ disabled, busy: label === pending, checked: radioStateKnown ? enabled : undefined }}
                  disabled={disabled} onPress={available ? () => open(label) : undefined}
                  onLongPress={hasOptions ? () => openOptions(label, picker, settingsAvailable, true) : undefined}
                  style={({ pressed, focused }) => [styles.dockTile, local.dockShortcut, {
                    width: tileWidth, height: rowHeight,
                  }, (pressed || focused) && local.dockShortcutPressed, enabled && local.dockRadioOn]}>
                  <DotTexture color={enabled ? colors.ink + '40' : dockDisplay.panelRaised} />
                  <Icon name={shortcutIcons.get(label) || 'grid'} size={Math.min(38, Math.max(14, rowHeight - 36))}
                    color={!available && !hasOptions ? dockDisplay.outline : brandColor ?? iconColor} />
                  <Text numberOfLines={1}
                    style={[styles.dockTileLabel, (compact || tileWidth < 96) && styles.dockTileLabelCompact,
                      local.dockShortcutLabel, !available && !hasOptions && local.shortcutDisabled,
                      enabled && local.dockRadioOnLabel]}>
                    {label === pending ? label + '…' : label}
                  </Text>
                </PixelPressable>
              );
            })}
          </View>
        ))}
      </ScrollView>
      {active && devicePicker && (
        <DevicePicker key={devicePicker.kind} kind={devicePicker.kind} reduceMotion={reduceMotion}
          onClose={() => setDevicePicker(null)}
          onOpenSettings={devicePicker.settingsAvailable ? () => {
            setDevicePicker(null);
            launch(devicePicker.label, 'settings');
          } : undefined} />
      )}
    </View>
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
  const { height, fontScale } = useDeckLayout();
  const compact = height < 300 && fontScale <= 1.2;
  const local = viewStyles[mode];
  const scale = max || Math.max(1, ...samples);
  const [, number, suffix] = value.match(/^(\d+(?:\.\d+)?)(.*)$/) || [];
  const description = detail.filter(Boolean).join(' · ');
  return (
    <PixelView style={[local.metric, compact && local.metricCompact, stack && local.metricStack]}>
      <View style={local.metricHeader}>
        <Icon name={icon} size={compact ? 18 : 24} color={colors.signal} />
        <Text accessibilityRole="header" style={[styles.caption, local.metricHeading]}>{title}</Text>
      </View>
      <View style={[local.metricMain, compact && local.metricMainCompact]}>
        <View style={local.metricReading} accessible accessibilityLabel={value === '—' ? 'Awaiting reading' : value}>
          <Text style={[local.metricValue, compact && local.metricValueCompact, !number && local.emptyMetricValue]}
            adjustsFontSizeToFit numberOfLines={1} minimumFontScale={0.65}>{number || value}</Text>
          {suffix ? <Text style={local.metricUnit} numberOfLines={1}>{suffix.trim()}</Text> : null}
        </View>
        <View style={[local.metricPlot, compact && local.metricMainCompact]} importantForAccessibility="no-hide-descendants">
          <DotHistory samples={samples} max={scale} bars={bars} />
        </View>
      </View>
      {description || value === '—' ? <Text style={local.metricDetail}>{description || 'Awaiting reading'}</Text> : null}
    </PixelView>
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

  // Commit the new reading and its chart samples in the same render.
  if (data && history.reading !== data) {
    const samples = { cpu: data.cpu, gpu: data.gpu, memory: memoryLoad, net: data.download };
    const nextHistory = Object.fromEntries(Object.entries(samples).map(([key, value]) => [
      key, Number.isFinite(value) ? [...(history[key] || []).slice(-39), value] : [],
    ]));
    setHistory({ ...nextHistory, reading: data });
  }

  const { contentWidth, fontScale, height } = useDeckLayout();
  const stack = contentWidth < 440 || fontScale >= 1.35;
  const compact = height < 300 && fontScale <= 1.2;
  return (
    <ScrollView nestedScrollEnabled style={local.fill}
      contentContainerStyle={[styles.content, local.column, local.compactContent,
        local.metricsContent, compact && local.metricsContentCompact]}>
      <Message error>{error}</Message>
      <View style={[local.metricsGrid, stack && local.metricsStack]}>
        <Metric stack={stack} title="CPU load" icon="cpu" value={units(m.cpu, '%')} bars
          detail={[m.cpuTemp != null && units(m.cpuTemp, ' °C', 1000), m.cpuWatts != null && units(m.cpuWatts, ' W', 1, 1)]}
          samples={history.cpu || []} max={100} />
        <Metric stack={stack} title="GPU" icon="layers" value={units(m.gpu, '%')}
          detail={[m.gpuAwake && 'Awake', m.gpuMHz != null && units(m.gpuMHz, ' MHz'),
            m.gpuTemp != null && units(m.gpuTemp, ' °C', 1000), m.gpuWatts != null && units(m.gpuWatts, ' W', 1, 1)]}
          samples={history.gpu || []} max={100} />
        <Metric stack={stack} title="Memory" icon="server" value={units(memoryLoad, '%')}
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
const processSortTransitionMs = 200;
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

const ProcessTile = memo(function ProcessTile({ name, count, cpu, ram, usage, metric, compact, onOpen }) {
  const { mode, colors, styles } = useTheme();
  const local = viewStyles[mode];
  return (
    <PixelPressable accessibilityRole="button"
      accessibilityLabel={`${name}, ${count} ${count === 1 ? 'process' : 'processes'}, CPU ${cpu}, memory ${ram}`}
      style={({ pressed, focused }) => [styles.dockTile, local.processTile,
        (pressed || focused) && styles.dockTilePressed]}
      onPress={() => onOpen(name)}>
      <View style={local.processIdentity}>
        <Text numberOfLines={1} style={local.processName}>
          {name}{count > 1 && (!compact || name.length <= 5) && <Text style={local.processCount}>  ×{count}</Text>}
        </Text>
        <DotMeter value={usage} color={colors.signal} />
      </View>
      <View style={local.processStats}>
        <View style={local.processReading}>
          <Text style={local.processUnit}>CPU</Text>
          <Text style={[local.processValue, metric === 'cpu' && local.activeProcessValue]}>{cpu}</Text>
        </View>
        <View style={local.processReading}>
          <Text style={local.processUnit}>RAM</Text>
          <Text style={[local.processValue, metric === 'ram' && local.activeProcessValue]}>{ram}</Text>
        </View>
      </View>
    </PixelPressable>
  );
});

function ProcessSort({ label, icon, selected, disabled = false, onPress }) {
  const { mode, colors, styles } = useTheme();
  const local = viewStyles[mode];
  const color = selected ? colors.signal : colors.muted;
  return (
    <PixelPressable accessibilityRole="button" accessibilityLabel={'Sort by ' + label}
      accessibilityState={{ selected, disabled }} disabled={disabled} onPress={onPress}
      style={({ pressed, focused }) => [styles.dockTile, local.sortButton,
        (pressed || focused) && styles.dockTilePressed, disabled && local.shortcutDisabled]}>
      <Icon name={icon} size={18} color={color} />
      <Text style={[styles.dockTileLabelCompact, local.sortLabel, { color }]}>{label}</Text>
      {selected && <PixelUnderline style={local.sortIndicator} />}
    </PixelPressable>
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
  const [switchingSort, setSwitchingSort] = useState(false);
  const [selected, setSelected] = useState('');
  const [status, setStatus] = useState(null);
  const [ending, setEnding] = useState(false);
  const { contentWidth, fontScale } = useDeckLayout();
  const columns = contentWidth >= 540 && fontScale < 1.4 ? 2 : 1;
  const compact = contentWidth / columns < 300;
  const hasCurrentRam = data?.ramMetric === 'resident-minus-shared' || data?.ramMetric === 'working-set';
  const activeSort = hasCurrentRam ? sort : 'cpu';
  const formatRam = useCallback(({ ram, ramComplete }) =>
    processMemory(hasCurrentRam ? ram : null, ramComplete === false), [hasCurrentRam]);
  const { rows, peak } = useMemo(() =>
    rankProcesses(data?.groups ?? [], activeSort, columns), [data, activeSort, columns]);
  const group = selected ? data?.groups.find(item => item.name === selected) : undefined;
  const eligible = useMemo(() => group?.members.filter(row => row.endable) || [], [group]);
  useEffect(() => {
    if (!active) {
      setSelected('');
      setSwitchingSort(false);
    }
  }, [active]);
  useEffect(() => {
    if (!active || !switchingSort) return;
    const timer = setTimeout(() => setSwitchingSort(false), processSortTransitionMs);
    return () => clearTimeout(timer);
  }, [active, sort, switchingSort]);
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
          usage={Math.round(100 * (group[activeSort] || 0) / peak)} metric={activeSort}
          compact={compact} onOpen={openGroup} />
      ))}
      {item.groups.length < columns && <View style={local.fill} />}
    </View>
  ), [columns, compact, openGroup, peak, activeSort, formatRam, local]);
  const summary = data ? `Total CPU ${units(data.cpu, '%')} · ${data.count} processes · ${data.groups.length} groups` :
    'Reading processes…';

  function changeSort(metric) {
    if (!active || metric === activeSort || !canUpdate()) return;
    deferRefresh();
    processList.current?.scrollToOffset({ offset: 0, animated: false });
    setSort(metric);
    setSwitchingSort(true);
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
    <View style={[styles.frame, local.column]}>
      <View style={local.processToolbar}>
        <View style={local.processHeading}>
          <Text style={[local.processSummary, error && local.processSummaryError]}>
            {error ? 'Readings unavailable' : summary}
          </Text>
          {data && !hasCurrentRam && <Text style={local.processSummary}>Restart the desktop bridge for RAM readings.</Text>}
        </View>
        <View style={local.sortGroup}>
          <ProcessSort label="CPU" icon="cpu" selected={activeSort === 'cpu'} onPress={() => changeSort('cpu')} />
          <ProcessSort label="RAM" icon="server" selected={activeSort === 'ram'} disabled={!hasCurrentRam}
            onPress={() => changeSort('ram')} />
        </View>
      </View>
      <View style={local.fill}>
        <FlatList nestedScrollEnabled ref={processList} data={rows} keyExtractor={item => item.rank}
          contentContainerStyle={local.processGrid}
          importantForAccessibility={switchingSort ? 'no-hide-descendants' : 'auto'}
          windowSize={7} onScrollBeginDrag={deferRefresh} onScroll={deferRefresh} scrollEventThrottle={64}
          renderItem={renderRow} />
        {active && switchingSort && (
          <View style={local.processSortLoader} accessible accessibilityRole="progressbar"
            accessibilityLabel={`Sorting processes by ${activeSort.toUpperCase()}`} accessibilityState={{ busy: true }}>
            <PixelLoader reduceMotion={reduceMotion} />
          </View>
        )}
      </View>
      <Modal visible={active && Boolean(selected)} statusBarTranslucent navigationBarTranslucent
        animationType={reduceMotion ? 'none' : 'fade'} onRequestClose={() => { if (!ending) setSelected(''); }}>
        <SafeAreaView style={styles.app}>
          <View style={styles.frame}>
            <View style={styles.content}>
              <View style={styles.split}>
                <Text accessibilityRole="header" numberOfLines={2}
                  style={[styles.heading, local.compactHeading, local.fill]}>{selected}</Text>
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
                <PixelView style={[styles.card, styles.split]}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.label} numberOfLines={contentWidth < 450 ? 2 : 1}>{item.name}</Text>
                    <Text style={styles.caption}>PID {item.pid} · {units(item.cpu, '%', 1, 1)} CPU · {formatRam(item)} RAM</Text>
                  </View>
                  <Button label="End" icon="stop-circle" danger disabled={ending || !item.endable}
                    onPress={() => confirm([item], false)} />
                </PixelView>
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
    compactHeading: { fontSize: 32, lineHeight: 36 },
    metricHeading: { fontFamily: fonts.pixel },
    dockContent: { justifyContent: 'center', paddingVertical: 36, paddingHorizontal: dockSideInset, gap: 8 },
    dockStatus: { ...styles.caption, fontFamily: fonts.body, letterSpacing: 0.45, flexShrink: 1 },
    dockError: { color: colors.danger },
    connection: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: 8, minWidth: 0 },
    dockViewport: { flex: 1, maxHeight: 352 },
    dockGrid: { gap: dockGap },
    dockRow: { flexDirection: 'row', gap: dockGap },
    dockShortcut: { minHeight: 0, padding: 4, gap: 3, backgroundColor: dockDisplay.background },
    dockShortcutPressed: { backgroundColor: dockDisplay.panelRaised, borderColor: colors.outline },
    dockShortcutLabel: { color: dockDisplay.text },
    dockRadioOn: { backgroundColor: colors.signal },
    dockRadioOnLabel: { color: colors.ink },
    shortcutDisabled: { opacity: 0.48 },
    statusDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.muted },
    metricsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
    metricsStack: { alignItems: 'stretch', flexDirection: 'column' },
    metricsContent: { flexGrow: 1, justifyContent: 'center' },
    metricsContentCompact: { padding: 10, gap: 6 },
    metric: { ...styles.card, width: '46%', flexGrow: 1, minWidth: 0, minHeight: 126, gap: 5, padding: 12 },
    metricCompact: { minHeight: 94, gap: 2, padding: 8 },
    metricStack: { width: '100%', flexGrow: 0 },
    metricHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    metricMain: { flexDirection: 'row', alignItems: 'center', minHeight: 58, gap: 8 },
    metricMainCompact: { height: 38, minHeight: 38 },
    metricReading: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'baseline', gap: 5 },
    metricValue: { color: colors.text, fontFamily: fonts.display, fontSize: 40, flexShrink: 1,
      letterSpacing: -1, includeFontPadding: false },
    metricValueCompact: { fontSize: 31 },
    emptyMetricValue: { fontFamily: fonts.mono, fontSize: 22 },
    metricUnit: { ...styles.caption, letterSpacing: 0 },
    metricDetail: { ...styles.muted, fontSize: 13 },
    metricPlot: { width: '42%', height: 58 },
    list: { paddingHorizontal: 20, paddingBottom: 20, gap: 8 },
    processToolbar: { ...styles.split, flexWrap: 'wrap', paddingHorizontal: processGridPadding,
      paddingVertical: 12 },
    processHeading: { flexGrow: 1, flexShrink: 1, gap: 4 },
    processSummary: { ...styles.caption, fontFamily: fonts.body, fontSize: 13, textTransform: 'none' },
    processSummaryError: { color: colors.danger },
    sortGroup: { flexDirection: 'row', gap: 6 },
    sortButton: { minHeight: 48, minWidth: 60, paddingTop: 4, paddingBottom: 7, gap: 2 },
    sortLabel: { fontFamily: fonts.mono },
    sortIndicator: { position: 'absolute', bottom: 2, left: 0, right: 0 },
    processGrid: { paddingHorizontal: processGridPadding, paddingBottom: 12, gap: 8 },
    processSortLoader: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center',
      backgroundColor: colors.background },
    processGridRow: { flexDirection: 'row', gap: 8 },
    processTile: { flex: 1, minWidth: 0, flexDirection: 'row', gap: 12, minHeight: 60,
      paddingHorizontal: 12, paddingVertical: 8 },
    processIdentity: { flex: 1, minWidth: 0, gap: 6 },
    processName: { ...styles.label, includeFontPadding: false },
    processCount: { ...styles.caption },
    processStats: { minWidth: 86, gap: 4 },
    processReading: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 6 },
    processUnit: { ...styles.caption, fontSize: 10, includeFontPadding: false },
    processValue: { ...styles.readout, fontSize: 12, color: colors.muted, includeFontPadding: false },
    activeProcessValue: { color: colors.signal },
  });
}

const viewStyles = { dark: makeViewStyles(themes.dark), light: makeViewStyles(themes.light) };
