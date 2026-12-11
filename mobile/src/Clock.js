import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import PagerView from 'react-native-pager-view';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Slider from '@react-native-community/slider';
import Svg, { Text as SvgText } from 'react-native-svg';
import ClockFace, { faceNames } from './ClockFaces';
import FlipClockFace from './FlipClockFace';
import SecondsRingFace from './SecondsRingFace';
import ClockTools, { ClockSwitch } from './ClockTools';
import { DotMeter } from './Indicators';
import { PixelPressable, PixelView } from './PixelBorder';
import { Button, fonts, Icon, themes, useDeckLayout, useTheme } from './ui';

const palette = {
  Silver: '#bbbbbb', Mint: '#b7f2ca', Lavender: '#c8ceff', Coral: '#ffa6aa',
  Apricot: '#ffca80', Sky: '#c6e2ff', Gold: '#ffe169', Lilac: '#e8cffa',
  Seafoam: '#bffbe9', Teal: '#7acacd', Rose: '#eaa0bb', Sand: '#c4b891', Red: '#ff1616',
};
const defaults = { face: 'Classic', theme: 'Silver', military: false, seconds: true, light: 1 };
const storageKey = 'clockPreferences';
// Two Geist Pixel Square fours advance 1.368 em before Android rounds to pixels.
const digitPairWidth = 1.44;
const colonWidth = 0.38;
const pad = value => String(value).padStart(2, '0');
const dateFormat = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'short', day: 'numeric' });

function useClockPreferences() {
  const [prefs, setPrefs] = useState(defaults);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let mounted = true;
    AsyncStorage.getItem(storageKey).then(value => {
      if (mounted && value) {
        const { face, theme, military, seconds, light } = { ...defaults, ...JSON.parse(value) };
        setPrefs({ theme, military, seconds, light, face: faceNames.includes(face) ? face : defaults.face });
      }
    }).catch(() => {}).finally(() => {
      if (mounted) setLoaded(true);
    });
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    if (loaded) AsyncStorage.setItem(storageKey, JSON.stringify(prefs)).catch(() => {});
  }, [loaded, prefs]);

  const preference = useCallback((key, value) => {
    setPrefs(previous => previous[key] === value ? previous : { ...previous, [key]: value });
  }, []);

  return { prefs, preference, loaded };
}

function PreferenceSlider({ label, value, minimumValue = 0, onChange, setSwipeEnabled }) {
  const { mode, colors, styles } = useTheme();
  const local = clockStyles[mode];
  return (
    <View style={[styles.row, local.brightnessRow]} onTouchStart={() => setSwipeEnabled(false)} onTouchEnd={() => setSwipeEnabled(true)}
      onTouchCancel={() => setSwipeEnabled(true)}>
      <Text style={styles.label}>{label} · {Math.round(value * 100)}%</Text>
      <Slider accessibilityLabel={label} value={value} minimumValue={minimumValue} maximumValue={1}
        onSlidingComplete={onChange} minimumTrackTintColor={colors.text}
        maximumTrackTintColor={colors.line} thumbTintColor={colors.text} style={local.slider} />
    </View>
  );
}

const pages = [faceNames[faceNames.length - 1], ...faceNames, faceNames[0]];

const TimeFace = memo(function TimeFace({ name, now, active, faceHeight, faceInset, prefs, hideControls, reduceMotion }) {
  const { mode, styles, colors } = useTheme();
  const local = clockStyles[mode];
  const { contentWidth, height } = useDeckLayout();
  const date = new Date(now);
  const hour = date.getHours();
  const period = prefs.military ? '' : hour < 12 ? 'AM' : 'PM';
  const digits = [pad(prefs.military ? hour : hour % 12 || 12), pad(date.getMinutes())];
  if (prefs.seconds) digits.push(pad(date.getSeconds()));
  const availableWidth = Math.min(828, contentWidth);
  const digitUnits = digits.length * digitPairWidth + (digits.length - 1) * colonWidth;
  const displayPadding = hideControls ? 40 : 72;
  const usableFaceHeight = faceHeight ? Math.max(1, faceHeight - 2 * faceInset) : height * 0.7;
  const heightLimit = !hideControls && faceHeight ? (usableFaceHeight - 92) / 1.15 : height * .30;
  const size = Math.max(24, Math.min(160, height * .30, heightLimit, (availableWidth - displayPadding) / digitUnits));
  const lineHeight = Math.ceil(size * 1.15);
  const clockColors = { Orange: colors.signal, ...palette };
  const selectedColor = clockColors[prefs.theme] || palette.Silver;
  const ink = clockInk(selectedColor, prefs.theme, mode, colors, prefs.light);

  if (name === 'Kubeon') {
    return <Svg width="100%" height="68.4%" viewBox="0 0 406 100" preserveAspectRatio="none">
      <SvgText x={203} y={94} textAnchor="middle" fontFamily="KubeonMonoBold" fontSize={100} fill={ink}>
        {digits.slice(0, 2).join(':')}
      </SvgText>
    </Svg>;
  }
  if (name === 'Classic') {
    return (
      <View pointerEvents="none" style={[local.clockFace, !hideControls && local.clockFaceInset]}>
        {!hideControls && <View style={[styles.split, local.clockHeader]}>
          <View style={local.clockDateGroup}>
            <Text style={[styles.caption, local.pixelCaption]}>Local time</Text>
            <Text style={styles.label}>{dateFormat.format(date)}</Text>
          </View>
          {period ? <Text style={[styles.caption, { color: ink }]}>{period}</Text> : null}
        </View>}
        <View style={local.digits} importantForAccessibility="no-hide-descendants">
          {digits.map((part, index) => (
            <React.Fragment key={index}>
              {index > 0 && <Text allowFontScaling={false} numberOfLines={1}
                style={[local.colon, { color: ink, fontSize: size * 0.56, width: size * colonWidth }]}>:</Text>}
              <View style={[local.face, { width: size * digitPairWidth, height: lineHeight }]}>
                <Text allowFontScaling={false} numberOfLines={1}
                  style={[local.digit, { color: ink, fontSize: size, lineHeight }]}>
                  {part}
                </Text>
              </View>
            </React.Fragment>
          ))}
        </View>
        {!hideControls && prefs.seconds && <DotMeter value={date.getSeconds() * 100 / 60}
          style={local.secondsTrack} color={colors.muted} />}
        {hideControls && period ? <Text style={[local.period, { color: ink }]}>{period}</Text> : null}
      </View>
    );
  }
  if (name === 'Flip') {
    return <FlipClockFace digits={digits} period={period} dateLabel={dateFormat.format(date)}
      width={availableWidth} height={usableFaceHeight} ink={ink} animate={active && !reduceMotion} />;
  }
  if (name === 'Seconds Ring') {
    return <SecondsRingFace date={date} time={(prefs.military ? digits[0] : hour % 12 || 12) + ':' + digits[1]}
      period={period} accent={selectedColor} brightness={prefs.light}
      showSeconds={prefs.seconds} fullscreen={hideControls} />;
  }
  return <ClockFace name={name} now={now} prefs={prefs} period={period}
    active={active} fullscreen={hideControls}
    accent={name === 'Analog' ? selectedColor :
      prefs.theme === 'Silver' ? undefined : clockInk(selectedColor, prefs.theme, mode, colors, 1)} />;
});

function TimeFaces({ faceInset, active, canUpdate, prefs, preference, hideControls, setHideControls, reduceMotion }) {
  const { mode } = useTheme();
  const local = clockStyles[mode];
  const pager = useRef(null);
  const initialPage = useRef(faceNames.indexOf(prefs.face) + 1).current;
  const selectedPage = useRef(initialPage);
  const scrolling = useRef(false);
  const wrapFrame = useRef(null);
  const [page, setPage] = useState(initialPage);
  const [faceHeight, setFaceHeight] = useState(0);
  const [now, setNow] = useState(Date.now);
  const [previewNow, setPreviewNow] = useState(now);
  const { theme, military, seconds, light } = prefs;
  const displayPreferences = useMemo(() => ({ theme, military, seconds, light }), [theme, military, seconds, light]);
  const timeOnly = pages[page] === 'Kubeon';
  const interval = prefs.seconds && !timeOnly && pages[page] !== 'Analog' ? 1000 : 60000;

  useEffect(() => {
    if (!active) {
      scrolling.current = false;
      return;
    }
    let timer;
    function tick() {
      const timestamp = Date.now();
      if (scrolling.current || !canUpdate()) {
        timer = setTimeout(tick, 100);
        return;
      }
      const current = timestamp - timestamp % interval;
      setNow(current);
      timer = setTimeout(tick, interval - timestamp % interval);
    }
    tick();
    return () => clearTimeout(timer);
  }, [active, canUpdate, interval]);

  useEffect(() => () => {
    if (wrapFrame.current !== null) cancelAnimationFrame(wrapFrame.current);
  }, []);

  function settlePage() {
    if (scrolling.current) return;
    const position = selectedPage.current;
    const index = faceNames.indexOf(pages[position]) + 1;
    if (position !== index) {
      if (wrapFrame.current !== null) return;
      wrapFrame.current = requestAnimationFrame(() => {
        wrapFrame.current = null;
        if (!scrolling.current && selectedPage.current === position) pager.current?.setPageWithoutAnimation(index);
      });
      return;
    }
    if (position === page) return;
    const timestamp = Date.now();
    setPage(position);
    setNow(timestamp);
    setPreviewNow(timestamp);
    preference('face', pages[position]);
  }

  function selected({ nativeEvent: { position } }) {
    selectedPage.current = position;
    settlePage();
  }

  function scrollStateChanged({ nativeEvent: { pageScrollState } }) {
    if (pageScrollState === 'dragging' && !scrolling.current) setPreviewNow(Date.now());
    scrolling.current = pageScrollState !== 'idle';
    if (!scrolling.current) settlePage();
  }

  const date = new Date(now);
  const hour = date.getHours();
  const digits = [pad(prefs.military ? hour : hour % 12 || 12), pad(date.getMinutes())];
  if (prefs.seconds && !timeOnly) digits.push(pad(date.getSeconds()));
  const period = prefs.military ? '' : hour < 12 ? 'AM' : 'PM';
  const timeLabel = [digits.join(':'), period].filter(Boolean).join(' ');
  const previewMinute = previewNow - previewNow % 60000;

  return <PagerView ref={pager} orientation="vertical" style={local.surface} initialPage={initialPage}
    onLayout={({ nativeEvent: { layout } }) => setFaceHeight(layout.height)}
    overScrollMode="never" offscreenPageLimit={1} onPageSelected={selected} onPageScrollStateChanged={scrollStateChanged}>
    {pages.map((name, i) => (
      <View key={i} collapsable={false} style={local.page}
        importantForAccessibility={i === page ? 'auto' : 'no-hide-descendants'}>
        <Pressable accessible accessibilityRole="adjustable" accessibilityLabel={name + ' clock, ' + timeLabel}
          accessibilityHint="Swipe up or down to change faces"
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }, ...(hideControls ? [{ name: 'activate', label: 'Show clock controls' }] : [])]}
          onAccessibilityAction={({ nativeEvent: { actionName } }) => {
            if (actionName === 'activate') setHideControls(false);
            else {
              setPreviewNow(Date.now());
              pager.current?.setPage(page + (actionName === 'increment' ? 1 : -1));
            }
          }}
          onPress={hideControls ? () => setHideControls(false) : undefined}
          style={[local.surface, { paddingVertical: faceInset }]}>
          <View pointerEvents="none" style={local.surface}>
            <TimeFace name={name} now={i === page ? now : Math.abs(i - page) === 1 ? previewNow : previewMinute}
              active={active && i === page} prefs={displayPreferences} faceHeight={faceHeight} faceInset={faceInset}
              hideControls={hideControls} reduceMotion={reduceMotion} />
          </View>
        </Pressable>
      </View>
    ))}
  </PagerView>;
}

const TimeSettings = memo(function TimeSettings({ prefs, preference, setSwipeEnabled }) {
  const { mode, styles, colors } = useTheme();
  const local = clockStyles[mode];
  const clockColors = { Orange: colors.signal, ...palette };
  return (
    <View style={local.settings}>
      <PixelView style={styles.card}>
        <Text accessibilityRole="header" style={styles.subheading}>Clock color</Text>
        <View style={styles.row}>
          {Object.entries(clockColors).map(([name, color]) => (
            <PixelPressable key={name} accessibilityRole="button" accessibilityLabel={name}
              accessibilityState={{ selected: prefs.theme === name }} onPress={() => preference('theme', name)}
              style={({ pressed }) => [local.swatch,
                { backgroundColor: color, borderColor: prefs.theme === name ? colors.signal : colors.panel },
                pressed && local.pressed]}>
              {prefs.theme === name && <Icon name="check" size={20}
                color={name === 'Orange' ? colors.ink : '#171714'} />}
            </PixelPressable>
          ))}
        </View>
      </PixelView>
      <PixelView style={styles.card}>
        <Text accessibilityRole="header" style={styles.subheading}>Clock face</Text>
        <View style={styles.row}>
          {faceNames.map(name => <Button key={name} label={name} selected={prefs.face === name}
            onPress={() => preference('face', name)} />)}
        </View>
      </PixelView>
      <PixelView style={[styles.card, local.displayCard]}>
        <Text accessibilityRole="header" style={styles.subheading}>Display</Text>
        <View style={[styles.row, local.displayOptions]}>
          <View style={local.displayOption}>
            <ClockSwitch label="24-hour time" value={prefs.military} onChange={v => preference('military', v)} />
          </View>
          <View style={local.displayOption}>
            <ClockSwitch label="Show seconds" value={prefs.seconds} onChange={v => preference('seconds', v)} />
          </View>
        </View>
        <PreferenceSlider label="Clock brightness" value={prefs.light} minimumValue={0.25}
          onChange={v => preference('light', v)} setSwipeEnabled={setSwipeEnabled} />
      </PixelView>
    </View>
  );
});

export default memo(function Clock({ bottomInset, foreground, visible, canUpdate, hideControls,
  setHideControls, setSwipeEnabled, reduceMotion }) {
  const { prefs, preference, loaded } = useClockPreferences();
  const time = faceInset => loaded && <TimeFaces faceInset={faceInset} active={foreground && visible} canUpdate={canUpdate} prefs={prefs} preference={preference}
    hideControls={hideControls} setHideControls={setHideControls} reduceMotion={reduceMotion} />;
  const timeSettings = <TimeSettings prefs={prefs} preference={preference} setSwipeEnabled={setSwipeEnabled} />;
  return <ClockTools bottomInset={bottomInset} foreground={foreground} visible={visible} canUpdate={canUpdate} hidden={hideControls}
    edgeToEdge={prefs.face === 'Kubeon' || (hideControls && ['World map', 'Analog', 'Seconds Ring'].includes(prefs.face))}
    military={prefs.military} onFullscreenChange={setHideControls} time={time} timeSettings={timeSettings} />;
});

function makeClockStyles({ styles }) {
  return StyleSheet.create({
    settings: { gap: 12 },
    pressed: { opacity: 0.75 },
    clockFace: { alignSelf: 'stretch', alignItems: 'center', gap: 10, minHeight: 48 },
    clockFaceInset: { paddingVertical: 12, paddingHorizontal: 16 },
    page: { width: '100%', height: '100%' },
    surface: { flex: 1, alignSelf: 'stretch', justifyContent: 'center' },
    clockHeader: { gap: 4, width: '100%', maxWidth: 788 },
    clockDateGroup: { flexShrink: 1, gap: 4 },
    pixelCaption: { fontFamily: fonts.pixel, fontSize: 12, letterSpacing: 0.2 },
    digits: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center' },
    face: { alignItems: 'center', justifyContent: 'center' },
    digit: { ...styles.readout, fontFamily: fonts.display, includeFontPadding: false, letterSpacing: 0, textAlign: 'center' },
    colon: { ...styles.readout, fontFamily: fonts.display, textAlign: 'center', includeFontPadding: false },
    period: { ...styles.caption, width: '100%', maxWidth: 788, textAlign: 'right' },
    secondsTrack: { width: '78%', maxWidth: 710 },
    displayCard: { padding: 12, gap: 4 },
    displayOptions: { columnGap: 24, rowGap: 4 },
    displayOption: { flexGrow: 1, flexBasis: 196, minWidth: 0, minHeight: 40, justifyContent: 'center' },
    brightnessRow: { columnGap: 12, rowGap: 0 },
    slider: { flexGrow: 1, flexBasis: 150, minWidth: 0, height: 44 },
    swatch: { width: 48, height: 48, borderWidth: 3, alignItems: 'center', justifyContent: 'center' },
  });
}

const clockStyles = { dark: makeClockStyles(themes.dark), light: makeClockStyles(themes.light) };

function clockInk(swatch, name, mode, colors, brightness) {
  // Darken optional clock colors on the warm paper background so the dots stay readable.
  const tint = name === 'Silver' ? colors.text :
    mode === 'dark' || name === 'Orange' ? swatch : blend(swatch, colors.text, 0.62);
  return blend(colors.background, tint, mode === 'dark' ? brightness : 0.7 + brightness * 0.3);
}

function blend(from, to, amount) {
  return '#' + [1, 3, 5].map(index => {
    const start = parseInt(from.slice(index, index + 2), 16);
    const end = parseInt(to.slice(index, index + 2), 16);
    return Math.round(start + (end - start) * amount).toString(16).padStart(2, '0');
  }).join('');
}
