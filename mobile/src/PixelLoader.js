import React, { memo, useEffect, useMemo } from 'react';
import { Animated, Easing, useAnimatedValue, View } from 'react-native';
import { useTheme } from './ui';

// Keep the ripple's origin off center as in Dot Matrix's Origin Wave.
const positions = [0, 1, 2, 3, 4, 5, 6];
const origin = 2;
const maxRing = 2 * (positions.length - 1 - origin);
const duration = 2025;
const samples = Array.from({ length: 101 }, (_, index) => index / 100);
const keyframes = [[0, 0.075], [0.34, 1], [0.6, 0.27], [1, 0.075]];
const ease = Easing.bezier(0.42, 0, 0.58, 1);
const ringOpacity = Array.from({ length: maxRing + 1 }, (_, ring) => samples.map(position => {
  const phase = (position - 0.96 * ring / maxRing + 1) % 1;
  const next = keyframes.findIndex(([time]) => time > phase);
  const [start, low] = keyframes[next - 1];
  const [end, high] = keyframes[next];
  return low + (high - low) * ease((phase - start) / (end - start));
}));

export default memo(function PixelLoader({ reduceMotion, size = 32 }) {
  const { colors } = useTheme();
  const progress = useAnimatedValue(0);
  const dot = size * 0.72 / positions.length;
  const gap = (size - positions.length * dot) / (positions.length - 1);
  const waves = useMemo(() => ringOpacity.map(outputRange => progress.interpolate({
    inputRange: samples, outputRange,
  })), [progress]);

  useEffect(() => {
    if (reduceMotion) return;
    const animation = Animated.loop(Animated.timing(progress, {
      toValue: 1, duration, easing: Easing.linear, useNativeDriver: true, isInteraction: false,
    }));
    animation.start();
    return () => animation.stop();
  }, [progress, reduceMotion]);

  return (
    <View pointerEvents="none" importantForAccessibility="no-hide-descendants" style={{ gap }}>
      {positions.map(row => (
        <View key={row} style={{ flexDirection: 'row', gap }}>
          {positions.map(column => {
            const ring = Math.abs(row - origin) + Math.abs(column - origin);
            return <Animated.View key={column} style={{
              width: dot, height: dot, borderRadius: dot / 2, backgroundColor: colors.text,
              opacity: reduceMotion ? 0.95 - 0.75 * ring / maxRing : waves[ring],
            }} />;
          })}
        </View>
      ))}
    </View>
  );
});
