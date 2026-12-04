import React, { memo } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Defs, Line, Path, Pattern, Rect } from 'react-native-svg';
import { useTheme } from './ui';

const unitInterval = value => Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
const dotPath = points => points.map(([x, y]) => `M${x} ${y}h.01`).join('');
const columns = 24;
const rows = 9;
const chartGrid = dotPath(Array.from({ length: columns * rows }, (_, index) => [
  3 + (index % columns) * 4.5, 47 - Math.floor(index / columns) * 5.5,
]));
const dashPattern = [0.04, 4.6];

export const PixelGrid = memo(function PixelGrid({ id, color, spacing, radius, style }) {
  return (
    <View pointerEvents="none" style={style} importantForAccessibility="no-hide-descendants">
      <Svg width="100%" height="100%">
        <Defs>
          <Pattern id={id} width={spacing} height={spacing} patternUnits="userSpaceOnUse">
            <Circle cx={spacing / 2} cy={spacing / 2} r={radius} fill={color} />
          </Pattern>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
    </View>
  );
});

const textureInset = { position: 'absolute', top: 4, right: 4, bottom: 4, left: 4 };

export function DotTexture({ id, color }) {
  const { mode, colors } = useTheme();
  return <PixelGrid id={id} color={color ?? (mode === 'dark' ? colors.panelRaised : colors.line)}
    spacing={3} radius={0.48} style={textureInset} />;
}

export const DotMeter = memo(function DotMeter({ value, height = 6, style, color, trackColor }) {
  const { colors } = useTheme();
  const percent = unitInterval(value / 100) * 100;
  const center = height / 2;
  return (
    <View pointerEvents="none" style={style} importantForAccessibility="no-hide-descendants">
      <Svg width="100%" height={height}>
        <Line x1="2" x2="100%" y1={center} y2={center} stroke={trackColor || colors.line} strokeWidth="2.6"
          strokeDasharray={dashPattern} strokeLinecap="round" />
        {percent > 0 && <Line x1="2" x2={percent + '%'} y1={center} y2={center}
          stroke={color || colors.signal} strokeWidth="2.6" strokeDasharray={dashPattern} strokeLinecap="round" />}
      </Svg>
    </View>
  );
});

export function DotHistory({ samples, max, bars }) {
  const { colors } = useTheme();
  const visibleSamples = samples.slice(-columns);
  const measured = [];
  const latest = [];
  visibleSamples.forEach((sample, index) => {
    const x = 3 + (columns - visibleSamples.length + index) * 4.5;
    const row = Math.round(unitInterval(sample / max) * (rows - 1));
    const target = index === visibleSamples.length - 1 ? latest : measured;
    if (bars) {
      for (let y = 0; y <= row; y++) target.push([x, 47 - y * 5.5]);
    } else {
      target.push([x, 47 - row * 5.5]);
    }
  });
  return (
    <Svg width="100%" height="100%" viewBox="0 0 110 50" preserveAspectRatio="xMidYMid meet">
      <Path d={chartGrid} stroke={colors.line} strokeWidth="2.15" strokeLinecap="round" />
      {measured.length > 0 && <Path d={dotPath(measured)} stroke={colors.muted} strokeWidth="2.4" strokeLinecap="round" />}
      {latest.length > 0 && <Path d={dotPath(latest)} stroke={colors.signal} strokeWidth="3" strokeLinecap="round" />}
    </Svg>
  );
}
