import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, AppState, Keyboard, Pressable, StatusBar, StyleSheet, View } from 'react-native';
import { useKeepAwake } from 'expo-keep-awake';
import { addVisibilityListener, setVisibilityAsync } from 'expo-navigation-bar';
import PagerView from 'react-native-pager-view';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { Dock, Metrics, Music, Processes } from './DesktopViews';
import Clock from './Clock';
import { colors, styles } from './ui';

const pageNames = ['App Dock', 'Music', 'PC Metrics', 'Processes', 'Clock'];
const clockPage = pageNames.length - 1;
const indicatorSpacing = 36;
const indicatorWidth = 17;
const AnimatedPager = Animated.createAnimatedComponent(PagerView);

function KeepAwake() {
  useKeepAwake('PhoneDeck', { suppressDeactivateWarnings: true });
  return null;
}

function ImmersiveSystemBars() {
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

  return <StatusBar barStyle="light-content" hidden />;
}

function PhoneDeck() {
  const pager = useRef(null);
  const indicatorOpacity = useRef(new Animated.Value(0)).current;
  const scrollPage = useRef(new Animated.Value(0)).current;
  const scrollFraction = useRef(new Animated.Value(0)).current;
  const dragging = useRef(false);
  const paging = useRef(false);
  const pageSettledAt = useRef(-Infinity);
  const [page, setPage] = useState(0);
  const [foreground, setForeground] = useState(AppState.currentState !== 'background');
  const [showIndicators, setShowIndicators] = useState(false);
  const canUpdate = useCallback(() => !paging.current, []);
  const canOpenProcess = useCallback(() => !paging.current && performance.now() - pageSettledAt.current >= 150, []);
  const setSwipeEnabled = useCallback(enabled => pager.current?.setScrollEnabled(enabled), []);
  const openMusic = useCallback(() => pager.current?.setPage(1), []);
  const onPageScroll = useMemo(() => Animated.event(
    [{ nativeEvent: { position: scrollPage, offset: scrollFraction } }],
    { useNativeDriver: true },
  ), [scrollFraction, scrollPage]);
  const indicatorOffset = useMemo(
    () => Animated.multiply(Animated.add(scrollPage, scrollFraction), indicatorSpacing),
    [scrollFraction, scrollPage],
  );

  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => setForeground(state === 'active'));
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (!foreground) {
      dragging.current = false;
      paging.current = false;
      setSwipeEnabled(true);
      indicatorOpacity.setValue(0);
      setShowIndicators(false);
    }
    return () => indicatorOpacity.stopAnimation();
  }, [foreground, indicatorOpacity, setSwipeEnabled]);

  function onPageSelected({ nativeEvent: { position } }) {
    setPage(position);
    setSwipeEnabled(true);
  }

  function onPageScrollStateChanged({ nativeEvent: { pageScrollState } }) {
    if (paging.current && pageScrollState === 'idle') pageSettledAt.current = performance.now();
    paging.current = pageScrollState !== 'idle';
    if (pageScrollState === 'dragging') {
      dragging.current = true;
      indicatorOpacity.setValue(1);
      setShowIndicators(true);
    } else if (pageScrollState === 'idle' && dragging.current) {
      dragging.current = false;
      Animated.timing(indicatorOpacity, {
        toValue: 0,
        delay: 850,
        duration: 150,
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (finished) setShowIndicators(false);
      });
    }
  }

  const screens = [
    <Dock active={foreground && page === 0} canUpdate={canUpdate} />,
    <Music active={foreground && page === 1} canUpdate={canUpdate} setSwipeEnabled={setSwipeEnabled} />,
    <Metrics active={foreground && page === 2} canUpdate={canUpdate} />,
    <Processes active={foreground && page === 3} canUpdate={canUpdate} canOpen={canOpenProcess} />,
    <Clock foreground={foreground} visible={page === clockPage} openMusic={openMusic} />,
  ];

  return (
    <SafeAreaView style={styles.app}>
      <ImmersiveSystemBars />
      {foreground && <KeepAwake />}
      <View style={styles.frame}>
        <AnimatedPager ref={pager} style={local.pager} initialPage={0} overScrollMode="never"
          offscreenPageLimit={2} onPageSelected={onPageSelected}
          onPageScroll={onPageScroll} onPageScrollStateChanged={onPageScrollStateChanged}>
          {screens.map((screen, index) => (
            <View key={pageNames[index]} collapsable={false} style={local.page}
              pointerEvents={index === page ? 'auto' : 'none'}
              importantForAccessibility={index === page ? 'auto' : 'no-hide-descendants'}>
              {screen}
            </View>
          ))}
        </AnimatedPager>
        <Animated.View pointerEvents={showIndicators ? 'box-none' : 'none'}
          importantForAccessibility={showIndicators ? 'auto' : 'no-hide-descendants'}
          style={[local.indicators, { opacity: indicatorOpacity }]}>
            {pageNames.map((name, index) => (
              <Pressable key={name} accessibilityRole="button" accessibilityLabel={name}
                accessibilityState={{ selected: index === page }} style={local.indicatorButton}
                onPress={() => pager.current?.setPage(index)}>
                <View style={local.dot} />
              </Pressable>
            ))}
          <Animated.View pointerEvents="none"
            style={[local.activeDot, { transform: [{ translateX: indicatorOffset }] }]} />
        </Animated.View>
      </View>
    </SafeAreaView>
  );
}

export default function App() {
  return <SafeAreaProvider><PhoneDeck /></SafeAreaProvider>;
}

const local = StyleSheet.create({
  pager: { flex: 1 },
  page: { width: '100%', height: '100%' },
  indicators: { position: 'absolute', alignSelf: 'center', bottom: 8,
    flexDirection: 'row', alignItems: 'center', borderRadius: 15, backgroundColor: '#101419e6' },
  indicatorButton: { width: indicatorSpacing, height: 30, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.muted, opacity: 0.45 },
  activeDot: { position: 'absolute', top: 12, left: (indicatorSpacing - indicatorWidth) / 2, width: indicatorWidth,
    height: 6, borderRadius: 3, backgroundColor: colors.accent },
});
