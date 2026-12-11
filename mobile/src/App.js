import React, { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, AppState, BackHandler, Easing, I18nManager, Keyboard, PanResponder, Pressable, StatusBar, StyleSheet, Text, View, useAnimatedValue, useWindowDimensions } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFonts } from 'expo-font';
import { useKeepAwake } from 'expo-keep-awake';
import { addVisibilityListener, setVisibilityAsync } from 'expo-navigation-bar';
import PagerView from 'react-native-pager-view';
import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Dock } from './DesktopViews';
import Clock from './Clock';
import ConnectionSettings, { connectionStorageKey } from './ConnectionSettings';
import { setWifiConnection } from './bridge';
import ArtPicker from './ArtPicker';
import { choices, emptyLibrary, eraseCopies, eraseCopy, pickArt, plain } from './artLibrary';
import KnightBackground from './KnightBackground';
import MediaDock from './MediaDock';
import MetricsDeck from './MetricsDeck';
import Music from './Music';
import Monitor from './Monitor';
import { panelMotionForDock } from './PanelFrame';
import { PixelView } from './PixelBorder';
import { Button, DeckLayoutContext, fonts, Icon, PixelUnderline, ThemeContext, themes, useTheme } from './ui';

const pages = [
  { label: 'Dock', icon: 'grid' },
  { label: 'Music', icon: 'music' },
  { label: 'Clock', icon: 'clock' },
  { label: 'Media', icon: 'play' },
  { label: 'Monitor', icon: 'monitor' },
  { label: 'Metrics', icon: 'activity' },
];
const musicPage = 1;
const clockPage = 2;
const mediaPage = 3;
const monitorPage = 4;
const metricsPage = 5;
const appearanceKey = 'appearance';
const dockBottom = 8;
const clockGripHeight = 18;
const landscapeEdges = ['left', 'right'];
const AnimatedPagerView = Animated.createAnimatedComponent(PagerView);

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

function PhoneDeck({ onToggleMode, background, onBackground, options, onAdd, onDelete }) {
  const [connectionOpen, setConnectionOpen] = useState(false);
  const [connectionRevision, setConnectionRevision] = useState(0);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const theme = useTheme();
  const [settledTheme, setSettledTheme] = useState(theme);
  const offscreenTheme = useDeferredValue(settledTheme);
  useEffect(() => {
    if (settledTheme === theme) return;
    const timer = setTimeout(() => setSettledTheme(theme), 150);
    return () => clearTimeout(timer);
  }, [theme, settledTheme]);
  const { width, height, fontScale } = useWindowDimensions();
  const [frame, setFrame] = useState(null);
  const onBodyLayout = useCallback(({ nativeEvent: { layout: { width, height } } }) => {
    setFrame(previous => previous?.width === width && previous?.height === height ? previous : { width, height });
  }, []);
  const contentWidth = frame?.width ?? width;
  const contentHeight = frame?.height ?? height;
  const landscape = width > height;
  const { left, right } = useSafeAreaInsets();
  const layout = useMemo(() => ({ contentWidth, landscape, height: contentHeight, fontScale }),
    [contentWidth, landscape, contentHeight, fontScale]);
  const insetLayout = useMemo(() => ({ ...layout, contentWidth: Math.max(1, contentWidth - left - right) }),
    [layout, contentWidth, left, right]);
  const pager = useRef(null);
  const scrollPosition = useAnimatedValue(0);
  const scrollOffset = useAnimatedValue(0);
  const dockPosition = useMemo(() => Animated.add(scrollPosition, scrollOffset), [scrollPosition, scrollOffset]);
  const pageOpacity = useMemo(() => pages.map((_, index) => dockPosition.interpolate({
    inputRange: [index - 1, index, index + 1],
    outputRange: [0.86, 1, 0.86],
    extrapolate: 'clamp',
  })), [dockPosition]);
  const onPageScroll = useMemo(() => Animated.event(
    [{ nativeEvent: { position: scrollPosition, offset: scrollOffset } }],
    { useNativeDriver: true },
  ), [scrollPosition, scrollOffset]);
  const paging = useRef(false);
  const selectedPage = useRef(0);
  const pageSettledAt = useRef(-Infinity);
  const [page, setPage] = useState(0);
  const [pageMoving, setPageMoving] = useState(false);
  const [foreground, setForeground] = useState(() => AppState.currentState == null || AppState.currentState === 'active');
  const [lyricsOpen, setLyricsOpen] = useState(false);
  const [hideClockControls, setHideClockControls] = useState(false);
  const [hideMediaControls, setHideMediaControls] = useState(false);
  const [dockVisible, setDockVisible] = useState(true);
  const clockFullscreen = page === clockPage && hideClockControls;
  const mediaFullscreen = page === mediaPage && hideMediaControls;
  const lyricsFullscreen = page === musicPage && lyricsOpen;
  const fullscreen = clockFullscreen || mediaFullscreen || lyricsFullscreen;
  const navigationVisible = dockVisible && !fullscreen;
  const navigationProgress = useAnimatedValue(navigationVisible ? 1 : 0);
  const desktopPanelMotion = useMemo(() => panelMotionForDock(navigationProgress), [navigationProgress]);
  const roundPanelMotion = useMemo(() => panelMotionForDock(navigationProgress, 0.94), [navigationProgress]);
  const clockPanelMotion = useMemo(() => panelMotionForDock(navigationProgress, 0.94, 0), [navigationProgress]);
  const showNavigation = useCallback(() => {
    setDockVisible(true);
    setLyricsOpen(false);
    setHideClockControls(false);
    setHideMediaControls(false);
  }, []);
  const hideNavigation = useCallback(() => setDockVisible(false), []);
  const [reduceMotion, setReduceMotion] = useState(false);
  const tint = useAnimatedValue(theme.mode === 'light' ? 0.85 : 0);
  const switchTheme = useCallback(() => {
    const target = theme.mode === 'dark' ? 0.85 : 0;
    if (reduceMotion) tint.setValue(target);
    else Animated.timing(tint, {
      toValue: target, duration: 110, easing: Easing.out(Easing.quad),
      useNativeDriver: true, isInteraction: false,
    }).start();
    onToggleMode();
  }, [onToggleMode, reduceMotion, theme.mode, tint]);
  const openSettings = useCallback(() => setSettingsOpen(true), []);
  const openConnection = useCallback(() => setConnectionOpen(true), []);

  const canUpdate = useCallback(() => !paging.current, []);
  const canOpenProcess = useCallback(() => !paging.current && performance.now() - pageSettledAt.current >= 150, []);
  const swipeEnabled = useRef(true);
  const setSwipeEnabled = useCallback(enabled => {
    if (!pager.current || swipeEnabled.current === enabled) return;
    swipeEnabled.current = enabled;
    pager.current.setScrollEnabled(enabled);
  }, []);
  useEffect(() => {
    if (page === mediaPage) setSwipeEnabled(!mediaFullscreen);
  }, [mediaFullscreen, page, setSwipeEnabled]);
  const navigate = useCallback(index => {
    if (reduceMotion) pager.current?.setPageWithoutAnimation(index);
    else pager.current?.setPage(index);
  }, [reduceMotion]);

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
      setPageMoving(false);
      setPage(selectedPage.current);
      setSwipeEnabled(!mediaFullscreen);
    }
  }, [foreground, mediaFullscreen, setSwipeEnabled]);

  const onPageSelected = useCallback(({ nativeEvent: { position } }) => {
    selectedPage.current = position;
    if (!paging.current) {
      setPage(position);
      setSwipeEnabled(!mediaFullscreen);
    }
  }, [mediaFullscreen, setSwipeEnabled]);

  const onPageScrollStateChanged = useCallback(({ nativeEvent: { pageScrollState } }) => {
    const settled = paging.current && pageScrollState === 'idle';
    paging.current = pageScrollState !== 'idle';
    if (lyricsFullscreen || !paging.current) setPageMoving(paging.current);
    if (settled) {
      pageSettledAt.current = performance.now();
      setPage(selectedPage.current);
      setSwipeEnabled(!mediaFullscreen);
    }
  }, [lyricsFullscreen, mediaFullscreen, setSwipeEnabled]);

  useEffect(() => {
    if (page !== musicPage) setLyricsOpen(false);
  }, [page]);

  const musicVisible = foreground && page === musicPage && !settingsOpen && !connectionOpen;
  const mediaActive = foreground && page === mediaPage && !settingsOpen && !connectionOpen;

  const screens = [
    <Dock active={foreground && page === 0} canUpdate={canUpdate} reduceMotion={reduceMotion} />,
    <Music active={musicVisible && !pageMoving} visible={musicVisible} canUpdate={canUpdate}
      lyricsOpen={lyricsFullscreen} setLyricsOpen={setLyricsOpen} setSwipeEnabled={setSwipeEnabled}
      reduceMotion={reduceMotion} />,
    <Clock bottomInset={clockGripHeight}
      foreground={foreground} visible={page === clockPage} canUpdate={canUpdate}
      hideControls={hideClockControls} setHideControls={setHideClockControls}
      setSwipeEnabled={setSwipeEnabled} reduceMotion={reduceMotion} />,
    <MediaDock active={mediaActive} preview={foreground && Math.abs(page - mediaPage) <= 1} fullscreen={mediaFullscreen}
      setFullscreen={setHideMediaControls} navigationProgress={navigationProgress} reduceMotion={reduceMotion} />,
    <Monitor active={foreground && page === monitorPage} canUpdate={canUpdate}
      setSwipeEnabled={setSwipeEnabled} reduceMotion={reduceMotion} />,
    <MetricsDeck active={foreground && page === metricsPage} canUpdate={canUpdate} canOpen={canOpenProcess}
      reduceMotion={reduceMotion} setSwipeEnabled={setSwipeEnabled} />,
  ];

  return (
    <View style={themes.dark.styles.app}>
      {(!lyricsFullscreen || pageMoving) && (
        <KnightBackground background={background} tint={tint}
          animate={foreground && !reduceMotion && !mediaFullscreen && !lyricsFullscreen}
          allowVideo={!settingsOpen} />
      )}
      <ImmersiveSystemBars />
      {foreground && <KeepAwake />}
      <View style={local.body} onLayout={onBodyLayout}>
        <AnimatedPagerView ref={pager} style={local.pager} initialPage={0} overScrollMode="never"
          onPageScroll={onPageScroll}
          offscreenPageLimit={2} onPageSelected={onPageSelected} onPageScrollStateChanged={onPageScrollStateChanged}>
          {screens.map((screen, index) => (
            <View key={pages[index].label} collapsable={false} style={local.page}
              pointerEvents={index === page ? 'auto' : 'none'}
              importantForAccessibility={index === page ? 'auto' : 'no-hide-descendants'}>
              <ThemeContext.Provider value={index === page ? theme : offscreenTheme}>
                <SafeAreaView style={local.pager} edges={index === mediaPage ? [] : landscapeEdges}>
                  <DeckLayoutContext.Provider value={index === mediaPage ? layout : insetLayout}>
                    <Animated.View key={index === clockPage || index === mediaPage ? 0 : connectionRevision}
                      style={[local.pager, !reduceMotion && !fullscreen && { opacity: pageOpacity[index] },
                        (index === 0 || index === monitorPage || index === metricsPage) && desktopPanelMotion,
                        index === musicPage && !lyricsFullscreen && roundPanelMotion,
                        index === clockPage && !clockFullscreen && clockPanelMotion]}>
                      {screen}
                    </Animated.View>
                  </DeckLayoutContext.Provider>
                </SafeAreaView>
              </ThemeContext.Provider>
            </View>
          ))}
        </AnimatedPagerView>
        <NavigationDock clockToolbar={page === clockPage && !hideClockControls}
          page={page} position={dockPosition} visible={navigationVisible} visibility={navigationProgress}
          compact={contentWidth < 430 || fontScale > 1.2} reduceMotion={reduceMotion}
          clean={fullscreen} reveal={showNavigation} hide={hideNavigation}
          navigate={navigate} onToggleMode={switchTheme} onSettings={openSettings} onConnection={openConnection} />
        {connectionOpen && <ConnectionSettings onClose={() => setConnectionOpen(false)} reduceMotion={reduceMotion}
          onChange={() => setConnectionRevision(value => value + 1)} />}
        {settingsOpen && <ArtPicker options={options} onAdd={onAdd} onDelete={onDelete} selected={background} reduceMotion={reduceMotion}
          onClose={() => { setSettingsOpen(false); showNavigation(); }}
          onSelect={option => { onBackground(option); setSettingsOpen(false); showNavigation(); }} />}
      </View>
    </View>
  );
}

const NavigationDock = memo(function NavigationDock({ clockToolbar, page, position, visible, visibility,
  compact, reduceMotion, clean, reveal, hide, navigate, onToggleMode, onSettings, onConnection }) {
  const { mode, colors, styles } = useTheme();
  const { left, right } = useSafeAreaInsets();
  const mediaInset = Math.max(left, right) + 8;
  const mediaInsets = page === mediaPage ? { left: mediaInset, right: mediaInset } : null;
  const [tabWidth, setTabWidth] = useState(0);
  const [dockHeight, setDockHeight] = useState(48);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuProgress = useAnimatedValue(0);
  const menuOffset = useMemo(() => menuProgress.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }),
    [menuProgress]);
  const translateY = useMemo(() => visibility.interpolate({
    inputRange: [0, 1], outputRange: [dockHeight + dockBottom, 0],
  }), [dockHeight, visibility]);
  const indicatorOffset = useMemo(() => Animated.multiply(position, I18nManager.isRTL ? -tabWidth : tabWidth),
    [position, tabWidth]);

  useEffect(() => {
    const target = visible ? 1 : 0;
    if (reduceMotion) {
      visibility.setValue(target);
      return;
    }
    const transition = Animated.timing(visibility, {
      toValue: target, duration: visible ? 230 : 175,
      easing: visible ? Easing.out(Easing.cubic) : Easing.in(Easing.cubic),
      useNativeDriver: true,
    });
    transition.start();
    return () => transition.stop();
  }, [reduceMotion, visibility, visible]);

  useEffect(() => {
    if (!visible) setMenuOpen(false);
  }, [visible]);

  useEffect(() => {
    if (!menuOpen || !visible) {
      menuProgress.setValue(0);
      return;
    }
    if (reduceMotion) menuProgress.setValue(1);
    const transition = reduceMotion ? null : Animated.timing(menuProgress, {
      toValue: 1, duration: 150, easing: Easing.out(Easing.cubic), useNativeDriver: true,
    });
    transition?.start();
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      setMenuOpen(false);
      return true;
    });
    return () => {
      transition?.stop();
      back.remove();
    };
  }, [menuOpen, menuProgress, reduceMotion, visible]);

  function runMenuAction(action) {
    setMenuOpen(false);
    action();
  }

  const swipe = useMemo(() => {
    let capturedX = 0;
    let capturedY = 0;
    const inDirection = (dx, dy) => {
      const travel = visible ? dy : -dy;
      return travel > 18 && travel > Math.abs(dx) * 1.25;
    };
    return PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, { dx, dy, numberActiveTouches }) => {
        if (numberActiveTouches !== 1 || !inDirection(dx, dy)) return false;
        // PanResponder resets dx and dy when this view takes over the touch.
        capturedX = dx;
        capturedY = dy;
        return true;
      },
      onPanResponderRelease: (_, { dx, dy }) => {
        if (inDirection(capturedX + dx, capturedY + dy)) (visible ? hide : reveal)();
      },
    });
  }, [hide, reveal, visible]);

  return (
    <>
      {visible && menuOpen && <Pressable accessible={false} style={StyleSheet.absoluteFill}
        onPress={() => setMenuOpen(false)} />}
      <Animated.View pointerEvents={visible ? 'box-none' : 'none'}
        style={[local.dockPosition, mediaInsets, { transform: [{ translateY }] }]}
        onLayout={({ nativeEvent: { layout: { height } } }) => setDockHeight(height)}
        importantForAccessibility={visible ? 'auto' : 'no-hide-descendants'}
        {...(visible ? swipe.panHandlers : {})}>
        <PixelView style={[local.dock, { borderColor: colors.outline, backgroundColor: colors.panel }]}>
          <View accessibilityRole="tablist" style={local.tabs}
            onLayout={({ nativeEvent: { layout: { width } } }) => setTabWidth(width / pages.length)}>
            {tabWidth > 0 && (
              <Animated.View pointerEvents="none" style={[local.indicator, {
                width: tabWidth,
                transform: [{ translateX: reduceMotion
                  ? page * tabWidth * (I18nManager.isRTL ? -1 : 1) : indicatorOffset }],
              }]}>
                <PixelUnderline />
              </Animated.View>
            )}
            {pages.map(({ label, icon }, index) => {
              const selected = index === page;
              return (
                <Pressable key={label} accessibilityRole="tab" accessibilityLabel={label}
                  accessibilityState={{ selected }} onFocus={reveal}
                  onPress={() => runMenuAction(() => { navigate(index); reveal(); })}
                  style={({ pressed, focused }) => [local.tab,
                    (pressed || focused) && local.tabFeedback]}>
                  <Icon name={icon} size={20} color={colors.text} />
                  {!compact && <Text numberOfLines={1} style={[styles.caption, local.tabLabel]}>{label}</Text>}
                </Pressable>
              );
            })}
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="More settings"
            accessibilityState={{ expanded: menuOpen }} onPress={() => setMenuOpen(open => !open)}
            style={({ pressed, focused }) => [local.moreButton, { borderColor: colors.line },
              (pressed || focused) && local.tabFeedback]}>
            <Icon name="more" size={22} color={menuOpen ? colors.signal : colors.text} />
          </Pressable>
        </PixelView>
      </Animated.View>
      {visible && menuOpen && (
        <Animated.View pointerEvents="box-none" style={[local.menuPosition, mediaInsets, { bottom: dockBottom + dockHeight + 6 },
          !reduceMotion && { opacity: menuProgress, transform: [{ translateY: menuOffset }] }]}>
          <View pointerEvents="box-none" style={local.menuAnchor}>
            <PixelView accessibilityRole="menu" style={[local.menu, { borderColor: colors.outline, backgroundColor: colors.panel }]}>
              <Button label={mode === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
                icon={mode === 'dark' ? 'sun' : 'moon'} role="menuitem" style={local.menuItem}
                onPress={() => runMenuAction(onToggleMode)} />
              <Button label="Desktop connection" icon="wifi" role="menuitem" style={local.menuItem}
                onPress={() => runMenuAction(onConnection)} />
              <Button label="Background settings" icon="sliders" role="menuitem" style={local.menuItem}
                onPress={() => runMenuAction(onSettings)} />
            </PixelView>
          </View>
        </Animated.View>
      )}
      {!visible && (
        <View pointerEvents="box-none" style={[local.revealArea, clockToolbar && local.clockGripArea]} {...swipe.panHandlers}>
          <View collapsable={false} style={[local.revealStrip, clockToolbar && local.clockGripArea]} />
          <Pressable accessibilityRole="button" accessibilityLabel="Show navigation"
            onPress={reveal} style={[local.revealButton, clockToolbar && local.clockGripArea]}>
            {!clean && <View style={[local.grip, { backgroundColor: colors.outline }]} />}
          </Pressable>
        </View>
      )}
    </>
  );
});

export default function App() {
  const [mode, setMode] = useState(null);
  const [library, setLibrary] = useState(emptyLibrary);
  const [selectedId, setSelectedId] = useState(null);
  const options = useMemo(() => choices(library), [library]);
  const background = options.find(item => item.id === selectedId) ?? plain;
  const [fontsLoaded, fontError] = useFonts({
    BBHHegarty: require('../assets/fonts/BBHHegarty-Regular.ttf'),
    BarlowCondensedSemibold: require('../assets/fonts/BarlowCondensed-SemiBold.ttf'),
    SuperBlocky: require('../assets/fonts/SuperBlocky-Regular.ttf'),
    KubeonMonoBold: require('../assets/fonts/kubeon_mono/Kubeon-Mono-Bold.otf'),
    Akony: require('../assets/fonts/AKONY.otf'),
    [fonts.body]: require('../assets/fonts/Geist-Regular.ttf'),
    [fonts.mono]: require('../assets/fonts/GeistMono-Regular.ttf'),
    [fonts.pixel]: require('../assets/fonts/GeistPixel-Square.ttf'),
  });
  useEffect(() => {
    AsyncStorage.multiGet([appearanceKey, 'background', 'artLibrary', connectionStorageKey]).then(([[, saved], [, id], [, raw], [, connection]]) => {
      if (raw) setLibrary(JSON.parse(raw));
      setSelectedId(id);
      if (connection) setWifiConnection(JSON.parse(connection));
      setMode(saved === 'light' ? 'light' : 'dark');
    })
      .catch(() => setMode('dark'));
  }, []);

  function changeBackground(option) {
    setSelectedId(option.id);
    AsyncStorage.setItem('background', option.id).catch(() => {});
  }

  async function saveLibrary(next, id) {
    await AsyncStorage.multiSet([['artLibrary', JSON.stringify(next)], ['background', id]]);
    setLibrary(next);
    setSelectedId(id);
  }

  async function addArt() {
    const items = await pickArt();
    if (!items.length) return;
    try {
      await saveLibrary({ ...library, imports: [...library.imports, ...items] }, items[0].id);
    } catch (error) {
      await eraseCopies(items);
      throw error;
    }
  }

  async function deleteArt(item) {
    const next = { imports: library.imports.filter(entry => entry.id !== item.id) };
    const selected = background.id === item.id ? (next.imports[0] ?? plain).id : background.id;
    await saveLibrary(next, selected);
    await eraseCopy(item.id);
  }

  function toggleMode() {
    const next = mode === 'dark' ? 'light' : 'dark';
    setMode(next);
    AsyncStorage.setItem(appearanceKey, next).catch(() => {});
  }

  if (!mode || (!fontsLoaded && !fontError)) return <View style={themes.dark.styles.app} />;
  return (
    <ThemeContext.Provider value={themes[mode]}>
      <SafeAreaProvider><PhoneDeck onToggleMode={toggleMode} background={background} onBackground={changeBackground} options={options} onAdd={addArt} onDelete={deleteArt} /></SafeAreaProvider>
    </ThemeContext.Provider>
  );
}

const local = StyleSheet.create({
  body: { flex: 1 },
  pager: { flex: 1 },
  page: { width: '100%', height: '100%' },
  clockGripArea: { height: clockGripHeight },
  revealArea: { position: 'absolute', bottom: 0, left: 0, right: 0, height: 48, alignItems: 'center' },
  revealStrip: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 36 },
  revealButton: { width: 96, height: 48,
    alignItems: 'center', justifyContent: 'flex-end', paddingBottom: 8 },
  grip: { width: 36, height: 4 },
  dockPosition: { position: 'absolute', bottom: dockBottom, left: 8, right: 8, alignItems: 'center' },
  dock: { flexDirection: 'row', alignItems: 'center', width: '100%', maxWidth: 528,
    padding: 2, gap: 2, borderWidth: 1 },
  tabs: { flex: 1, flexDirection: 'row' },
  indicator: { position: 'absolute', bottom: 2, start: 0 },
  tab: { flex: 1, minHeight: 44, paddingHorizontal: 2, paddingBottom: 5,
    alignItems: 'center', justifyContent: 'center', gap: 2 },
  tabFeedback: { opacity: 0.65 },
  tabLabel: { fontFamily: fonts.body, fontSize: 10, letterSpacing: 0, textTransform: 'none' },
  moreButton: { minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center', borderStartWidth: 1 },
  menuPosition: { position: 'absolute', left: 8, right: 8, alignItems: 'center' },
  menuAnchor: { width: '100%', maxWidth: 528, alignItems: 'flex-end' },
  menu: { width: '100%', maxWidth: 236, borderWidth: 1, padding: 4 },
  menuItem: { minHeight: 44, justifyContent: 'flex-start', borderWidth: 0, backgroundColor: 'transparent' },
});
