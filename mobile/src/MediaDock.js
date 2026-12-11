import React, { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Animated, BackHandler, Easing, Pressable, StyleSheet, Text, useAnimatedValue, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEvent } from 'expo';
import { Image } from 'expo-image';
import { useVideoPlayer, VideoView } from 'expo-video';
import PagerView from 'react-native-pager-view';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import ArtPicker from './ArtPicker';
import PausableImage from './PausableImage';
import { choices, emptyLibrary, ensureVideoPoster, eraseCopies, eraseCopy, localVideoBuffer, pickArt } from './artLibrary';
import { panelBorder, panelMotionForDock } from './PanelFrame';
import { Button, Message, useDeckLayout, useTheme } from './ui';

const storageKey = 'mediaDockLibrary';
const legacyStorageKey = 'mediaDockSelection';
const posterFadeMs = 120;

function VideoLoop({ source, position, onFirstFrame, onError }) {
  const player = useVideoPlayer(source, video => {
    video.loop = true;
    video.keepScreenOnWhilePlaying = false;
    video.bufferOptions = localVideoBuffer;
    if (position.current > 0) video.currentTime = position.current;
  });
  const { status } = useEvent(player, 'statusChange', { status: player.status });

  useEffect(() => {
    player.play();
    // Expo keeps the player alive through effect cleanup, so playback needs no polling.
    return () => { position.current = player.currentTime; };
  }, [player, position]);
  useEffect(() => {
    if (status === 'error') onError(true);
  }, [onError, status]);

  if (status === 'error') return null;
  // Playback mounts only after the fullscreen transform and paging have settled.
  return <VideoView player={player} nativeControls={false} contentFit="cover"
    surfaceType="surfaceView" style={StyleSheet.absoluteFill} onFirstFrameRender={onFirstFrame} />;
}

const MediaPreview = memo(function MediaPreview({ media, visible, active, ready, playing, closing, reduceMotion }) {
  const position = useRef(0);
  const [videoPoster, setVideoPoster] = useState(undefined);
  const [imageFailed, setImageFailed] = useState(false);
  const [videoReady, setVideoReady] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);
  const posterOpacity = useAnimatedValue(1);
  const { id, video } = media || {};

  useEffect(() => {
    if (!visible || !active || playing || !video || videoPoster !== undefined) return;
    let mounted = true;
    ensureVideoPoster(id, video).then(poster => {
      if (mounted) setVideoPoster(poster);
    });
    return () => { mounted = false; };
  }, [active, id, playing, video, videoPoster, visible]);

  useLayoutEffect(() => {
    if (!video) return;
    if (!playing) {
      posterOpacity.setValue(1);
      setVideoReady(false);
      setVideoFailed(false);
      return;
    }
    const target = videoReady && !videoFailed && !closing ? 0 : 1;
    if (reduceMotion) {
      posterOpacity.setValue(target);
      return;
    }
    const fade = Animated.timing(posterOpacity, {
      toValue: target, duration: posterFadeMs, easing: Easing.out(Easing.quad),
      useNativeDriver: true, isInteraction: false,
    });
    fade.start();
    return () => fade.stop();
  }, [closing, playing, posterOpacity, reduceMotion, video, videoFailed, videoReady]);

  if (media && !visible) return null;
  if (!media) {
    return <Text style={local.previewText}>
      {ready ? 'Open the media library to choose a file.' : 'Loading media…'}
    </Text>;
  }
  if (video) {
    return <>
      {playing && !videoFailed && <VideoLoop source={video} position={position}
        onFirstFrame={() => setVideoReady(true)} onError={setVideoFailed} />}
      {videoPoster && <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: posterOpacity }]}>
        <Image source={videoPoster} autoplay={false} contentFit="cover"
          accessibilityLabel={media.name} onError={() => setVideoPoster(null)} style={StyleSheet.absoluteFill} />
      </Animated.View>}
      {videoFailed ? <Text style={local.previewText}>Could not play this video.</Text> :
        !playing && !videoPoster && <Text style={local.previewText}>
          {videoPoster === undefined ? 'Loading preview…' : 'Preview unavailable.'}
        </Text>}
    </>;
  }
  if (imageFailed) return <Text style={local.previewText}>Could not open this image.</Text>;
  return <PausableImage source={media.poster} playing={playing} contentFit="cover"
    accessibilityLabel={media.name} onError={() => setImageFailed(true)} style={StyleSheet.absoluteFill} />;
});

const MediaPager = memo(function MediaPager({ options, initialId, active, preview, ready, fullscreen, playing, closing, reduceMotion,
  scrollEnabled, onSelect, onClose }) {
  const looping = options.length > 1;
  const pages = useMemo(() => looping ? [options.at(-1), ...options, options[0]] : options, [looping, options]);
  const initialPage = useRef(Math.max(0, options.findIndex(item => item.id === initialId)) + (looping ? 1 : 0)).current;
  const pager = useRef(null);
  const selectedId = useRef(pages[initialPage]?.id);
  const [page, setPage] = useState(initialPage);
  const [scrolling, setScrolling] = useState(false);

  if (!pages.length) return <View style={local.preview}><MediaPreview ready={ready} /></View>;
  return <PagerView ref={pager} orientation="vertical" initialPage={initialPage}
    style={local.preview} overScrollMode="never" offscreenPageLimit={1}
    scrollEnabled={scrollEnabled && looping}
    onPageScrollStateChanged={({ nativeEvent: { pageScrollState } }) => setScrolling(pageScrollState !== 'idle')}
    onPageSelected={({ nativeEvent: { position } }) => {
      const media = pages[position];
      if (!media) return;
      const index = looping && position === 0 ? options.length :
        looping && position === pages.length - 1 ? 1 : position;
      setPage(index);
      if (index !== position) pager.current?.setPageWithoutAnimation(index);
      if (selectedId.current !== media.id) {
        selectedId.current = media.id;
        onSelect(media.id);
      }
    }}>
    {pages.map((media, index) => <View key={index === 0 && looping ? 'previous' :
      index === pages.length - 1 && looping ? 'next' : media.id} collapsable={false} style={local.page}
      importantForAccessibility={index === page ? 'auto' : 'no-hide-descendants'}>
      {Math.abs(index - page) <= 1 && (
        <Pressable style={local.preview} accessible accessibilityRole={looping ? 'adjustable' : fullscreen ? 'button' : 'image'}
          accessibilityLabel={media.name}
          accessibilityHint={looping ? 'Swipe up or down to change media' : undefined}
          accessibilityActions={[
            ...(looping ? [{ name: 'increment' }, { name: 'decrement' }] : []),
            ...(fullscreen ? [{ name: 'activate', label: 'Exit fullscreen' }] : []),
          ]}
          onAccessibilityAction={({ nativeEvent: { actionName } }) => {
            if (fullscreen && actionName === 'activate') onClose();
            if (scrollEnabled && looping && ['increment', 'decrement'].includes(actionName)) {
              pager.current?.setPage(page + (actionName === 'increment' ? 1 : -1));
            }
          }}
          onPress={fullscreen ? onClose : undefined}>
          <View pointerEvents="none" style={local.preview}>
            <MediaPreview media={media} visible={active || (preview && index === page)}
              active={active} ready={ready} closing={closing && index === page}
              reduceMotion={reduceMotion} playing={playing && index === page && !scrolling} />
          </View>
        </Pressable>
      )}
    </View>)}
  </PagerView>;
});

export default memo(function MediaDock({ active, preview, fullscreen, setFullscreen, navigationProgress, reduceMotion }) {
  const { colors, styles } = useTheme();
  const { contentWidth: width, height } = useDeckLayout();
  const insets = useSafeAreaInsets();
  const [library, setLibrary] = useState(emptyLibrary);
  const savedLibrary = useRef(emptyLibrary);
  const pendingSave = useRef(Promise.resolve());
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerRevision, setPickerRevision] = useState(0);
  const [ready, setReady] = useState(false);
  const [problem, setProblem] = useState('');
  const [settledMode, setSettledMode] = useState(fullscreen);
  const [closing, setClosing] = useState(false);
  const closeTimer = useRef(null);
  const requestedMode = useRef(fullscreen);
  const expansion = useAnimatedValue(fullscreen ? 1 : 0);
  const { imports } = library;
  const options = useMemo(() => choices({ imports }), [imports]);
  const libraryKey = useMemo(() => JSON.stringify(options.map(option => option.id)), [options]);
  const media = options.find(option => option.id === library.selectedId);
  const safeWidth = width - 2 * Math.max(insets.left, insets.right);
  const compactWidth = Math.min(560, Math.max(1, safeWidth - 32));
  const compactHeight = Math.min(330, Math.max(1, height - 80));
  const compactFrame = { width: compactWidth, height: compactHeight,
    left: (width - compactWidth) / 2, top: (height - compactHeight) / 2 };
  const settled = settledMode === fullscreen;
  const controlsVisible = !fullscreen && settled;
  const frameOpacity = useMemo(() => expansion.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }), [expansion]);
  // Resize the preview and controls together and keep the media's aspect ratio.
  const navigationMotion = useMemo(() => panelMotionForDock(Animated.multiply(navigationProgress, frameOpacity), 0.94, 0),
    [frameOpacity, navigationProgress]);
  const compactX = compactWidth / Math.max(1, width);
  const compactY = compactHeight / Math.max(1, height);
  // Keep the pager at one layout size. Counter-scale its content so the moving frame crops instead of stretching it.
  const motion = useMemo(() => {
    const x = expansion.interpolate({ inputRange: [0, 1], outputRange: [compactX, 1] });
    const y = expansion.interpolate({ inputRange: [0, 1], outputRange: [compactY, 1] });
    const fit = compactX >= compactY ? x : y;
    return {
      frame: [
        { scaleX: x }, { scaleY: y },
      ],
      content: [{ scaleX: Animated.divide(fit, x) }, { scaleY: Animated.divide(fit, y) }],
    };
  }, [compactX, compactY, expansion]);

  useEffect(() => {
    let mounted = true;
    AsyncStorage.multiGet([storageKey, legacyStorageKey]).then(([[, saved], [, legacy]]) => {
      if (!mounted) return;
      if (saved) savedLibrary.current = JSON.parse(saved);
      else if (legacy) {
        const item = JSON.parse(legacy);
        if (item) savedLibrary.current = { imports: [item], selectedId: item.id };
      }
      setLibrary(savedLibrary.current);
    }).catch(() => {
      if (mounted) setProblem('Could not restore the saved media.');
    }).finally(() => {
      if (mounted) setReady(true);
    });
    return () => { mounted = false; };
  }, []);

  useLayoutEffect(() => {
    const changed = requestedMode.current !== fullscreen;
    requestedMode.current = fullscreen;
    if (reduceMotion || !active || !changed) {
      expansion.setValue(fullscreen ? 1 : 0);
      setSettledMode(fullscreen);
      return;
    }
    setSettledMode(null);
    const animation = Animated.timing(expansion, {
      toValue: fullscreen ? 1 : 0, duration: 320, easing: Easing.inOut(Easing.cubic),
      useNativeDriver: true, isInteraction: false,
    });
    animation.start(({ finished }) => {
      if (finished) setSettledMode(fullscreen);
    });
    return () => animation.stop();
  }, [active, expansion, fullscreen, reduceMotion]);

  const closeFullscreen = useCallback(() => {
    if (closeTimer.current !== null) return;
    if (reduceMotion || !settled || !media?.video) {
      setFullscreen(false);
      return;
    }
    setClosing(true);
    closeTimer.current = setTimeout(() => setFullscreen(false), posterFadeMs);
  }, [media?.video, reduceMotion, settled, setFullscreen]);

  useEffect(() => {
    if (!fullscreen) setClosing(false);
    return () => {
      clearTimeout(closeTimer.current);
      closeTimer.current = null;
    };
  }, [fullscreen]);

  useEffect(() => {
    if (!active || !fullscreen) return;
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      closeFullscreen();
      return true;
    });
    return () => listener.remove();
  }, [active, closeFullscreen, fullscreen]);

  const saveLibrary = useCallback(update => {
    const saving = pendingSave.current.then(async () => {
      const current = savedLibrary.current;
      const next = update(current);
      if (next === current) return;
      await AsyncStorage.setItem(storageKey, JSON.stringify(next));
      savedLibrary.current = next;
      setLibrary(next);
      setProblem('');
    });
    pendingSave.current = saving.catch(() => {});
    return saving;
  }, []);

  const saveSelection = useCallback(id => saveLibrary(current =>
    current.selectedId === id || !current.imports.some(item => item.id === id)
      ? current : { ...current, selectedId: id }), [saveLibrary]);
  const onPageSelection = useCallback(id => {
    saveSelection(id).catch(() => setProblem('Could not save the media selection.'));
  }, [saveSelection]);

  async function addMedia() {
    let items;
    try {
      items = await pickArt();
    } catch {
      throw new Error('Could not import this file. Choose a JPG, PNG, GIF, WebP, or MP4 and try again.');
    }
    if (!items.length) return;
    try {
      await saveLibrary(current => ({ imports: [...current.imports, ...items], selectedId: items[0].id }));
    } catch (error) {
      await eraseCopies(items);
      throw error;
    }
  }

  async function selectMedia(option) {
    await saveSelection(option.id);
    setPickerRevision(revision => revision + 1);
    setPickerOpen(false);
  }

  async function removeMedia(option) {
    await saveLibrary(current => {
      const remaining = current.imports.filter(item => item.id !== option.id);
      const selectedId = current.selectedId === option.id ? remaining[0]?.id ?? null : current.selectedId;
      return { imports: remaining, selectedId };
    });
    await eraseCopy(option.id);
  }

  return (
    <View style={local.frame}>
      <Animated.View style={[local.frame, navigationMotion]}>
        <Animated.View style={[local.panel, { transform: motion.frame }]}>
          <Animated.View style={[local.frame, { transform: motion.content }]}>
            <MediaPager key={libraryKey + ':' + pickerRevision}
              options={options} initialId={library.selectedId} ready={ready} fullscreen={fullscreen}
              active={active && !pickerOpen} preview={preview} playing={active && fullscreen && settled && !pickerOpen}
              closing={closing} reduceMotion={reduceMotion}
              scrollEnabled={active && !pickerOpen && settled && !closing}
              onSelect={onPageSelection} onClose={closeFullscreen} />
          </Animated.View>
          <Animated.View pointerEvents="none" style={[local.border, {
            opacity: frameOpacity, borderWidth: panelBorder.borderWidth / Math.min(compactX, compactY),
          }]} />
        </Animated.View>
        <Animated.View style={[local.overlay, compactFrame, { opacity: frameOpacity }]}
          pointerEvents={controlsVisible ? 'box-none' : 'none'}
          importantForAccessibility={controlsVisible ? 'auto' : 'no-hide-descendants'}>
          {!!problem && <View style={[local.problem, { backgroundColor: colors.panel }]}>
            <Message error>{problem}</Message>
          </View>}
          <View pointerEvents="box-none" style={[styles.split, local.controls]}>
            <Button label="Media library" icon="folder" iconOnly disabled={!ready} onPress={() => setPickerOpen(true)} />
            <Button label="Fullscreen" icon="maximize" iconOnly disabled={!options.length} onPress={() => setFullscreen(true)} />
          </View>
        </Animated.View>
      </Animated.View>
      {pickerOpen && <ArtPicker title="Media library" addLabel="Add media" emptyText="Add a GIF, video, or image."
        options={options} selected={media} onSelect={selectMedia} onAdd={addMedia} onDelete={removeMedia}
        onClose={() => setPickerOpen(false)} reduceMotion={reduceMotion} />}
    </View>
  );
});

const local = StyleSheet.create({
  frame: { flex: 1 },
  panel: { ...StyleSheet.absoluteFill, backgroundColor: '#000', overflow: 'hidden' },
  page: { width: '100%', height: '100%' },
  preview: { flex: 1, justifyContent: 'center', backgroundColor: '#000', overflow: 'hidden' },
  border: { ...StyleSheet.absoluteFill, ...panelBorder },
  overlay: { position: 'absolute' },
  controls: { position: 'absolute', left: 14, right: 14, bottom: 14 },
  problem: { position: 'absolute', left: 10, right: 10, top: 10, padding: 8 },
  previewText: { color: '#f4f4f0', textAlign: 'center', padding: 8 },
});
