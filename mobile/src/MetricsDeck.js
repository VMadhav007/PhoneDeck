import React, { memo, useCallback, useMemo, useRef, useState } from 'react';
import { PanResponder, StyleSheet, View } from 'react-native';
import PagerView from 'react-native-pager-view';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Metrics, Processes } from './DesktopViews';
import Mouse from './Mouse';
import { Button, DeckLayoutContext, useDeckLayout, useTheme } from './ui';

const tabs = [
  { label: 'Metrics', icon: 'activity' },
  { label: 'Processes', icon: 'list' },
  { label: 'Mouse', icon: 'mouse' },
];
const maxWidth = 1200;
const railWidth = 48;
const railGap = 12;
const railInset = 8;
const sideInset = railWidth + railGap + railInset;
const verticalInset = 40;

export default memo(function MetricsDeck({ active, canUpdate, canOpen, setSwipeEnabled, reduceMotion }) {
  const pager = useRef(null);
  const paging = useRef(false);
  const settledAt = useRef(-Infinity);
  const [page, setPage] = useState(0);
  const { colors } = useTheme();
  const layout = useDeckLayout();
  const { top, bottom } = useSafeAreaInsets();
  const width = Math.min(layout.contentWidth, maxWidth);
  const topInset = top + verticalInset;
  const bottomInset = bottom + verticalInset;
  const panelLayout = useMemo(() => ({
    ...layout,
    contentWidth: Math.max(0, width - 2 * sideInset),
    height: Math.max(0, layout.height - topInset - bottomInset),
  }), [layout, width, topInset, bottomInset]);
  const navigate = useCallback(index => {
    if (reduceMotion) pager.current?.setPageWithoutAnimation(index);
    else pager.current?.setPage(index);
  }, [reduceMotion]);
  const canUpdatePanel = useCallback(() => canUpdate() && !paging.current, [canUpdate, paging]);
  const canOpenProcess = useCallback(() => canOpen() && !paging.current
    && performance.now() - settledAt.current >= 150, [canOpen, paging, settledAt]);

  const setMouseSwipeEnabled = useCallback(enabled => {
    pager.current?.setScrollEnabled(enabled);
    setSwipeEnabled(enabled);
  }, [pager, setSwipeEnabled]);

  const screens = [
    <Metrics active={active && page === 0} canUpdate={canUpdatePanel} />,
    <Processes active={active && page === 1} canUpdate={canUpdatePanel}
      canOpen={canOpenProcess} reduceMotion={reduceMotion} />,
    <Mouse active={active && page === 2} canUpdate={canUpdatePanel} setSwipeEnabled={setMouseSwipeEnabled} />,
  ];

  return <View style={[local.screen, { paddingTop: topInset, paddingBottom: bottomInset }]}>
    <View style={[local.viewport, { backgroundColor: colors.glass }]}>
      <DeckLayoutContext.Provider value={panelLayout}>
        <PagerView ref={pager} orientation="vertical" initialPage={0} overScrollMode="never" style={local.panels}
          onPageSelected={({ nativeEvent: { position } }) => {
            settledAt.current = performance.now();
            setPage(position);
          }}
          onPageScrollStateChanged={({ nativeEvent: { pageScrollState } }) => { paging.current = pageScrollState !== 'idle'; }}>
          {screens.map((screen, index) => <View key={tabs[index].label} collapsable={false} style={local.page}
            importantForAccessibility={index === page ? 'auto' : 'no-hide-descendants'}>
            {screen}
          </View>)}
        </PagerView>
      </DeckLayoutContext.Provider>
    </View>
    <View pointerEvents="box-none" style={[local.rail, { top: topInset, bottom: bottomInset }]}>
      <MetricsRail page={page} paging={paging} navigate={navigate} />
    </View>
  </View>;
});

const MetricsRail = memo(function MetricsRail({ page, paging, navigate }) {
  const railSwipe = useMemo(() => {
    let capturedY = 0;
    return PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, { dx, dy, numberActiveTouches }) => {
        if (numberActiveTouches !== 1 || Math.abs(dy) < 18 || Math.abs(dy) <= Math.abs(dx)) return false;
        capturedY = dy;
        return true;
      },
      onPanResponderGrant: () => { paging.current = true; },
      onPanResponderRelease: (_, { dy }) => {
        paging.current = false;
        const travel = capturedY + dy;
        if (Math.abs(travel) < 18) return;
        navigate(Math.max(0, Math.min(tabs.length - 1, page + (travel < 0 ? 1 : -1))));
      },
      onPanResponderTerminate: () => { paging.current = false; },
    });
  }, [navigate, page, paging]);

  return <View style={local.toolbar} accessibilityRole="tablist" {...railSwipe.panHandlers}>
    {tabs.map(({ label, icon }, index) => <Button key={label} label={label} icon={icon} iconOnly role="tab"
      outlineSelection selected={page === index} onPress={() => navigate(index)} style={local.tab} />)}
  </View>;
});

const local = StyleSheet.create({
  screen: { flex: 1, width: '100%', maxWidth, alignSelf: 'center', paddingHorizontal: sideInset },
  viewport: { flex: 1, minWidth: 0, overflow: 'hidden' },
  panels: { flex: 1 },
  page: { width: '100%', height: '100%' },
  rail: { position: 'absolute', right: railInset, justifyContent: 'center' },
  toolbar: { width: railWidth, gap: 6 },
  tab: { width: railWidth, minHeight: 44, paddingHorizontal: 6, paddingVertical: 4 },
});
