import React, { useState } from 'react';
import { Modal, PermissionsAndroid, Platform, ScrollView, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { checkWifiConnection, setWifiConnection, wifiConnection } from './bridge';
import { Button, Message, PixelInput, useTheme } from './ui';

export const connectionStorageKey = 'desktopWifiConnection';

export default function ConnectionSettings({ onClose, onChange }) {
  const { styles, colors } = useTheme();
  const [address, setAddress] = useState(wifiConnection()?.address ?? '');
  const [key, setKey] = useState(wifiConnection()?.key ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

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
    <Modal visible onRequestClose={busy ? undefined : onClose} supportedOrientations={['landscape']}>
      <SafeAreaView style={styles.app}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, gap: 12 }}>
          <Text accessibilityRole="header" style={styles.heading}>Desktop connection</Text>
          <Text style={styles.label}>Use the address and key printed by the PC. Both devices must be on the same trusted network.</Text>
          <PixelInput accessibilityLabel="PC address and port" placeholder="192.168.1.20:8765"
            placeholderTextColor={colors.muted} autoCapitalize="none" autoCorrect={false} value={address} onChangeText={setAddress} />
          <PixelInput accessibilityLabel="Wi-Fi pairing key" placeholder="Wi-Fi pairing key"
            placeholderTextColor={colors.muted} autoCapitalize="none" autoCorrect={false} secureTextEntry value={key} onChangeText={setKey} />
          <Message error>{error}</Message>
          <Button label={busy ? 'Connecting…' : 'Connect over Wi-Fi'} disabled={busy} onPress={() => select(true)} />
          <Button label="Use USB" disabled={busy} onPress={() => select(false)} />
          <Button label="Close" disabled={busy} onPress={onClose} />
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}
