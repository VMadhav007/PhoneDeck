import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { G, Line, Text } from 'react-native-svg';
import DialLabel, { measureLabel } from './ClockDialLabel';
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
  return { x1: centerX + dx * inner, y1: centerY + dy * inner,
    x2: centerX + dx * edge, y2: centerY + dy * edge };
});

export default function SecondsRingFace({ date, time, period, accent, brightness, showSeconds, fullscreen }) {
  const { colors } = useTheme();
  const seconds = date.getSeconds();
  const weekday = weekdayFormat.format(date).toLocaleUpperCase();
  const day = String(date.getDate());
  const dateStart = centerX - (measureLabel(weekday, 20) + 5 + measureLabel(day, 20)) / 2;

  return <View pointerEvents="none" style={StyleSheet.absoluteFill}>
    {showSeconds && (
      <Svg width="100%" height="100%" viewBox={viewport}
        preserveAspectRatio={fullscreen ? 'none' : 'xMidYMid meet'}>
        {markers.map((mark, index) => (
          <Line key={index} {...mark} stroke={index < seconds ? accent : colors.text}
            strokeOpacity={index < seconds ? 1 : 0.32}
            strokeWidth={2.65} strokeLinecap="round" />
        ))}
      </Svg>
    )}
    <View style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%" viewBox={viewport}>
        <G opacity={brightness}>
          <DialLabel value={weekday} x={dateStart} y={40} capHeight={20} color={accent} />
          <DialLabel value={day} x={dateStart + measureLabel(weekday, 20) + 5} y={40}
            capHeight={20} color={colors.text} />
          <DialLabel value={time} x={centerX - measureLabel(time, 119) / 2} y={99}
            capHeight={119} color={accent} />
          {period ? <Text x={centerX} y={239} textAnchor="middle" fontFamily={fonts.mono}
            fontSize={13} fill={accent}>{period}</Text> : null}
        </G>
      </Svg>
    </View>
  </View>;
}
