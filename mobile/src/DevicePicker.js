import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { send } from './bridge';
import { PixelPressable, PixelView } from './PixelBorder';
import PixelLoader from './PixelLoader';
import { Button, Icon, Message, PixelInput, useTheme } from './ui';

const pickers = {
  wifi: { title: 'Wi-Fi networks', icon: 'wifi', empty: 'No networks found.' },
  bluetooth: { title: 'Bluetooth devices', icon: 'bluetooth', empty: 'No devices found. Put your device in pairing mode and scan again.' },
  audio: { title: 'Audio output', icon: 'volume-2', empty: 'No desktop audio outputs found.' },
};

function ScanningStatus({ reduceMotion }) {
  const { styles } = useTheme();
  const [dots, setDots] = useState(1);
  useEffect(() => {
    if (reduceMotion) return;
    const timer = setInterval(() => setDots(count => count % 3 + 1), 400);
    return () => clearInterval(timer);
  }, [reduceMotion]);

  const count = reduceMotion ? 3 : dots;
  return <Text accessibilityLabel="Scanning" accessibilityLiveRegion="polite" style={styles.muted}>
    Scanning {'.'.repeat(count)}<Text style={local.hiddenDots}>{'.'.repeat(3 - count)}</Text>
  </Text>;
}

export default function DevicePicker({ kind, onClose, onOpenSettings, reduceMotion }) {
  const { colors, styles } = useTheme();
  const { title, icon, empty } = pickers[kind];
  const popup = kind === 'wifi' || kind === 'bluetooth';
  const mounted = useRef(false);
  const pending = useRef(false);
  const [items, setItems] = useState([]);
  const [busy, setBusy] = useState(popup ? 'Scanning…' : 'Loading…');
  const [error, setError] = useState('');
  const [network, setNetwork] = useState(null);
  const [password, setPassword] = useState('');

  const request = useCallback(async (action, item, secret = '') => {
    if (pending.current) return;
    pending.current = true;
    setError('');
    setBusy(action === 'scan' ? (kind === 'audio' ? 'Loading…' : 'Scanning…') :
      kind === 'bluetooth' && !item.paired ? 'Pairing… Check the desktop for a pairing prompt.' :
        kind === 'audio' ? 'Switching output…' : 'Connecting…');
    try {
      const fields = [['kind', kind], ['action', action]];
      if (item) fields.push(['id', item.id]);
      if (secret) fields.push(['password', secret]);
      const result = await send('/devices', fields);
      if (mounted.current) {
        setItems(result.items);
        setNetwork(null);
        setPassword('');
      }
    } catch (failure) {
      if (mounted.current) setError(failure.message);
    } finally {
      pending.current = false;
      if (mounted.current) setBusy('');
    }
  }, [kind]);

  useEffect(() => {
    mounted.current = true;
    request('scan');
    return () => { mounted.current = false; };
  }, [request]);

  function choose(item) {
    if (pending.current || item.selected || item.selectable === false) return;
    setError('');
    if (item.passwordRequired) {
      setNetwork(item);
      setPassword('');
    } else {
      request('select', item);
    }
  }

  return (
    <Modal visible transparent={popup} statusBarTranslucent navigationBarTranslucent
      animationType={reduceMotion ? 'none' : 'fade'} onRequestClose={onClose}>
      <SafeAreaView style={popup ? local.overlay : styles.app}>
        {popup && <Pressable accessible={false} importantForAccessibility="no-hide-descendants"
          style={StyleSheet.absoluteFill} onPress={onClose} />}
        <PixelView accessibilityViewIsModal={popup}
          style={popup ? [styles.card, local.popup] : [styles.frame, styles.content, local.frame]}>
          <View style={styles.split}>
            <Text accessibilityRole="header" style={[styles.heading, local.title]} numberOfLines={1}>{title}</Text>
            <View style={styles.row}>
              {onOpenSettings && <Button label="Desktop settings" icon="sliders" iconOnly
                disabled={Boolean(busy)} onPress={onOpenSettings} />}
              <Button label={popup ? 'Scan again' : 'Refresh'} icon={popup ? 'scan' : undefined}
                iconOnly={popup} accent={popup} disabled={Boolean(busy) || Boolean(network)}
                onPress={() => request('scan')} />
              <Button label="Close device picker" icon="x" iconOnly onPress={onClose} />
            </View>
          </View>
          <Message error>{error}</Message>
          {busy ? (
            <View style={local.status}>
              <PixelLoader reduceMotion={reduceMotion} />
              {busy === 'Scanning…' ? <ScanningStatus reduceMotion={reduceMotion} /> :
                <Text accessibilityLiveRegion="polite" style={styles.muted}>{busy}</Text>}
            </View>
          ) : network ? (
            <ScrollView style={local.formScroll} keyboardShouldPersistTaps="handled">
              <PixelView style={[styles.card, local.form]}>
                <Text style={styles.label}>{network.label}</Text>
                <PixelInput accessibilityLabel="Wi-Fi password" placeholder="Wi-Fi password"
                  placeholderTextColor={colors.muted} value={password}
                  secureTextEntry autoCapitalize="none" autoCorrect={false} maxLength={64}
                  onChangeText={setPassword} onSubmitEditing={() => {
                    if (password) request('select', network, password);
                  }} />
                <View style={styles.row}>
                  <Button label="Connect" disabled={!password} onPress={() => request('select', network, password)} />
                  <Button label="Back" onPress={() => { setNetwork(null); setPassword(''); setError(''); }} />
                </View>
              </PixelView>
            </ScrollView>
          ) : (
            <FlatList data={items} keyExtractor={item => item.id} keyboardShouldPersistTaps="handled"
              contentContainerStyle={local.list}
              ListEmptyComponent={error ? null : <Message>{empty}</Message>}
              renderItem={({ item }) => {
                const disabled = item.selected || item.selectable === false;
                const color = item.selected ? colors.signal : colors.muted;
                return (
                  <PixelPressable accessibilityRole="button" accessibilityState={{ selected: item.selected, disabled }}
                    disabled={disabled} onPress={() => choose(item)}
                    style={({ pressed, focused }) => [styles.dockTile, local.tile,
                      item.selected && { borderColor: colors.signal },
                      (pressed || focused) && styles.dockTilePressed]}>
                    <Icon name={icon} color={color} />
                    <View style={local.identity}>
                      <Text style={styles.label} numberOfLines={1}>{item.label}</Text>
                      {item.detail && <Text style={styles.caption}>{item.detail}</Text>}
                    </View>
                    {item.strength != null && <Text style={styles.readout}>{item.strength}%</Text>}
                    {item.selected && <Icon name="check" color={color} size={18} />}
                  </PixelPressable>
                );
              }} />
          )}
        </PixelView>
      </SafeAreaView>
    </Modal>
  );
}

const local = StyleSheet.create({
  overlay: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20,
    backgroundColor: '#00000099' },
  popup: { width: '100%', maxWidth: 560, height: '88%', maxHeight: 480, padding: 12, gap: 8 },
  frame: { maxWidth: 920, paddingVertical: 12, gap: 8 },
  title: { flexShrink: 1, fontSize: 32, lineHeight: 36 },
  status: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8 },
  hiddenDots: { color: 'transparent' },
  list: { gap: 8, paddingBottom: 8 },
  tile: { flexDirection: 'row', justifyContent: 'flex-start', minHeight: 54, gap: 10 },
  identity: { flex: 1, minWidth: 0, gap: 4 },
  formScroll: { flex: 1 },
  form: { maxWidth: 440, width: '100%', alignSelf: 'center' },
});
