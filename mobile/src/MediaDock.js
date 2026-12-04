import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, Pressable, StyleSheet, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEvent } from 'expo';
import { Image } from 'expo-image';
import { useVideoPlayer, VideoView } from 'expo-video';
import ArtPicker from './ArtPicker';
import { choices, emptyLibrary, eraseCopies, eraseCopy, pickArt } from './artLibrary';
import { PixelView } from './PixelBorder';
import { Button, Message, useTheme } from './ui';

const storageKey = 'mediaDockLibrary';
const legacyStorageKey = 'mediaDockSelection';

function VideoLoop({ source, active, contentFit }) {
  const player = useVideoPlayer(source, video => {
    video.loop = true;
    video.keepScreenOnWhilePlaying = false;
  });
  const { status } = useEvent(player, 'statusChange', { status: player.status });

  useEffect(() => {
    if (active) player.play();
    else player.pause();
  }, [active, player]);

  if (status === 'error') return <Text style={local.previewText}>Could not play this video.</Text>;
  return <VideoView player={player} nativeControls={false} contentFit={contentFit}
    surfaceType="textureView" style={StyleSheet.absoluteFill} />;
}

function MediaPreview({ media, active, ready, fullscreen }) {
  const image = useRef(null);
  const [imageFailed, setImageFailed] = useState(false);
  const contentFit = fullscreen ? 'fill' : 'contain';

  useEffect(() => {
    const preview = image.current;
    if (!preview) return;
    const playback = active ? preview.startAnimating() : preview.stopAnimating();
    playback.catch(() => {});
  }, [active]);

  if (!media) {
    return <Text style={local.previewText}>
      {ready ? 'Open the media library to choose a file.' : 'Loading media…'}
    </Text>;
  }
  if (media.video) return <VideoLoop source={media.video} active={active} contentFit={contentFit} />;
  if (imageFailed) return <Text style={local.previewText}>Could not open this image.</Text>;
  return <Image ref={image} source={media.poster} autoplay={active} contentFit={contentFit}
    accessibilityLabel={media.name} onError={() => setImageFailed(true)} style={StyleSheet.absoluteFill} />;
}

export default memo(function MediaDock({ active, fullscreen, setFullscreen, reduceMotion }) {
  const { styles } = useTheme();
  const [library, setLibrary] = useState(emptyLibrary);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [ready, setReady] = useState(false);
  const [problem, setProblem] = useState('');
  const options = useMemo(() => choices(library, { videoPosters: false }), [library]);
  const media = options.find(option => option.id === library.selectedId);

  useEffect(() => {
    let mounted = true;
    AsyncStorage.multiGet([storageKey, legacyStorageKey]).then(([[, saved], [, legacy]]) => {
      if (!mounted) return;
      if (saved) setLibrary(JSON.parse(saved));
      else if (legacy) {
        const item = JSON.parse(legacy);
        if (item) setLibrary({ imports: [item], selectedId: item.id });
      }
    }).catch(() => {
      if (mounted) setProblem('Could not restore the saved media.');
    }).finally(() => {
      if (mounted) setReady(true);
    });
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    if (!active || !fullscreen) return;
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      setFullscreen(false);
      return true;
    });
    return () => listener.remove();
  }, [active, fullscreen, setFullscreen]);

  async function saveLibrary(next) {
    await AsyncStorage.setItem(storageKey, JSON.stringify(next));
    setLibrary(next);
    setProblem('');
  }

  async function addMedia() {
    let items;
    try {
      items = await pickArt({ createPoster: false });
    } catch {
      throw new Error('Could not import this file. Choose a JPG, PNG, GIF, WebP, or MP4 and try again.');
    }
    if (!items.length) return;
    try {
      await saveLibrary({ imports: [...library.imports, ...items], selectedId: items[0].id });
    } catch (error) {
      await eraseCopies(items);
      throw error;
    }
  }

  async function selectMedia(option) {
    await saveLibrary({ ...library, selectedId: option.id });
    setPickerOpen(false);
  }

  async function removeMedia(option) {
    const imports = library.imports.filter(item => item.id !== option.id);
    const selectedId = library.selectedId === option.id ? imports[0]?.id ?? null : library.selectedId;
    await saveLibrary({ imports, selectedId });
    await eraseCopy(option.id);
  }

  return (
    <View style={fullscreen ? local.fullscreen : local.frame}>
      <PixelView style={fullscreen ? local.fullscreen : [styles.card, local.panel]}>
        {!fullscreen && media && <Text accessibilityRole="header" numberOfLines={1} style={styles.subheading}>
          {media.name}
        </Text>}
        <Pressable accessible={fullscreen} accessibilityRole={fullscreen ? 'button' : undefined}
          accessibilityLabel={fullscreen ? 'Exit fullscreen' : undefined}
          onPress={fullscreen ? () => setFullscreen(false) : undefined} style={local.preview}>
          <View pointerEvents="none" style={local.preview}>
            <MediaPreview key={media?.id} media={media} active={active && !pickerOpen} ready={ready} fullscreen={fullscreen} />
          </View>
        </Pressable>
        {!fullscreen && <>
          <Message error>{problem}</Message>
          <View style={styles.split}>
            <Button label="Media library" icon="folder" disabled={!ready} onPress={() => setPickerOpen(true)} />
            <Button label="Fullscreen" icon="maximize" disabled={!media} onPress={() => setFullscreen(true)} />
          </View>
        </>}
      </PixelView>
      {pickerOpen && <ArtPicker title="Media library" addLabel="Add media" emptyText="Add a GIF, video, or image."
        options={options} selected={media} onSelect={selectMedia} onAdd={addMedia} onDelete={removeMedia}
        onClose={() => setPickerOpen(false)} reduceMotion={reduceMotion} />}
    </View>
  );
});

const local = StyleSheet.create({
  frame: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16,
    paddingTop: 12, paddingBottom: 60 },
  panel: { width: '100%', maxWidth: 560, flex: 1, maxHeight: 330, padding: 10, gap: 8 },
  fullscreen: { flex: 1, backgroundColor: '#000' },
  preview: { flex: 1, justifyContent: 'center', backgroundColor: '#000', overflow: 'hidden' },
  previewText: { color: '#f4f4f0', textAlign: 'center', padding: 8 },
});
