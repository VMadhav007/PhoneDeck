import React, { memo, useEffect, useRef, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Slider from '@react-native-community/slider';
import Svg, { Circle, Defs, Pattern, Rect } from 'react-native-svg';
import { send, useFeed } from './bridge';
import { DotMeter } from './Indicators';
import { elapsed, fonts, Icon, themes, useTheme } from './ui';

function useRecorderTheme() {
  const { mode } = useTheme();
  return recorderThemes[mode];
}

function MediaSlider({ label, value, maximum, disabled, onStart, onPreview, onCommit, onCancel,
  setSwipeEnabled, dotted, reading }) {
  const { recorder, local } = useRecorderTheme();
  const dragging = useRef(false);
  const fraction = Math.max(0, Math.min(1, value / maximum));
  const [shown, setShown] = useState(fraction);
  useEffect(() => {
    if (!dragging.current) setShown(fraction);
  }, [fraction, reading]);
  useEffect(() => () => setSwipeEnabled(true), [setSwipeEnabled]);

  return (
    <View style={local.sliderWrapper} onTouchStart={disabled ? undefined : () => setSwipeEnabled(false)}
      onTouchEnd={() => setSwipeEnabled(true)} onTouchCancel={() => {
        setSwipeEnabled(true);
        if (!dragging.current) return;
        dragging.current = false;
        setShown(fraction);
        onCancel();
      }}>
      {dotted && <View pointerEvents="none" style={local.timelineRuler} importantForAccessibility="no-hide-descendants">
        <DotMeter value={shown * 100} height={8} color={recorder.screenText} trackColor={recorder.track} />
        <View style={[local.playhead, { left: shown * 100 + '%' }]} />
      </View>}
      <Slider accessibilityLabel={label} value={shown} step={1 / 1024} disabled={disabled}
        minimumTrackTintColor={dotted ? 'transparent' : recorder.keyText}
        maximumTrackTintColor={dotted ? 'transparent' : recorder.keyOutline}
        thumbTintColor={dotted ? 'transparent' : recorder.keyText}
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
        style={local.slider} />
    </View>
  );
}

function PixelGrid({ color, spacing, radius, style }) {
  return (
    <View pointerEvents="none" style={style} importantForAccessibility="no-hide-descendants">
      <Svg width="100%" height="100%">
        <Defs>
          <Pattern id="recorder-dots" width={spacing} height={spacing} patternUnits="userSpaceOnUse">
            <Circle cx={spacing / 2} cy={spacing / 2} r={radius} fill={color} />
          </Pattern>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#recorder-dots)" />
      </Svg>
    </View>
  );
}

function TransportKey({ label, icon, disabled, onPress, primary }) {
  const { recorder, local } = useRecorderTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }}
      disabled={disabled} onPress={onPress}
      android_ripple={{ color: recorder.ripple, foreground: true }}
      style={({ pressed, focused }) => [local.key, primary && local.primaryKey,
        focused && local.keyFocused, disabled && local.keyDisabled, pressed && local.keyPressed]}>
      <Icon name={icon} size={24} color={primary ? recorder.accent : recorder.keyText} />
    </Pressable>
  );
}

export default memo(function Music({ active, canUpdate, setSwipeEnabled }) {
  const { styles } = useTheme();
  const { recorder, local } = useRecorderTheme();
  const [interacting, setInteracting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [seekPreview, setSeekPreview] = useState(null);
  const [error, setError] = useState('');
  const [failedArt, setFailedArt] = useState('');
  const { data, error: feedError, refresh } = useFeed('/media', active && !interacting && !busy, 1500, canUpdate);
  const player = data || {};
  const artwork = /^https:\/\//i.test(player.art || '') && player.art !== failedArt ? player.art : null;
  const playing = player.status === 'Playing';
  const title = player.status === 'Stopped' && player.title === 'Unknown track' ? 'Nothing playing' :
    player.title || (data ? 'Start playback on your PC' : 'PC media');
  const position = seekPreview ?? (player.position || 0) / 1e6;
  const desktopVolume = Number.isFinite(player.outputVolume);
  const muted = desktopVolume && player.outputMuted;
  const volume = muted ? 0 : desktopVolume ? player.outputVolume : player.volume || 0;
  const adjustVolume = desktopVolume || player.adjustVolume;
  const length = Math.max(1, player.length || 0);
  const commandDisabled = busy || interacting;
  const problem = error || feedError;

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
      const fields = [['action', action], ['value', value]];
      if (action !== 'output-volume') fields.push(['player', player.player], ['track', player.track || '']);
      await send('/media', fields);
    } catch (failure) {
      setError(failure.message);
    } finally {
      refresh();
      setBusy(false);
    }
  }

  return (
    <ScrollView style={local.fill} contentContainerStyle={local.screen}>
      <View style={local.shell}>
        <View style={local.displayFrame}>
          <View style={local.display}>
            <PixelGrid color={recorder.glassDots} spacing={3} radius={0.48} style={StyleSheet.absoluteFill} />
            <View style={styles.split}>
              <Text style={[local.readout, local.source]} numberOfLines={1}>{player.source || 'PC playback'}</Text>
              {player.status ? (
                <View style={local.status}>
                  <View style={[local.statusLamp, playing && local.statusPlaying]} />
                  <Text style={local.readout}>{player.status}</Text>
                </View>
              ) : null}
            </View>
            <View style={local.track}>
              <View style={local.trackInfo}>
                <Text accessibilityRole="header" style={local.title} numberOfLines={2}>{title}</Text>
                {player.artist ? <Text style={local.artist} numberOfLines={2}>{player.artist}</Text> : null}
              </View>
              {artwork ? <Image source={{ uri: artwork }} style={local.artwork} accessible={false}
                resizeMethod="resize" onError={() => setFailedArt(player.art)} /> : null}
            </View>
            <MediaSlider key={'position:' + (player.track || '')} label="Playback position" dotted reading={data}
              value={Math.min(length, player.position || 0)} maximum={length}
              disabled={!player.seek || busy} onStart={() => setInteracting(true)} setSwipeEnabled={setSwipeEnabled}
              onPreview={previewSeek} onCancel={cancelSlider}
              onCommit={value => { previewSeek(value); command('seek', Math.round(value)); }} />
            <View style={[styles.split, local.trackTimes]}>
              <Text style={local.position}>{elapsed(position).padStart(5, '0')}</Text>
              {player.length > 0 ? <Text style={local.readout}>{elapsed(player.length / 1e6).padStart(5, '0')}</Text> : null}
            </View>
            {problem ? <Text style={local.error} accessibilityLiveRegion="polite">{problem}</Text> : null}
          </View>
          <PixelGrid color={recorder.track} spacing={3} radius={0.7} style={local.grille} />
        </View>

        <View style={local.controls}>
          <View style={local.transport}>
            <TransportKey label="Previous track" icon="skip-back" disabled={!player.previous || commandDisabled}
              onPress={() => command('Previous')} />
            <TransportKey label={playing ? 'Pause' : 'Play'} icon={playing ? 'pause' : 'play'}
              primary disabled={!player.toggle || commandDisabled} onPress={() => command(playing ? 'Pause' : 'Play')} />
            <TransportKey label="Next track" icon="skip-forward" disabled={!player.next || commandDisabled}
              onPress={() => command('Next')} />
          </View>
          <View style={local.volume}>
            <Icon name={muted ? 'volume-x' : 'volume-2'} size={24} color={recorder.keyText} />
            <MediaSlider label={desktopVolume ? 'PC output volume' : 'Player volume'} value={volume} maximum={1} reading={data}
              disabled={!adjustVolume || busy} onStart={() => setInteracting(true)} setSwipeEnabled={setSwipeEnabled}
              onCancel={cancelSlider} onCommit={value => command(desktopVolume ? 'output-volume' : 'volume', value)} />
          </View>
        </View>
      </View>
    </ScrollView>
  );
});

function makeRecorderTheme({ colors, styles }) {
  const display = themes.dark.colors;
  const recorder = {
    seam: colors.line,
    screen: display.background,
    screenEdge: display.line,
    glassDots: display.panelRaised,
    track: display.outline,
    screenText: display.text,
    screenMuted: display.muted,
    key: colors.panelRaised,
    keyDown: colors.line,
    keyText: colors.text,
    keyOutline: colors.outline,
    accent: colors.signal,
    signal: display.signal,
    ripple: colors.ripple,
  };

  const local = StyleSheet.create({
    fill: { flex: 1 },
    screen: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: 20, paddingTop: 16, paddingBottom: 34 },
    shell: { ...styles.card, alignSelf: 'center', width: '100%', maxWidth: 580, padding: 10, gap: 8 },
    displayFrame: { borderWidth: 1, borderColor: recorder.seam, borderRadius: 6,
      overflow: 'hidden', padding: 3 },
    display: { backgroundColor: recorder.screen, borderWidth: 1, borderColor: recorder.screenEdge,
      borderRadius: 4, overflow: 'hidden', gap: 4, paddingHorizontal: 12, paddingVertical: 10 },
    readout: { color: recorder.screenMuted, fontFamily: fonts.mono, fontSize: 11, letterSpacing: 0.45,
      textTransform: 'uppercase' },
    source: { flexShrink: 1 },
    status: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    statusLamp: { width: 6, height: 6, backgroundColor: recorder.track },
    statusPlaying: { backgroundColor: recorder.signal },
    track: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    trackInfo: { flex: 1, minWidth: 0 },
    title: { color: recorder.screenText, fontFamily: fonts.heading, fontSize: 28, lineHeight: 32, letterSpacing: -0.8 },
    artist: { color: recorder.screenMuted, fontFamily: fonts.body, fontSize: 14 },
    artwork: { width: 44, height: 44, borderRadius: 4 },
    timelineRuler: { position: 'absolute', left: 16, right: 16, top: 20 },
    playhead: { position: 'absolute', width: 2, height: 28, top: -10, borderRadius: 1,
      marginLeft: -1, backgroundColor: recorder.signal },
    trackTimes: { marginTop: -4, alignItems: 'flex-end' },
    position: { fontFamily: fonts.display, fontSize: 34, lineHeight: 39, color: recorder.screenText, includeFontPadding: false },
    sliderWrapper: { flexGrow: 1, flexShrink: 1, minWidth: 0 },
    slider: { width: '100%', height: 48 },
    grille: { height: 7, marginHorizontal: 16, marginTop: 4, marginBottom: 2 },
    controls: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
    transport: { flexDirection: 'row', alignItems: 'center', flexGrow: 2, flexBasis: 180, gap: 6 },
    key: { flex: 1, minWidth: 48, height: 50, alignItems: 'center', justifyContent: 'center',
      overflow: 'hidden', borderRadius: 6, borderWidth: 1,
      borderColor: recorder.keyOutline, backgroundColor: recorder.key },
    primaryKey: { flexGrow: 1.3, minWidth: 65, borderColor: recorder.accent },
    keyFocused: { borderColor: recorder.accent },
    keyPressed: { backgroundColor: recorder.keyDown },
    keyDisabled: { opacity: 0.54 },
    volume: { flexGrow: 1, flexBasis: 116, flexDirection: 'row', alignItems: 'center', paddingLeft: 10,
      borderRadius: 6, borderColor: recorder.keyOutline, borderWidth: 1, backgroundColor: recorder.key },
    error: { color: recorder.signal, fontFamily: fonts.body, fontSize: 14 },
  });
  return { recorder, local };
}

const recorderThemes = { dark: makeRecorderTheme(themes.dark), light: makeRecorderTheme(themes.light) };
