import React, { useState } from 'react';
import { Modal, PermissionsAndroid, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { checkWifiConnection, setWifiConnection, wifiConnection } from './bridge';
import { PixelView } from './PixelBorder';
import { Button, Message, PixelInput, useTheme } from './ui';

export const connectionStorageKey = 'desktopWifiConnection';

export default function ConnectionSettings({ onClose, onChange, reduceMotion }) {
  const { styles, colors } = useTheme();
  const [address, setAddress] = useState(wifiConnection()?.address ?? '');
  const [key, setKey] = useState(wifiConnection()?.key ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  function dismiss() {
    if (!busy) onClose();
  }

  async function select(useWifi) {
    const [host, port = '8765', ...extra] = address.trim().split(':');
    const octets = host.split('.');
    const validHost = octets.length === 4 && octets.every(part =>
      /^(0|[1-9]\d{0,2})$/.test(part) && Number(part) <= 255)
      && !['0', '127'].includes(octets[0]) && Number(octets[0]) < 224;
    const validPort = /^[1-9]\d{0,4}$/.test(port) && Number(port) <= 65535;
    const trimmedKey = key.trim().toLowerCase();
    if (useWifi && (!validHost || !validPort || extra.length || !/^[a-f0-9]{32}$/.test(trimmedKey))) {
      setError('Enter the IPv4 address, port, and key shown by the desktop bridge.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const connection = useWifi ? { address: host + ':' + port, key: trimmedKey } : null;
      if (connection) {
        if (Platform.OS === 'android' && Platform.Version >= 37) {
          const permission = await PermissionsAndroid.request('android.permission.ACCESS_LOCAL_NETWORK');
          if (permission !== PermissionsAndroid.RESULTS.GRANTED) {
            throw new Error('Allow local network access in Android settings to connect over Wi-Fi.');
          }
        }
        await checkWifiConnection(connection);
        await AsyncStorage.setItem(connectionStorageKey, JSON.stringify(connection));
      } else {
        await AsyncStorage.removeItem(connectionStorageKey);
      }
      setWifiConnection(connection);
      onChange();
      onClose();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal transparent animationType={reduceMotion ? 'none' : 'fade'} onRequestClose={dismiss}
      statusBarTranslucent navigationBarTranslucent supportedOrientations={['landscape']}>
      <SafeAreaView style={local.overlay}>
        <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={dismiss} />
        <PixelView accessibilityViewIsModal style={[styles.card, local.dialog]}>
          <View style={styles.split}>
            <Text accessibilityRole="header" style={styles.subheading}>Desktop connection</Text>
            <Button label="Close desktop connection" icon="x" iconOnly disabled={busy} onPress={dismiss}
              style={local.close} />
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" style={local.scroll} contentContainerStyle={local.form}>
            <Text style={styles.muted}>Enter the address and pairing key shown by the desktop bridge.</Text>
            <PixelInput accessibilityLabel="PC address and port" placeholder="192.168.1.20:8765"
              placeholderTextColor={colors.muted} autoCapitalize="none" autoCorrect={false} value={address} onChangeText={setAddress} />
            <PixelInput accessibilityLabel="Wi-Fi pairing key" placeholder="Wi-Fi pairing key"
              placeholderTextColor={colors.muted} autoCapitalize="none" autoCorrect={false} secureTextEntry value={key} onChangeText={setKey} />
            <Message error>{error}</Message>
            <View style={[styles.row, local.actions]}>
              <Button label="Use USB" disabled={busy} onPress={() => select(false)} />
              <Button label={busy ? 'Connecting…' : 'Connect over Wi-Fi'} accent disabled={busy} onPress={() => select(true)} />
            </View>
          </ScrollView>
        </PixelView>
      </SafeAreaView>
    </Modal>
  );
}

const local = StyleSheet.create({
  overlay: { flex: 1, padding: 12, alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.65)' },
  dialog: { width: '100%', maxWidth: 384, maxHeight: '100%', flexShrink: 1, padding: 12, gap: 8 },
  close: { minWidth: 44, minHeight: 44, padding: 6 },
  scroll: { flexGrow: 0, flexShrink: 1 },
  form: { gap: 8 },
  actions: { justifyContent: 'flex-end' },
});
