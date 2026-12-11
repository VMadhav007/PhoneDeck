import React, { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { G, Path, Text } from 'react-native-svg';
import { fonts, useTheme } from './ui';

const width = 660;
const height = 300;
const centerX = width / 2;
const centerY = height / 2;
const viewport = `0 0 ${width} ${height}`;
const weekdayFormat = new Intl.DateTimeFormat(undefined, { weekday: 'short' });

const markers = Array.from({ length: 60 }, (_, index) => {
  const angle = index * Math.PI / 30;
  const x = Math.sin(angle);
  const y = -Math.cos(angle);
  const edge = 1 / Math.max(Math.abs(x), Math.abs(y));
  const dx = x * (centerX - 11);
  const dy = y * (centerY - 12);
  const inner = edge - 19 / Math.hypot(dx, dy);
  return `M${(centerX + dx * inner).toFixed(2)} ${(centerY + dy * inner).toFixed(2)} ` +
    `L${(centerX + dx * edge).toFixed(2)} ${(centerY + dy * edge).toFixed(2)}`;
});
const elapsedMarkers = Array.from({ length: 60 }, (_, seconds) => markers.slice(0, seconds).join(' '));
const allMarkers = markers.join(' ');

const RingTime = memo(function RingTime({ time, weekday, day, period, accent, brightness, ink }) {
  return <View style={StyleSheet.absoluteFill}>
    <Svg width="100%" height="100%" viewBox={viewport}>
      <G opacity={brightness}>
        <Text x={centerX} y={59} textAnchor="middle" fontFamily={fonts.mono}
          fontSize={20} letterSpacing={2} fill={ink}>{weekday + ' ' + day}</Text>
        <Text x={centerX} y={204} textAnchor="middle" fontFamily="SuperBlocky"
          fontSize={165} fill={accent}>{time}</Text>
        {period ? <Text x={centerX} y={239} textAnchor="middle" fontFamily={fonts.mono}
          fontSize={14} letterSpacing={2} fill={ink}>{period}</Text> : null}
      </G>
    </Svg>
  </View>;
});

export default function SecondsRingFace({ date, time, period, accent, brightness, showSeconds, fullscreen }) {
  const { colors } = useTheme();
  const elapsed = elapsedMarkers[date.getSeconds()];
  return <View pointerEvents="none" style={StyleSheet.absoluteFill}>
    {showSeconds && (
      <Svg width="100%" height="100%" viewBox={viewport}
        preserveAspectRatio={fullscreen ? 'none' : 'xMidYMid meet'}>
        <Path d={allMarkers} stroke={colors.text} strokeOpacity={0.32} strokeWidth={2.65} strokeLinecap="round" />
        {!!elapsed && <Path d={elapsed} stroke={accent} strokeWidth={2.65} strokeLinecap="round" />}
      </Svg>
    )}
    <RingTime time={time} weekday={weekdayFormat.format(date).toLocaleUpperCase()} day={String(date.getDate())}
      period={period} accent={accent} brightness={brightness} ink={colors.text} />
  </View>;
}
