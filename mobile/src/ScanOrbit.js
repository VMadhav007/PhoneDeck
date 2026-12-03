import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useTheme } from './ui';

// Port of the supplied 3D Sphere Scan to a native SVG view.
const canvas = 180;
const radius = canvas * 0.4;
const dotCount = 250;
const opacityLevels = 8;
const frameInterval = 1000 / 30;
const dots = Array.from({ length: dotCount }, (_, index) => {
  const theta = Math.acos(1 - 2 * index / dotCount);
  const phi = Math.sqrt(dotCount * Math.PI) * theta;
  const ringRadius = radius * Math.sin(theta);
  return { x: ringRadius * Math.cos(phi), y: ringRadius * Math.sin(phi), z: radius * Math.cos(theta) };
});

function sphereFrame(time) {
  const tilt = Math.sin(time * 0.3) * 0.5;
  const turn = time * 0.5;
  const cosTilt = Math.cos(tilt);
  const sinTilt = Math.sin(tilt);
  const cosTurn = Math.cos(turn);
  const sinTurn = Math.sin(turn);
  const sweep = (Math.sin(time * 2.5) + 1) / 2;
  const easedSweep = sweep < 0.5 ? 4 * sweep ** 3 : 1 - (-2 * sweep + 2) ** 3 / 2;
  const scanLine = (easedSweep * 2 - 1) * radius;
  const paths = Array(opacityLevels).fill('');

  // Batch dots by opacity so a frame updates only a handful of native paths.
  for (const dot of dots) {
    const x = dot.x * cosTurn - dot.z * sinTurn;
    const depth = dot.x * sinTurn + dot.z * cosTurn;
    const y = dot.y * cosTilt - depth * sinTilt;
    const z = dot.y * sinTilt + depth * cosTilt;
    const scale = (z + radius * 1.5) / (radius * 2.5);
    const scanDistance = Math.abs(y - scanLine);
    const scan = scanDistance < 25 ? Math.cos(scanDistance / 25 * Math.PI / 2) : 0;
    const size = scale * 2 + scan * 2.5;
    const level = Math.round((scale * 0.6 + scan * 0.4) * (opacityLevels - 1));
    const left = (canvas / 2 + x - size).toFixed(1);
    const centerY = (canvas / 2 + y).toFixed(1);
    const arcRadius = size.toFixed(1);
    const diameter = (size * 2).toFixed(1);
    paths[level] += `M${left} ${centerY}a${arcRadius} ${arcRadius} 0 1 0 ${diameter} 0a${arcRadius} ${arcRadius} 0 1 0 -${diameter} 0Z`;
  }
  return paths;
}

const still = sphereFrame(0);

export default function ScanOrbit({ reduceMotion, size = 76 }) {
  const { colors } = useTheme();
  const [paths, setPaths] = useState(still);

  useEffect(() => {
    if (reduceMotion) return;
    let frame;
    let start;
    let previous = -Infinity;
    function animate(timestamp) {
      start ??= timestamp;
      if (timestamp - previous >= frameInterval) {
        previous = timestamp;
        setPaths(sphereFrame((timestamp - start) * 0.0007));
      }
      frame = requestAnimationFrame(animate);
    }
    frame = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(frame);
  }, [reduceMotion]);

  return (
    <View pointerEvents="none" importantForAccessibility="no-hide-descendants">
      <Svg width={size} height={size} viewBox={`0 0 ${canvas} ${canvas}`}>
        {(reduceMotion ? still : paths).map((path, level) => path && (
          <Path key={level} d={path} fill={colors.text}
            opacity={(level + 1) / opacityLevels} />
        ))}
      </Svg>
    </View>
  );
}
