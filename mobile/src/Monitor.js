import React, { memo, useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Slider from '@react-native-community/slider';
import { send, useFeed } from './bridge';
import { Button, Message, units, useDeckLayout, useTheme } from './ui';

const modes = [
  ['standard', 'Standard'], ['fps1', 'FPS1'], ['fps2', 'FPS2'], ['racing', 'Racing'],
  ['rts', 'RTS'], ['game1', 'Game 1'], ['game2', 'Game 2'],
];

export default memo(function Monitor({ active, canUpdate, setSwipeEnabled }) {
  const { colors, styles } = useTheme();
  const { contentWidth, fontScale } = useDeckLayout();
  const wide = contentWidth >= 660 && fontScale <= 1.25;
  const pending = useRef(false);
  const [busy, setBusy] = useState('');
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
      setBusy('');
      refresh();
    }
  }

  return (
    <ScrollView style={styles.frame} contentContainerStyle={[styles.content, local.content]}>
      <View style={local.header}>
        <Text accessibilityRole="header" style={styles.heading}>Monitor</Text>
        <Text style={styles.muted}>Lenovo Legion R24e</Text>
      </View>
      <View style={[local.layout, wide && local.columns]}>
        <View style={[styles.card, wide && local.profilesColumn]}>
          <Text accessibilityRole="header" style={styles.label}>Game mode</Text>
          <View style={styles.row}>
            {modes.map(([id, label]) => (
              <Button key={id} label={label} selected={mode === id} disabled={!profilesEnabled}
                onPress={() => {
                  if (mode !== id || id === 'standard') command('mode', id, 'Switching to ' + label + '…');
                }} />
            ))}
          </View>
          <View style={[local.custom, { borderColor: colors.line }]}>
            <Button label="Custom FPS2" selected={mode === 'custom'} disabled={!profilesEnabled}
              onPress={() => { if (mode !== 'custom') command('mode', 'custom', 'Copying FPS2 picture settings…'); }} />
            <Text style={[styles.muted, local.detail]}>FPS2 picture settings with Standard brightness control.</Text>
          </View>
        </View>
        <View style={[styles.card, wide && local.brightnessColumn]}>
          <View style={styles.split}>
            <Text accessibilityRole="header" style={styles.label}>Brightness</Text>
            <Text style={[styles.readout, local.value]}>
              {units(shownBrightness, '%', maximum / 100)}
            </Text>
          </View>
          <View style={!brightnessEnabled && local.disabled}
            onTouchStart={brightnessEnabled ? () => setSwipeEnabled(false) : undefined}
            onTouchEnd={() => setSwipeEnabled(true)} onTouchCancel={releaseSlider}>
            <Slider accessibilityLabel="Monitor brightness" disabled={!brightnessEnabled}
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
              }} style={local.slider} />
          </View>
          <Text style={[styles.muted, local.detail]}>
            {monitor && mode !== 'standard' && mode !== 'custom' ? 'Locked in this game mode.' :
              monitor && !monitor.brightnessEnabled ? 'Brightness control is unavailable.' :
                'Adjustable in Standard and Custom FPS2.'}
          </Text>
          {monitor && (
            <View style={[styles.row, local.picture, { borderColor: colors.line }]}>
              <Text style={styles.caption}>Contrast {monitor.contrast ?? '—'}</Text>
              <Text style={styles.caption}>Gamma {monitor.gamma ?? '—'}</Text>
            </View>
          )}
        </View>
      </View>
      <Message error={Boolean(!busy && (error || feedError))}>
        {busy || error || feedError || (!monitor ? 'Reading monitor…' : mode === 'unknown' ? 'Unknown game mode.' : '')}
      </Message>
    </ScrollView>
  );
});

const local = StyleSheet.create({
  content: { paddingBottom: 88 },
  header: { gap: 2 },
  layout: { gap: 12 },
  columns: { flexDirection: 'row', alignItems: 'flex-start' },
  profilesColumn: { flex: 1.4 },
  brightnessColumn: { flex: 1 },
  custom: { alignItems: 'flex-start', borderTopWidth: 1, paddingTop: 12, gap: 8 },
  detail: { fontSize: 14 },
  value: { fontSize: 25 },
  slider: { height: 48 },
  disabled: { opacity: 0.48 },
  picture: { borderTopWidth: 1, paddingTop: 12, columnGap: 14 },
});
