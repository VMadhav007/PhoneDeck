import React, { useRef, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { Button, Icon, useTheme } from './ui';

export default function ArtPicker({ title = 'Background', addLabel = 'Add art',
  emptyText = 'Add art to choose a background.', options, selected, onSelect, onClose, reduceMotion, onAdd, onDelete }) {
  const { colors, styles } = useTheme();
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
      <View accessibilityViewIsModal style={[styles.card, local.dialog]}>
        <View style={styles.split}>
          <Text accessibilityRole="header" style={styles.subheading}>{title}</Text>
          <View style={styles.row}><Button label={busy ? 'Working…' : addLabel} disabled={busy} onPress={() => edit(onAdd)} />
          <Button label={'Close ' + title.toLowerCase() + ' settings'} icon="x" iconOnly disabled={busy} onPress={close} /></View>
        </View>
        <ScrollView contentContainerStyle={local.grid}>
          {options.length === 0 && <Text style={styles.label}>{emptyText}</Text>}
          {options.map(option => <View key={option.id} style={[local.tile,
            { borderColor: selected?.id === option.id ? colors.signal : colors.line }]}>
            <Pressable disabled={busy} accessibilityRole="radio"
            accessibilityLabel={option.name} accessibilityState={{ checked: selected?.id === option.id }}
            onPress={() => edit(() => onSelect(option))}>
            {option.poster
              ? <Image source={option.poster} style={local.preview} contentFit="cover" autoplay={false} />
              : <View style={[local.preview, local.videoPreview, { backgroundColor: colors.panelRaised }]}>
                <Icon name="play" color={colors.muted} />
              </View>}
            <Text style={[styles.label, local.label]}>{option.name}</Text>
          </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={'Remove ' + option.name}
              disabled={busy} onPress={() => confirmDelete(option)} style={local.remove}>
              <Text style={[styles.caption, { color: colors.danger }]}>Remove</Text>
            </Pressable>
          </View>)}
        </ScrollView>
      </View>
    </View>
  </Modal>;
}

const local = StyleSheet.create({
  overlay: { flex: 1, padding: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.65)' },
  dialog: { width: '100%', maxWidth: 640, maxHeight: '100%', flexShrink: 1 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tile: { width: '30%', minWidth: 100, flexGrow: 0, borderWidth: 2 },
  preview: { width: '100%', aspectRatio: 3 },
  videoPreview: { alignItems: 'center', justifyContent: 'center' },
  remove: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 5 },
  label: { padding: 5, fontSize: 13 },
});
