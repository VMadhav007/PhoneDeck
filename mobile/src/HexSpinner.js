import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, Easing, I18nManager, StyleSheet, View } from 'react-native';

// Native port of the supplied DotmHex4 pattern, with 4 dp dots in a 32 dp hexagon.
const size = 32;
const dotSize = 4;
const pitch = 7;
const rowPitch = pitch * Math.sqrt(3) / 2;
const rowCounts = [3, 4, 5, 4, 3];
const trail = [
  ['0,2', '0,1', '1,2'],
  ['1,3', '1,2', '2,3'],
  ['2,4', '2,3', '2,2'],
  ['3,3', '3,2', '2,3'],
  ['4,2', '4,1', '3,2'],
  ['3,0', '3,1', '2,1'],
  ['2,0', '2,1', '2,2'],
  ['1,0', '1,1', '2,1'],
  ['0,0', '0,1', '1,1'],
];
const phases = Array.from({ length: 91 }, (_, index) => index / 90);

function dotOpacity(row, column, phase) {
  const key = `${row},${column}`;
  const head = phase * trail.length;
  const base = 0.08;
  let opacity = base;
  trail.forEach(([vertex, ...echoes], index) => {
    const distance = (head - index + trail.length) % trail.length;
    if (key === vertex) {
      opacity = Math.max(opacity, base + Math.max(0, 1 - distance / 2.2) * 0.9);
    }
    if (echoes.includes(key)) {
      opacity = Math.max(opacity, base + Math.max(0, 1 - Math.abs(distance - 0.55) / 1.45) * 0.52);
    }
  });
  if (row === 2 && column === 2) {
    opacity = Math.max(opacity, 0.36 + (0.5 + 0.5 * Math.sin(phase * Math.PI * trail.length)) * 0.22);
  }
  const x = column - (rowCounts[row] - 1) / 2;
  const y = (row - 2) * Math.sqrt(3) / 2;
  return Math.min(0.98, opacity + Math.max(0, 1 - Math.hypot(x, y) / 2.35) * 0.1);
}

const dots = rowCounts.flatMap((count, row) => Array.from({ length: count }, (_, column) => ({
  left: (size - dotSize) / 2 + (column - (count - 1) / 2) * pitch,
  top: (size - dotSize) / 2 + (row - 2) * rowPitch,
  frames: phases.map(phase => dotOpacity(row, column, phase)),
  still: dotOpacity(row, column, 0.12),
})));

export default function HexSpinner({ color, reduceMotion, inline = false }) {
  const progress = useRef(new Animated.Value(0)).current;
  const opacities = useMemo(() => dots.map(dot =>
    progress.interpolate({ inputRange: phases, outputRange: dot.frames })), [progress]);

  useEffect(() => {
    if (reduceMotion) return;
    progress.setValue(0);
    const animation = Animated.loop(Animated.timing(progress, {
      toValue: 1, duration: 1650 / 1.2, easing: Easing.linear,
      useNativeDriver: true, isInteraction: false,
    }));
    animation.start();
    return () => animation.stop();
  }, [progress, reduceMotion]);

  return (
    <View style={[styles.matrix, !inline && styles.centered]} pointerEvents="none"
      importantForAccessibility="no-hide-descendants">
      {dots.map(({ left, top, still }, index) => (
        <Animated.View key={index} style={[styles.dot, {
          left, top, backgroundColor: color, opacity: reduceMotion ? still : opacities[index],
        }]} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  matrix: { width: size, height: size },
  centered: { position: 'absolute', top: '50%', start: '50%',
    transform: [{ translateX: I18nManager.isRTL ? size / 2 : -size / 2 }, { translateY: -size / 2 }] },
  dot: { position: 'absolute', width: dotSize, height: dotSize, borderRadius: dotSize / 2 },
});
