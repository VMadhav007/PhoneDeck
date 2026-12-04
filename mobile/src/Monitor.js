import React, { memo, useCallback, useEffect, useRef, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import Slider from '@react-native-community/slider';
import { DotTexture } from './Indicators';
import PixelLoader from './PixelLoader';
import { PixelPressable, PixelView } from './PixelBorder';
import { send, useFeed } from './bridge';
import { fonts, Icon, PixelUnderline, ThemeContext, themes, units, useDeckLayout, useTheme } from './ui';

const modeRows = [
  [['standard', 'Standard', 'display-spark'], ['fps1', 'FPS1', 'crosshair'],
    ['fps2', 'FPS2', 'target-lock'], ['racing', 'Racing', 'checkered-flag']],
  [['rts', 'RTS', 'chess-rook'], ['game1', 'Game 1', 'arcade-ship'],
    ['game2', 'Game 2', 'gamepad'], ['custom', 'Custom FPS2', 'calibration']],
];
const singleModeRow = [modeRows.flat()];

export default memo(function Monitor({ active, canUpdate, setSwipeEnabled, reduceMotion }) {
  const { styles: pageStyles } = useTheme();
  const { colors, styles } = themes.dark;
  const { contentWidth, fontScale, height } = useDeckLayout();
  const inlineReadings = contentWidth >= 560 && fontScale <= 1.3;
  const compact = height < 360 || (height < 410 && !inlineReadings);
  const short = height < 300;
  const rows = short && contentWidth >= 620 && fontScale <= 1.25 ? singleModeRow : modeRows;
  const pending = useRef(false);
  const [busy, setBusy] = useState(null);
  const [preview, setPreview] = useState(null);
  const [updated, setUpdated] = useState(null);
  const [error, setError] = useState('');
  const { data, error: feedError, refresh } = useFeed(
    '/monitor', active && !busy && preview === null, 3500, canUpdate,
  );
  const monitor = feedError ? null : updated || data;
  const mode = monitor?.mode;
  const maximum = monitor?.maximum || 100;
  const brightness = monitor?.brightness;
  const brightnessEnabled = Boolean(active && monitor?.brightnessEnabled && !busy);
  const profilesEnabled = Boolean(active && monitor && !busy && preview === null);
  const shownBrightness = preview ?? brightness;
  const locked = monitor && mode !== 'standard' && mode !== 'custom';
  const problem = !busy && (error || feedError);
  const status = problem || (mode === 'unknown' ? 'Unknown game mode' : '');
  const loadingLabel = busy || (!monitor && !problem ? 'Reading monitor…' : '');
  const showLoader = active && Boolean(loadingLabel);
  const releaseSlider = useCallback(() => {
    setSwipeEnabled(true);
    setPreview(null);
  }, [setSwipeEnabled]);

  useEffect(() => setUpdated(null), [data, feedError]);
  useEffect(() => {
    if (!active) releaseSlider();
  }, [active, releaseSlider]);

  async function command(action, value, label) {
    if (pending.current || !active || !canUpdate()) return;
    pending.current = true;
    setBusy(label);
    setError('');
    try {
      setUpdated(await send('/monitor', [['action', action], ['value', value]]));
    } catch (failure) {
      setUpdated(null);
      setError(failure.message);
    } finally {
      pending.current = false;
      setBusy(null);
      refresh();
    }
  }

  return (
    <View style={local.page}>
      <View style={[styles.frame, styles.content, local.content, compact && local.compactContent,
        short && local.shortContent]}
        pointerEvents={showLoader ? 'none' : 'auto'}
        importantForAccessibility={showLoader ? 'no-hide-descendants' : 'auto'}>
        <View style={styles.split}>
          <Text accessibilityRole="header" style={[pageStyles.heading, local.heading]}>Monitor</Text>
          <View style={local.headerSide}>
            {!!status && (
              <Text accessibilityLiveRegion="polite" numberOfLines={2}
                accessibilityRole={problem ? 'button' : undefined}
                accessibilityHint={problem ? 'Show the full error' : undefined}
                onPress={problem ? () => Alert.alert('Monitor', problem) : undefined}
                style={[problem ? pageStyles.error : pageStyles.caption, local.status]}>
                {status}
              </Text>
            )}
          </View>
        </View>
        <ThemeContext.Provider value={themes.dark}>
          <View style={local.modeGrid}>
            {rows.map(row => (
              <View key={row[0][0]} style={local.modeRow}>
                {row.map(([id, label, icon]) => {
                  const selected = mode === id;
                  const color = !profilesEnabled && !showLoader ? colors.outline : selected ? colors.signal : colors.muted;
                  return (
                    <PixelPressable key={id} accessibilityRole="button" accessibilityLabel={label}
                      accessibilityState={{ selected, disabled: !profilesEnabled }}
                      disabled={!profilesEnabled}
                      style={({ pressed, focused }) => [styles.dockTile, compact && local.compactTile,
                        local.modeTile, (pressed || focused) && styles.dockTilePressed]}
                      onPress={() => {
                        if (!selected || id === 'standard') command('mode', id, 'Applying ' + label + '…');
                      }}>
                      <DotTexture id={`monitor-dots-${id}`} />
                      <Icon name={icon} size={compact ? 22 : 36} color={color} />
                      <Text numberOfLines={2}
                        style={[styles.dockTileLabel, compact && styles.dockTileLabelCompact, { color }]}>
                        {label}
                      </Text>
                      {selected && <PixelUnderline style={local.modeIndicator} />}
                    </PixelPressable>
                  );
                })}
              </View>
            ))}
          </View>
          <PixelView style={[styles.card, local.brightnessCard, inlineReadings && local.brightnessInline]}>
            <DotTexture id="monitor-dots-brightness" />
            <View style={[styles.split, inlineReadings && local.brightnessControl]}>
              <View style={local.brightnessHeading}>
                <View style={local.brightnessLabel}>
                  <Icon name="sun" size={18} color={colors.signal} />
                  <Text accessibilityRole="header" style={[styles.caption, local.cardTitle]}>Brightness</Text>
                </View>
                {monitor && !monitor.brightnessEnabled && (
                  <Text style={styles.caption}>{locked ? 'Locked' : 'Unavailable'}</Text>
                )}
              </View>
              <View style={[local.sliderArea, !brightnessEnabled && !showLoader && local.disabled]}
                onTouchStart={brightnessEnabled ? () => setSwipeEnabled(false) : undefined}
                onTouchEnd={() => setSwipeEnabled(true)} onTouchCancel={releaseSlider}>
                <Slider accessibilityLabel="Monitor brightness"
                  accessibilityHint={locked ? 'Select Standard or Custom FPS2 to adjust brightness' : undefined}
                  disabled={!brightnessEnabled}
                  value={brightness ?? 0} minimumValue={0} maximumValue={maximum} step={1}
                  minimumTrackTintColor={colors.signal} maximumTrackTintColor={colors.outline}
                  thumbTintColor={brightnessEnabled ? colors.signal : colors.muted}
                  onSlidingStart={setPreview} onValueChange={value => {
                    setPreview(current => current === null ? null : value);
                  }} onSlidingComplete={value => {
                    releaseSlider();
                    if (brightnessEnabled && value !== brightness) {
                      command('brightness', value, 'Setting brightness…');
                    }
                  }} style={[local.slider, compact && local.compactSlider]} />
              </View>
              <Text style={[styles.readout, local.value]} adjustsFontSizeToFit numberOfLines={1} minimumFontScale={0.75}>
                {units(shownBrightness, '%', maximum / 100)}
              </Text>
            </View>
            {monitor && (
              <View style={[styles.row, local.readings, inlineReadings && local.readingsInline]}>
                <Text style={styles.caption}>Contrast {monitor.contrast ?? '—'}</Text>
                <Text style={styles.caption}>Gamma {monitor.gamma ?? '—'}</Text>
              </View>
            )}
          </PixelView>
        </ThemeContext.Provider>
      </View>
      {showLoader && (
        <View style={local.loaderOverlay} accessible accessibilityRole="progressbar"
          accessibilityLabel={loadingLabel} accessibilityState={{ busy: true }} accessibilityLiveRegion="polite">
          <PixelLoader reduceMotion={reduceMotion} />
        </View>
      )}
    </View>
  );
});

const local = StyleSheet.create({
  page: { width: '100%', height: '100%' },
  content: { maxWidth: 920, paddingTop: 12, paddingBottom: 60, gap: 8 },
  compactContent: { paddingHorizontal: 12 },
  shortContent: { paddingTop: 4, gap: 6 },
  headerSide: { flex: 1, minWidth: 0 },
  heading: { fontSize: 32, lineHeight: 36 },
  status: { textAlign: 'right', fontSize: 13 },
  modeGrid: { gap: 8 },
  modeRow: { flexDirection: 'row', gap: 8 },
  modeTile: { backgroundColor: themes.dark.colors.background, flex: 1, minWidth: 0, paddingHorizontal: 4 },
  compactTile: { minHeight: 54, paddingTop: 4, paddingBottom: 8, gap: 2 },
  modeIndicator: { position: 'absolute', bottom: 2, left: 0, right: 0 },
  brightnessCard: { backgroundColor: themes.dark.colors.background, marginTop: 'auto', paddingHorizontal: 12, paddingVertical: 5, gap: 4 },
  brightnessInline: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  brightnessControl: { flex: 1, minWidth: 0 },
  brightnessHeading: { gap: 2 },
  brightnessLabel: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  cardTitle: { fontFamily: fonts.display },
  value: { fontFamily: fonts.display, fontSize: 24, includeFontPadding: false },
  loaderOverlay: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.32)' },
  slider: { height: 48 },
  compactSlider: { height: 44 },
  sliderArea: { flex: 1, minWidth: 0 },
  disabled: { opacity: 0.48 },
  readings: { justifyContent: 'flex-end' },
  readingsInline: { flexDirection: 'column', alignItems: 'flex-start', gap: 4 },
});
