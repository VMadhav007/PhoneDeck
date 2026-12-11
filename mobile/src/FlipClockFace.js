import React, { memo, useLayoutEffect, useMemo, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, useAnimatedValue, View } from 'react-native';
import { useTheme } from './ui';

const cardAspect = 1.05;
const gap = 14;
const units = ['hours', 'minutes', 'seconds'];

const FlipCard = memo(function FlipCard({ value, height, ink, animate }) {
  const { colors } = useTheme();
  const progress = useAnimatedValue(1);
  const fold = useMemo(() => progress.interpolate({
    inputRange: [0, 0.34, 0.5, 1], outputRange: [1, 0.62, 0, 0],
  }), [progress]);
  const unfold = useMemo(() => progress.interpolate({
    inputRange: [0, 0.5, 0.72, 1], outputRange: [0, 0, 0.72, 1],
  }), [progress]);
  const [frame, setFrame] = useState({ from: value, to: value });
  if (frame.to !== value || (!animate && frame.from !== value)) {
    setFrame({ from: animate ? frame.to : value, to: value });
  }

  useLayoutEffect(() => {
    if (!animate || frame.from === frame.to) {
      progress.setValue(1);
      return;
    }
    progress.setValue(0);
    const flip = Animated.timing(progress, {
      toValue: 1, duration: 380, easing: Easing.linear, useNativeDriver: true, isInteraction: false,
    });
    flip.start();
    return () => flip.stop();
  }, [animate, frame, progress]);

  const half = height / 2;
  const numeral = [local.numeral, { height, fontSize: height * 0.79, lineHeight: height, color: ink }];
  const top = { top: 0, height: half, backgroundColor: colors.panelRaised };
  const bottom = { bottom: 0, height: half, backgroundColor: colors.panel };
  const prior = animate ? frame.from : value;

  return <View style={[local.card, { width: height * cardAspect, height, borderColor: colors.line }]}>
    <View style={[local.plate, top]}>
      <Text allowFontScaling={false} style={numeral}>{value}</Text>
    </View>
    <View style={[local.plate, bottom]}>
      <Text allowFontScaling={false} style={[numeral, { top: -half }]}>{prior}</Text>
    </View>
    {prior !== value && <Animated.View style={[local.plate, top, { transform: [
      { translateY: half / 2 }, { scaleY: fold }, { translateY: -half / 2 },
    ] }]}>
      <Text allowFontScaling={false} style={numeral}>{prior}</Text>
    </Animated.View>}
    {prior !== value && <Animated.View style={[local.plate, bottom, { transform: [
      { translateY: -half / 2 }, { scaleY: unfold }, { translateY: half / 2 },
    ] }]}>
      <Text allowFontScaling={false} style={[numeral, { top: -half }]}>{value}</Text>
    </Animated.View>}
    <View style={[local.seam, { backgroundColor: colors.background }]}>
      <View style={[local.hinge, { backgroundColor: colors.outline }]} />
      <View style={[local.hinge, { backgroundColor: colors.outline }]} />
    </View>
  </View>;
});

export default function FlipClockFace({ digits, period, dateLabel, width, height, ink, animate }) {
  const { colors, styles } = useTheme();
  const totalGap = gap * (digits.length - 1);
  const cardHeight = Math.max(36, Math.min(240, height - 42,
    (width - 32 - totalGap) / (cardAspect * digits.length)));
  const rowWidth = cardHeight * cardAspect * digits.length + totalGap;
  return <View pointerEvents="none" importantForAccessibility="no-hide-descendants" style={local.face}>
    <View style={local.cards}>
      {digits.map((value, index) => (
        <FlipCard key={units[index]} value={value} height={cardHeight} ink={ink} animate={animate} />
      ))}
    </View>
    {(dateLabel || period) && (
      <View style={[local.details, { width: rowWidth }]}>
        {dateLabel ? <Text numberOfLines={1} style={[styles.caption, local.date]}>{dateLabel}</Text> : null}
        {period && <Text numberOfLines={1} style={[styles.caption, local.readout, { color: colors.text }]}>
          {period}
        </Text>}
      </View>
    )}
  </View>;
}

const local = StyleSheet.create({
  face: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
  cards: { flexDirection: 'row', gap },
  card: { overflow: 'hidden', borderWidth: 1, borderRadius: 14 },
  plate: { position: 'absolute', left: 0, right: 0, overflow: 'hidden' },
  numeral: { position: 'absolute', top: 0, left: 0, right: 0, textAlign: 'center',
    fontFamily: 'BarlowCondensedSemibold', includeFontPadding: false, textAlignVertical: 'center' },
  seam: { position: 'absolute', top: '50%', left: 0, right: 0, height: 1, marginTop: -0.5,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  hinge: { width: 6, height: 12, borderRadius: 2 },
  details: { minHeight: 14, flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  date: { flexShrink: 1 },
  readout: { marginLeft: 'auto', fontVariant: ['tabular-nums'] },
});
