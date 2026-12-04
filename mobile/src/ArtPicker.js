import React, { useEffect, useRef, useState } from 'react';
import { Alert, FlatList, Modal, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { getThumbnailAsync } from 'expo-video-thumbnails';
import { Button, Icon, useTheme } from './ui';

function ArtPreview({ option, height }) {
  const { colors } = useTheme();
  const [posterFailed, setPosterFailed] = useState(false);
  const [thumbnail, setThumbnail] = useState(null);
  const source = (posterFailed ? null : option.poster) || thumbnail;

  useEffect(() => {
    if (!option.video || (option.poster && !posterFailed)) return;
    let mounted = true;
    getThumbnailAsync(option.video, { time: 500, quality: 0.65 })
      .then(({ uri }) => {
        if (mounted) setThumbnail({ uri });
      }).catch(() => {});
    return () => { mounted = false; };
  }, [option.poster, option.video, posterFailed]);

  return <View style={[local.preview, { height, backgroundColor: colors.panelRaised }]}>
    {source
      ? <Image source={source} style={local.image} contentFit="contain" autoplay={false}
        onError={() => {
          if (source === thumbnail) setThumbnail(null);
          else setPosterFailed(true);
        }} />
      : <Icon name={option.video ? 'play' : 'file-text'} color={colors.muted} />}
  </View>;
}

export default function ArtPicker({ title = 'Background', addLabel = 'Add art',
  emptyText = 'Add art to choose a background.', options, selected, onSelect, onClose, reduceMotion, onAdd, onDelete }) {
  const { colors, styles } = useTheme();
  const { width, height } = useWindowDimensions();
  const dialogWidth = Math.min(640, width - 32);
  const tileWidth = Math.floor((dialogWidth - 32 - 16) / 3);
  const previewHeight = Math.round((tileWidth - 4) * 9 / 16);
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  async function edit(action) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    try {
      await action();
    } catch (error) {
      Alert.alert(title + ' settings', error.message || 'Could not update the library.');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  function close() {
    if (!pending.current) onClose();
  }
  function confirmDelete(option) {
    Alert.alert('Remove ' + option.name + '?', 'This removes the PhoneDeck copy. Your original file stays on your phone.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => edit(() => onDelete(option)) },
    ]);
  }
  return <Modal transparent animationType={reduceMotion ? 'none' : 'fade'} onRequestClose={close}
    statusBarTranslucent navigationBarTranslucent>
    <View style={local.overlay}>
      <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={close} />
      <View accessibilityViewIsModal style={[styles.card, { width: dialogWidth, height: Math.min(height - 32, 420) }]}>
        <View style={styles.split}>
          <Text accessibilityRole="header" style={styles.subheading}>{title}</Text>
          <View style={styles.row}><Button label={busy ? 'Working…' : addLabel} disabled={busy} onPress={() => edit(onAdd)} />
          <Button label={'Close ' + title.toLowerCase() + ' settings'} icon="x" iconOnly disabled={busy} onPress={close} /></View>
        </View>
        <FlatList data={options} keyExtractor={option => option.id} numColumns={3} initialNumToRender={6}
          style={local.list} windowSize={3} removeClippedSubviews={false}
          contentContainerStyle={local.grid} columnWrapperStyle={local.gridRow}
          ListEmptyComponent={<Text style={styles.label}>{emptyText}</Text>}
          renderItem={({ item: option }) => <View style={[local.tile,
            { width: tileWidth, borderColor: selected?.id === option.id ? colors.signal : colors.line }]}>
            <Pressable disabled={busy} accessibilityRole="radio"
              accessibilityLabel={option.name} accessibilityState={{ checked: selected?.id === option.id }}
              onPress={() => edit(() => onSelect(option))}>
              <ArtPreview option={option} height={previewHeight} />
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={'Remove ' + option.name}
              disabled={busy} onPress={() => confirmDelete(option)} style={local.remove}>
              <Text style={[styles.caption, { color: colors.danger }]}>Remove</Text>
            </Pressable>
          </View>} />
      </View>
    </View>
  </Modal>;
}

const local = StyleSheet.create({
  overlay: { flex: 1, padding: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.65)' },
  list: { flex: 1 },
  grid: { gap: 8 },
  gridRow: { gap: 8 },
  tile: { borderWidth: 2 },
  preview: { width: '100%', alignItems: 'center', justifyContent: 'center' },
  image: { width: '100%', height: '100%' },
  remove: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 5 },
});
