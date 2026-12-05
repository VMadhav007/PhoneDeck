import React from 'react';
import { G, Path, Text } from 'react-native-svg';
import { analogGlyphs } from './analogGlyphs';

const glyphGap = 14;
const fallbackDigitWidths = { 0: 61, 4: 62, 7: 53 };
const glyphWidth = glyph => analogGlyphs[glyph]?.width ?? fallbackDigitWidths[glyph] ?? 72 * [...glyph].length;
const splitLabel = value => /^[\d:]+$/.test(value) ? [...value] : [value];

export function measureLabel(label, capHeight) {
  const glyphs = splitLabel(label);
  return (glyphs.reduce((sum, glyph) => sum + glyphWidth(glyph), 0) + glyphGap * (glyphs.length - 1))
    * capHeight / 100;
}

export default function DialLabel({ value, x, y, capHeight, color }) {
  const glyphs = splitLabel(value);
  let left = 0;
  const scale = capHeight / 100;
  return <G transform={`translate(${x} ${y}) scale(${scale})`}>
    {glyphs.map((glyph, index) => {
      const offset = left;
      left += glyphWidth(glyph) + glyphGap;
      const path = analogGlyphs[glyph]?.path;
      return path
        ? <Path key={index} d={path} transform={`translate(${offset} 0)`} fill={color} fillRule="evenodd" />
        : <Text key={index} x={offset + glyphWidth(glyph) / 2} y={99} textAnchor="middle"
          fontFamily="BarlowCondensedSemibold" fontSize={136} fill={color} stroke={color}
          strokeWidth={3} strokeLinejoin="round">{glyph}</Text>;
    })}
  </G>;
}
