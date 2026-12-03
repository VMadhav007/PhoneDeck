import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, AppState, Keyboard, PanResponder, Pressable, StatusBar, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFonts } from 'expo-font';
import { useKeepAwake } from 'expo-keep-awake';
import { addVisibilityListener, setVisibilityAsync } from 'expo-navigation-bar';
import PagerView from 'react-native-pager-view';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { Dock, Metrics, Processes } from './DesktopViews';
import Clock from './Clock';
import Music from './Music';
import Monitor from './Monitor';
import { Button, DeckLayoutContext, fonts, Icon, ThemeContext, themes, useTheme } from './ui';

const pages = [
  { label: 'Dock', icon: 'grid' },
  { label: 'Music', icon: 'music' },
  { label: 'Metrics', icon: 'activity' },
  { label: 'Processes', icon: 'list' },
  { label: 'Monitor', icon: 'monitor' },
  { label: 'Clock', icon: 'clock' },
];
const clockPage = pages.length - 1;
const appearanceKey = 'appearance';
const navigationDuration = 5000;

function KeepAwake() {
  useKeepAwake('PhoneDeck', { suppressDeactivateWarnings: true });
  return null;
}

function ImmersiveSystemBars() {
  const { mode } = useTheme();
  useEffect(() => {
    let hideTimer;

    function hideNavigation() {
      if (AppState.currentState === 'background' || Keyboard.isVisible()) return;
      // Reapply the native flag even when the requested visibility has not changed.
      setVisibilityAsync('hidden').catch(() => {});
    }

    function restoreFullscreen() {
      StatusBar.setHidden(true);
      hideNavigation();
    }

    const focus = AppState.addEventListener('focus', restoreFullscreen);
    const appState = AppState.addEventListener('change', state => {
      if (state === 'active') restoreFullscreen();
      else clearTimeout(hideTimer);
    });
    const keyboard = Keyboard.addListener('keyboardDidHide', restoreFullscreen);
    const visibility = addVisibilityListener(({ visibility }) => {
      clearTimeout(hideTimer);
      // Let Android's edge gesture reveal the controls briefly.
      if (visibility === 'visible') hideTimer = setTimeout(hideNavigation, 3000);
    });
    restoreFullscreen();

    return () => {
      clearTimeout(hideTimer);
      focus.remove();
      appState.remove();
      keyboard.remove();
      visibility.remove();
    };
  }, []);

  return <StatusBar barStyle={mode === 'dark' ? 'light-content' : 'dark-content'} hidden translucent />;
}

function PhoneDeck({ onToggleMode }) {
  const { styles } = useTheme();
  const { width, height, fontScale } = useWindowDimensions();
  const [frame, setFrame] = useState(null);
  const contentWidth = frame?.width ?? width;
  const contentHeight = frame?.height ?? height;
  const landscape = width > height;
  const layout = useMemo(() => ({ contentWidth, landscape, height: contentHeight, fontScale }),
    [contentWidth, landscape, contentHeight, fontScale]);
  const pager = useRef(null);
  const paging = useRef(false);
  const pageSettledAt = useRef(-Infinity);
  const [page, setPage] = useState(0);
  const [foreground, setForeground] = useState(AppState.currentState !== 'background');
  const [hideClockControls, setHideClockControls] = useState(false);
  const [navigationVisible, setNavigationVisible] = useState(true);
  const navigationTimeout = useRef(null);
  const showNavigation = useCallback(() => {
    clearTimeout(navigationTimeout.current);
    setNavigationVisible(true);
    navigationTimeout.current = setTimeout(() => setNavigationVisible(false), navigationDuration);
  }, []);
  const hideNavigation = useCallback(() => {
    clearTimeout(navigationTimeout.current);
    setNavigationVisible(false);
  }, []);
  const toggleClockControls = useCallback(hidden => {
    setHideClockControls(hidden);
    if (hidden) hideNavigation();
    else showNavigation();
  }, [hideNavigation, showNavigation]);
  const [reduceMotion, setReduceMotion] = useState(false);
  const canUpdate = useCallback(() => !paging.current, []);
  const canOpenProcess = useCallback(() => !paging.current && performance.now() - pageSettledAt.current >= 150, []);
  const setSwipeEnabled = useCallback(enabled => pager.current?.setScrollEnabled(enabled), []);
  const navigate = useCallback(index => {
    if (reduceMotion) pager.current?.setPageWithoutAnimation(index);
    else pager.current?.setPage(index);
  }, [reduceMotion]);
  const openMusic = useCallback(() => navigate(1), [navigate]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => setForeground(state === 'active'));
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled().then(enabled => {
      if (mounted) setReduceMotion(enabled);
    }).catch(() => {});
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => {
      mounted = false;
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    if (!foreground) {
      paging.current = false;
      setSwipeEnabled(true);
    }
  }, [foreground, setSwipeEnabled]);

  useEffect(() => {
    if (foreground) showNavigation();
    else hideNavigation();
    return () => clearTimeout(navigationTimeout.current);
  }, [foreground, hideNavigation, showNavigation]);

  function onPageSelected({ nativeEvent: { position } }) {
    setPage(position);
    setSwipeEnabled(true);
  }

  function onPageScrollStateChanged({ nativeEvent: { pageScrollState } }) {
    if (paging.current && pageScrollState === 'idle') pageSettledAt.current = performance.now();
    paging.current = pageScrollState !== 'idle';
  }

  const screens = [
    <Dock active={foreground && page === 0} canUpdate={canUpdate} />,
    <Music active={foreground && page === 1} canUpdate={canUpdate} setSwipeEnabled={setSwipeEnabled} />,
    <Metrics active={foreground && page === 2} canUpdate={canUpdate} />,
    <Processes active={foreground && page === 3} canUpdate={canUpdate} canOpen={canOpenProcess} reduceMotion={reduceMotion} />,
    <Monitor active={foreground && page === 4} canUpdate={canUpdate} setSwipeEnabled={setSwipeEnabled} />,
    <Clock foreground={foreground} visible={page === clockPage} openMusic={openMusic}
      hideControls={hideClockControls} setHideControls={toggleClockControls} reduceMotion={reduceMotion} />,
  ];

  return (
    <SafeAreaView style={styles.app} edges={['left', 'right']}>
      <ImmersiveSystemBars />
      {foreground && <KeepAwake />}
      <View style={local.body} onLayout={({ nativeEvent: { layout: { width, height } } }) => setFrame({ width, height })}>
        <PagerView ref={pager} style={local.pager} initialPage={0} overScrollMode="never"
          offscreenPageLimit={2} onPageSelected={onPageSelected} onPageScrollStateChanged={onPageScrollStateChanged}>
          {screens.map((screen, index) => (
            <View key={pages[index].label} collapsable={false} style={local.page}
              pointerEvents={index === page ? 'auto' : 'none'}
              importantForAccessibility={index === page ? 'auto' : 'no-hide-descendants'}>
              <DeckLayoutContext.Provider value={layout}>{screen}</DeckLayoutContext.Provider>
            </View>
          ))}
        </PagerView>
        <NavigationDock page={page} visible={navigationVisible} compact={contentWidth < 400 || fontScale > 1.2}
          clean={page === clockPage && hideClockControls} reveal={showNavigation}
          navigate={navigate} onToggleMode={onToggleMode} />
      </View>
    </SafeAreaView>
  );
}

function NavigationDock({ page, visible, compact, clean, reveal, navigate, onToggleMode }) {
  const { mode, colors, styles } = useTheme();
  const swipe = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_, { dx, dy, numberActiveTouches }) =>
      numberActiveTouches === 1 && dy < -18 && -dy > Math.abs(dx) * 1.25,
    onPanResponderRelease: reveal,
  }), [reveal]);

  if (!visible) {
    return (
      <View pointerEvents="box-none" style={local.revealArea} {...swipe.panHandlers}>
        <View collapsable={false} style={local.revealStrip} />
        <Pressable accessibilityRole="button" accessibilityLabel="Show navigation"
          onPress={reveal} style={local.revealButton}>
          {!clean && <View style={[local.grip, { backgroundColor: colors.outline }]} />}
        </Pressable>
      </View>
    );
  }

  return (
    <View pointerEvents="box-none" style={local.dockPosition}>
      <View style={[local.dock, { borderColor: colors.outline, backgroundColor: colors.panel }]}>
        <View accessibilityRole="tablist" style={local.tabs}>
          {pages.map(({ label, icon }, index) => {
            const selected = index === page;
            return (
              <Pressable key={label} accessibilityRole="tab" accessibilityLabel={label}
                accessibilityState={{ selected }} onFocus={reveal} onPress={() => { navigate(index); reveal(); }}
                style={({ pressed, focused }) => [local.tab,
                  selected && { backgroundColor: colors.panelRaised, borderColor: colors.signal },
                  focused && { backgroundColor: colors.panelRaised }, pressed && { opacity: 0.6 }]}>
                <Icon name={icon} size={24} color={selected ? colors.signal : colors.muted} />
                {!compact && <Text numberOfLines={1} style={[
                  styles.caption, local.tabLabel, selected && { color: colors.text },
                ]}>{label}</Text>}
              </Pressable>
            );
          })}
        </View>
        <Button label={mode === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          icon={mode === 'dark' ? 'sun' : 'moon'} iconOnly onPress={() => { onToggleMode(); reveal(); }}
          style={[local.modeButton, { borderColor: colors.line }]} />
      </View>
    </View>
  );
}

export default function App() {
  const [mode, setMode] = useState(null);
  const [fontsLoaded, fontError] = useFonts({
    [fonts.body]: require('../assets/fonts/Inter-Text-Regular.ttf'),
    [fonts.heading]: require('../assets/fonts/Inter-Display-Light.ttf'),
    [fonts.mono]: require('../assets/fonts/SpaceMono-Regular.ttf'),
    [fonts.display]: require('../assets/fonts/Doto-Clock.ttf'),
  });
  useEffect(() => {
    AsyncStorage.getItem(appearanceKey).then(saved => setMode(saved === 'light' ? 'light' : 'dark'))
      .catch(() => setMode('dark'));
  }, []);

  function toggleMode() {
    const next = mode === 'dark' ? 'light' : 'dark';
    setMode(next);
    AsyncStorage.setItem(appearanceKey, next).catch(() => {});
  }

  if (!mode || (!fontsLoaded && !fontError)) return <View style={themes.dark.styles.app} />;
  return (
    <ThemeContext.Provider value={themes[mode]}>
      <SafeAreaProvider><PhoneDeck onToggleMode={toggleMode} /></SafeAreaProvider>
    </ThemeContext.Provider>
  );
}

const local = StyleSheet.create({
  body: { flex: 1 },
  pager: { flex: 1 },
  page: { width: '100%', height: '100%' },
  revealArea: { position: 'absolute', bottom: 0, left: 0, right: 0, height: 48, alignItems: 'center' },
  revealStrip: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 26 },
  revealButton: { width: 96, height: 48,
    alignItems: 'center', justifyContent: 'flex-end', paddingBottom: 8 },
  grip: { width: 36, height: 4, borderRadius: 2 },
  dockPosition: { position: 'absolute', bottom: 8, left: 8, right: 8, alignItems: 'center' },
  dock: { flexDirection: 'row', alignItems: 'center', width: '100%', maxWidth: 570,
    padding: 4, gap: 4, borderWidth: 1, borderRadius: 8 },
  tabs: { flex: 1, flexDirection: 'row' },
  tab: { flex: 1, minHeight: 48, padding: 4,
    alignItems: 'center', justifyContent: 'center', gap: 3, borderTopWidth: 2, borderColor: 'transparent' },
  tabLabel: { fontFamily: fonts.body, fontSize: 11, letterSpacing: 0.2 },
  modeButton: { backgroundColor: 'transparent', borderWidth: 0, borderLeftWidth: 1, borderRadius: 0 },
});
