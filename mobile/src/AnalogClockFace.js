import React, { useEffect, useMemo, useState } from 'react';
import { Animated, Easing, StyleSheet, useAnimatedValue, View } from 'react-native';
import Svg, { Circle, G, Line } from 'react-native-svg';
import DialLabel, { measureLabel } from './ClockDialLabel';

const width = 660;
const height = 300;
const center = { x: width / 2, y: height / 2 };
const dialInk = '#fcfcfc';
const weekday = new Intl.DateTimeFormat(undefined, { weekday: 'short' });

const ticks = Array.from({ length: 60 }, (_, index) => {
  const angle = index * Math.PI / 30;
  const x = Math.sin(angle);
  const y = -Math.cos(angle);
  const edge = Math.min((center.x - 9) / Math.abs(x), (center.y - 9) / Math.abs(y));
  const hour = index % 5 === 0;
  const inner = edge - (hour && index % 15 !== 0 ? 55 : 19);
  return <Line key={index} x1={center.x + x * inner} y1={center.y + y * inner}
    x2={center.x + x * edge} y2={center.y + y * edge}
    stroke={hour ? '#818181' : '#505050'} strokeWidth={hour ? 3.6 : 1.8} strokeLinecap="round" />;
});

const numerals = [
  { value: '12', x: center.x, y: 50 },
  { value: '3', x: 596, y: 131 },
  { value: '6', x: center.x, y: 211 },
  { value: '9', x: 61, y: 131 },
];

function DialHand({ angle, length }) {
  return <G transform={`rotate(${angle} ${center.x} ${center.y})`}>
    <Line x1={center.x} x2={center.x} y1={center.y} y2={center.y - length}
      stroke={dialInk} strokeWidth={1.8} strokeLinecap="round" />
    <Line x1={center.x} x2={center.x} y1={center.y - 22} y2={center.y - length}
      stroke={dialInk} strokeWidth={9} strokeLinecap="round" />
  </G>;
}

function SecondHand({ accent, fullscreen, brightness }) {
  const [frame, setFrame] = useState({ width: 0, height: 0 });
  const progress = useAnimatedValue(0);
  const [startAngle] = useState(() => Date.now() % 60000 * 0.006);

  useEffect(() => {
    const sweep = Animated.loop(Animated.timing(progress, {
      toValue: 1, duration: 60000, easing: Easing.linear, useNativeDriver: true, isInteraction: false,
    }));
    sweep.start();
    return () => sweep.stop();
  }, [progress]);

  const rotation = useMemo(() => progress.interpolate({
    inputRange: [0, 1], outputRange: [startAngle + 'deg', (startAngle + 360) + 'deg'],
  }), [progress, startAngle]);
  const scaleX = frame.width / width;
  const scaleY = frame.height / height;
  const transform = fullscreen ? [{ scaleX }, { scaleY }] : [{ scale: Math.min(scaleX, scaleY) }];
  return <View style={[local.handLayer, { opacity: brightness }]} onLayout={({ nativeEvent: { layout } }) =>
    setFrame({ width: layout.width, height: layout.height })}>
    <View style={[local.handPivot, { transform }]}>
      <Animated.View style={[local.handSweep, { transform: [{ rotate: rotation }] }]}>
        <View style={[local.handNeedle, { backgroundColor: accent }]} />
      </Animated.View>
      <View style={[local.handHub, { borderColor: accent }]} />
    </View>
  </View>;
}

export default function AnalogClockFace({ now, accent, fullscreen, brightness, showSeconds, active }) {
  const date = new Date(now);
  const day = String(date.getDate());
  const dayName = weekday.format(date).toLocaleUpperCase();
  const dateX = 565 - measureLabel(day, 21);
  const weekdayX = dateX - 7 - measureLabel(dayName, 22);
  const minute = date.getMinutes();
  return <View style={StyleSheet.absoluteFill}>
    <Svg width="100%" height="100%" viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio={fullscreen ? 'none' : 'xMidYMid meet'}>
      {ticks}
      <G opacity={brightness}>
        {numerals.map(({ value, x, y }) => <DialLabel key={value} value={value}
          x={x - measureLabel(value, 33) / 2} y={y} capHeight={33} color={dialInk} />)}
        <DialLabel value={dayName} x={weekdayX} y={137} capHeight={22} color={accent} />
        <DialLabel value={day} x={dateX} y={138} capHeight={21} color={dialInk} />
        <DialHand angle={date.getHours() * 30 + minute / 2} length={75} />
        <DialHand angle={minute * 6} length={134} />
        <Circle cx={center.x} cy={center.y} r={7.5} fill={dialInk} />
        {showSeconds && !active && <Circle cx={center.x} cy={center.y} r={4} fill="none"
          stroke={accent} strokeWidth={2.4} />}
      </G>
    </Svg>
    {showSeconds && active && <SecondHand accent={accent} fullscreen={fullscreen} brightness={brightness} />}
  </View>;
}

const local = StyleSheet.create({
  handLayer: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  handPivot: { width: 12, height: 12, alignItems: 'center', justifyContent: 'center' },
  handSweep: { position: 'absolute', width: 2.3, height: 300, top: -144, left: 4.85 },
  handNeedle: { height: 180, borderRadius: 2 },
  handHub: { width: 10, height: 10, borderWidth: 2.4, borderRadius: 5, backgroundColor: dialInk },
});
