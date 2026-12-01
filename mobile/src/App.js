import React, { useEffect, useState } from 'react';
import { AppState, BackHandler, StatusBar, StyleSheet, Switch, Text, View } from 'react-native';
import { useKeepAwake } from 'expo-keep-awake';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { useFeed } from './bridge';
import { Dock, Metrics, Music, Processes } from './DesktopViews';
import Clock, { useClock } from './Clock';
import { Button, colors, styles } from './ui';

const tabs = [
  ['Dock', 'App Dock'],
  ['Music', 'Music'],
  ['Metrics', 'PC metrics'],
  ['Processes', 'Processes'],
  ['Clock', 'Clock'],
];

function KeepAwake() {
  useKeepAwake('PhoneDeck', { suppressDeactivateWarnings: true });
  return null;
}

function PhoneDeck() {
  const [tab, setTab] = useState('Dock');
  const [awake, setAwake] = useState(true);
  const [foreground, setForeground] = useState(AppState.currentState !== 'background');
  const [full, setFull] = useState(false);
  const connection = useFeed('/connection', foreground, 2500);
  const clock = useClock(foreground, tab === 'Clock');

  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => setForeground(state === 'active'));
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (!full) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      setFull(false);
      return true;
    });
    return () => subscription.remove();
  }, [full]);

  function select(next) {
    setFull(false);
    setTab(next);
  }

  const heading = tabs.find(([key]) => key === tab)[1];
  return (
    <SafeAreaView style={styles.app} edges={full ? ['left', 'right'] : undefined}>
      <StatusBar barStyle="light-content" hidden={full} />
      {awake && foreground && <KeepAwake />}
      <View style={styles.frame}>
        {!full && (
          <View style={[styles.split, local.header]}>
            <View style={{ flex: 1 }}>
              <Text style={local.brand}>PhoneDeck</Text>
              <Text style={connection.data ? local.online : styles.muted}>
                {connection.data ? 'USB connected' : connection.error ? 'Desktop bridge offline' : 'Connecting over USB…'}
              </Text>
            </View>
            <View style={styles.row}>
              <Text style={styles.muted}>Stay awake</Text>
              <Switch accessibilityLabel="Stay awake" value={awake} onValueChange={setAwake}
                trackColor={{ true: '#478978' }} thumbColor={awake ? colors.accent : '#c3ccd3'} />
            </View>
          </View>
        )}
        {!full && <Text accessibilityRole="header" style={[styles.heading, local.heading]}>{heading}</Text>}
        <View style={{ flex: 1 }}>
          {tab === 'Dock' && <Dock connection={connection} />}
          {tab === 'Music' && <Music active={foreground} />}
          {tab === 'Metrics' && <Metrics active={foreground} />}
          {tab === 'Processes' && <Processes active={foreground} />}
          {tab === 'Clock' && (
            <Clock clock={clock} full={full} setFull={setFull} openMusic={() => select('Music')} />
          )}
        </View>
        {!full && (
          <View style={local.nav}>
            {tabs.map(([key]) => (
              <Button key={key} role="tab" label={key} selected={tab === key}
                onPress={() => select(key)} style={local.tab} />
            ))}
          </View>
        )}
      </View>
    </SafeAreaView>
  );
}

export default function App() {
  return <SafeAreaProvider><PhoneDeck /></SafeAreaProvider>;
}

const local = StyleSheet.create({
  header: { paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: 1, borderColor: colors.line },
  brand: { fontSize: 18, fontWeight: '800', color: colors.text },
  online: { color: colors.accent, fontSize: 13 },
  heading: { marginHorizontal: 16, marginTop: 12 },
  nav: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 4,
    paddingHorizontal: 8, paddingVertical: 7, borderTopWidth: 1, borderColor: colors.line },
  tab: { flexGrow: 1, paddingHorizontal: 7 },
});
