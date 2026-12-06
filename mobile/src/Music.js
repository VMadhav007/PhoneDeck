import React, { memo, useCallback, useEffect, useRef, useState } from 'react';
import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import Slider from '@react-native-community/slider';
import PagerView from 'react-native-pager-view';
import { send, usePlayback } from './bridge';
import { DotMeter, PixelGrid } from './Indicators';
import { PixelPressable, PixelView } from './PixelBorder';
import { elapsed, fonts, Icon, themes, useTheme } from './ui';
import VinylFace from './VinylFace';
import LyricsMode from './LyricsMode';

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
  useEffect(() => () => {
    setSwipeEnabled(true);
    if (dragging.current) onCancel();
  }, [onCancel, setSwipeEnabled]);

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

function TransportKey({ label, icon, disabled, onPress, primary }) {
  const { recorder, local } = useRecorderTheme();
  return (
    <PixelPressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }}
      disabled={disabled} onPress={onPress}
      style={({ pressed, focused }) => [local.key, primary && local.primaryKey,
        focused && local.keyFocused, disabled && local.keyDisabled, pressed && local.keyPressed]}>
      <Icon name={icon} size={24} color={primary ? recorder.accent : recorder.keyText} />
    </PixelPressable>
  );
}

export default memo(function Music({ active, visible, canUpdate, setSwipeEnabled,
  lyricsOpen, setLyricsOpen, reduceMotion }) {
  const { styles } = useTheme();
  const { recorder, local } = useRecorderTheme();
  const pager = useRef(null);
  const [face, setFace] = useState(0);
  const [interacting, setInteracting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [seekPreview, setSeekPreview] = useState(null);
  const [error, setError] = useState('');
  const [failedArt, setFailedArt] = useState('');
  const { data, error: feedError, refresh } = usePlayback(active && !interacting && !busy, canUpdate);
  const player = data || {};
  const artwork = visible && player.art !== failedArt && /^https:\/\//i.test(player.art || '') ? player.art : null;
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
  const closeLyrics = useCallback(() => setLyricsOpen(false), [setLyricsOpen]);

  const setFaceSwipeEnabled = useCallback(enabled => {
    pager.current?.setScrollEnabled(enabled);
    setSwipeEnabled(enabled);
  }, [setSwipeEnabled]);

  useEffect(() => {
    setSeekPreview(null);
  }, [data]);

  const cancelSlider = useCallback(() => {
    setSeekPreview(null);
    setInteracting(false);
  }, []);

  function previewSeek(value) {
    setSeekPreview(value / 1e6);
  }

  function commitSeek(value) {
    previewSeek(value);
    command('seek', Math.round(value));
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

  function seekControl() {
    return <MediaSlider key={'position:' + (player.track || '')} label="Playback position" dotted reading={data}
      value={Math.min(length, player.position || 0)} maximum={length}
      disabled={!player.seek || busy} onStart={() => setInteracting(true)} setSwipeEnabled={setFaceSwipeEnabled}
      onPreview={previewSeek} onCancel={cancelSlider} onCommit={commitSeek} />;
  }

  if (lyricsOpen) {
    return visible ? (
      <Modal hardwareAccelerated statusBarTranslucent navigationBarTranslucent onRequestClose={closeLyrics}>
        <LyricsMode key={player.trackKey || 'none'} active={active} player={player}
          problem={problem} reduceMotion={reduceMotion} />
      </Modal>
    ) : null;
  }

  const recorderFace = (
    <ScrollView style={local.fill} contentContainerStyle={local.screen}>
      <PixelView style={local.shell}>
        <PixelView style={local.displayFrame}>
          <PixelView style={local.display}>
            <PixelGrid color={recorder.glassDots}
              style={local.displayTexture} />
            <View style={styles.split}>
              <Text style={[local.readout, local.source]} numberOfLines={1}>{player.source || 'PC playback'}</Text>
              {player.status ? (
                <View style={local.status}>
                  <View style={[local.statusLamp, playing && local.statusPlaying]} />
                  <Text style={local.readout}>{player.status}</Text>
                </View>
              ) : null}
              <PixelPressable accessibilityRole="button" accessibilityLabel="Open fullscreen lyrics"
                style={({ pressed, focused }) => [local.lyricsButton, (pressed || focused) && local.lyricsPressed]}
                onPress={() => setLyricsOpen(true)}>
                <Icon name="music" size={15} color={recorder.signal} />
                <Text style={[local.readout, local.lyricsLabel]}>Lyrics</Text>
              </PixelPressable>
            </View>
            <View style={local.track}>
              <View style={local.trackInfo}>
                <Text accessibilityRole="header" style={local.title} numberOfLines={2}>{title}</Text>
                {player.artist ? <Text style={local.artist} numberOfLines={2}>{player.artist}</Text> : null}
              </View>
              {artwork ? <Image source={{ uri: artwork }} style={local.artwork} accessible={false}
                recyclingKey={player.trackKey || player.art} cachePolicy="none" onError={() => setFailedArt(player.art)} /> : null}
            </View>
            {seekControl()}
            <View style={[styles.split, local.trackTimes]}>
              <Text style={local.position}>{elapsed(position).padStart(5, '0')}</Text>
              {player.length > 0 ? <Text style={local.readout}>{elapsed(player.length / 1e6).padStart(5, '0')}</Text> : null}
            </View>
            {problem ? <Text style={local.error} accessibilityLiveRegion="polite">{problem}</Text> : null}
          </PixelView>
          <PixelGrid texture="grille" color={recorder.track} style={local.grille} />
        </PixelView>

        <View style={local.controls}>
          <View style={local.transport}>
            <TransportKey label="Previous track" icon="skip-back" disabled={!player.previous || commandDisabled}
              onPress={() => command('Previous')} />
            <TransportKey label={playing ? 'Pause' : 'Play'} icon={playing ? 'pause' : 'play'}
              primary disabled={!player.toggle || commandDisabled} onPress={() => command(playing ? 'Pause' : 'Play')} />
            <TransportKey label="Next track" icon="skip-forward" disabled={!player.next || commandDisabled}
              onPress={() => command('Next')} />
          </View>
          <PixelView style={local.volume}>
            <Icon name={muted ? 'volume-x' : 'volume-2'} size={24} color={recorder.keyText} />
            <MediaSlider label={desktopVolume ? 'PC output volume' : 'Player volume'} value={volume} maximum={1} reading={data}
              disabled={!adjustVolume || busy} onStart={() => setInteracting(true)} setSwipeEnabled={setFaceSwipeEnabled}
              onCancel={cancelSlider} onCommit={value => command(desktopVolume ? 'output-volume' : 'volume', value)} />
          </PixelView>
        </View>
      </PixelView>
    </ScrollView>
  );

  return (
    <PagerView ref={pager} orientation="vertical" initialPage={0} style={local.fill}
      overScrollMode="never" offscreenPageLimit={1}
      onPageSelected={({ nativeEvent: { position: index } }) => setFace(index)}>
      <View collapsable={false} style={deck.page}
        importantForAccessibility={face === 0 ? 'auto' : 'no-hide-descendants'}>
        {recorderFace}
      </View>
      <View collapsable={false} style={deck.page}
        importantForAccessibility={face === 1 ? 'auto' : 'no-hide-descendants'}>
        <VinylFace active={active && face === 1} title={title} artist={player.artist} artwork={artwork}
          track={player.track} position={position} startingPosition={player.position || 0} length={length}
          seekable={player.seek && !busy} problem={problem} onArtworkError={() => setFailedArt(player.art)}
          setSwipeEnabled={setFaceSwipeEnabled} onStart={() => setInteracting(true)}
          onPreview={previewSeek} onCancel={cancelSlider} onCommit={commitSeek} />
      </View>
    </PagerView>
  );
});

const deck = StyleSheet.create({
  page: { width: '100%', height: '100%' },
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
  };

  const local = StyleSheet.create({
    fill: { flex: 1 },
    screen: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: 20, paddingTop: 16, paddingBottom: 34 },
    shell: { ...styles.card, alignSelf: 'center', width: '100%', maxWidth: 580, padding: 10, gap: 8 },
    displayFrame: { borderWidth: 1, borderColor: recorder.seam, padding: 3 },
    display: { backgroundColor: recorder.screen, borderWidth: 1, borderColor: recorder.screenEdge,
      gap: 4, paddingHorizontal: 12, paddingVertical: 10 },
    displayTexture: { position: 'absolute', top: 4, left: 4, right: 4, bottom: 4 },
    readout: { color: recorder.screenMuted, fontFamily: fonts.mono, fontSize: 11, letterSpacing: 0.45,
      textTransform: 'uppercase' },
    source: { flexShrink: 1 },
    lyricsButton: { minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 8,
      borderWidth: 1, borderColor: recorder.screenEdge },
    lyricsPressed: { backgroundColor: recorder.glassDots },
    lyricsLabel: { color: recorder.signal },
    status: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    statusLamp: { width: 6, height: 6, backgroundColor: recorder.track },
    statusPlaying: { backgroundColor: recorder.signal },
    track: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    trackInfo: { flex: 1, minWidth: 0 },
    title: { color: recorder.screenText, fontFamily: fonts.pixel, fontSize: 28, lineHeight: 34, letterSpacing: 0.2 },
    artist: { color: recorder.screenMuted, fontFamily: fonts.body, fontSize: 14 },
    artwork: { width: 44, height: 44 },
    timelineRuler: { position: 'absolute', left: 16, right: 16, top: 20 },
    playhead: { position: 'absolute', width: 2, height: 28, top: -10,
      marginLeft: -1, backgroundColor: recorder.signal },
    trackTimes: { marginTop: -4, alignItems: 'flex-end' },
    position: { fontFamily: fonts.display, fontSize: 34, lineHeight: 39, color: recorder.screenText, includeFontPadding: false },
    sliderWrapper: { flexGrow: 1, flexShrink: 1, minWidth: 0 },
    slider: { width: '100%', height: 48 },
    grille: { height: 7, marginHorizontal: 16, marginTop: 4, marginBottom: 2 },
    controls: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
    transport: { flexDirection: 'row', alignItems: 'center', flexGrow: 2, flexBasis: 180, gap: 6 },
    key: { flex: 1, minWidth: 48, height: 50, alignItems: 'center', justifyContent: 'center',
      borderWidth: 1,
      borderColor: recorder.keyOutline, backgroundColor: recorder.key },
    primaryKey: { flexGrow: 1.3, minWidth: 65, borderColor: recorder.accent },
    keyFocused: { borderColor: recorder.accent },
    keyPressed: { backgroundColor: recorder.keyDown },
    keyDisabled: { opacity: 0.54 },
    volume: { flexGrow: 1, flexBasis: 116, flexDirection: 'row', alignItems: 'center', paddingLeft: 10,
      borderColor: recorder.keyOutline, borderWidth: 1, backgroundColor: recorder.key },
    error: { color: recorder.signal, fontFamily: fonts.body, fontSize: 14 },
  });
  return { recorder, local };
}

const recorderThemes = { dark: makeRecorderTheme(themes.dark), light: makeRecorderTheme(themes.light) };
