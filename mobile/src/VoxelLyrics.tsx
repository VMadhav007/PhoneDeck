import React, { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { PixelRatio, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Animated, {
  Extrapolation, interpolate, interpolateColor, useAnimatedStyle,
  useDerivedValue, useFrameCallback, useSharedValue, type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN, scheduleOnUI } from 'react-native-worklets';
import { Canvas, ImageShader, RadialGradient, Rect, useImage } from '@shopify/react-native-skia';
import { positionAt } from './lyricsClock';

export type Word = [start: number, end: number, text: string];
export type Line = { start: number; end: number; text: string; words: Word[] };
type Token = { start: number; text: string; emphasis: boolean; line?: boolean; grouped?: boolean };
type Anchor = { position: number; at: number; speed: number; length: number };

const TRANSITION_MS = 190;
const MIN_WORD_HOLD_MS = 160;
const RAPID_WORD_MS = 110;
const RAPID_GROUP_LIMIT = 2;
const DRIFT_INTERVAL_MS = 66;
const BACKDROP_SCALE = 2;
const STACK = [-2, -1, 0, 1, 2];
const OFFSETS = [-0.266, -0.172, 0, 0.172, 0.266];

export function buildTokens(lines: Line[]): Token[] {
  const tokens: Token[] = [];
  lines.forEach((line, i) => {
    if (!line.words.length) {
      if (line.text.trim()) tokens.push({ start: line.start, text: line.text, emphasis: false, line: true });
      return;
    }
    const valid = line.words.flatMap(([start, , text]) => {
      const word = text.trim().replace(/[,.!?]$/, '');
      return word ? [{ start, word }] : [];
    });
    for (let j = 0; j < valid.length;) {
      const { start, word } = valid[j];
      let text = word;
      let next = j + 1;
      // Rapid words share a slot anchored to the first word's cue.
      while (next < valid.length && (valid[next].start === valid[next - 1].start ||
        (next - j < RAPID_GROUP_LIMIT && valid[next].start - start < RAPID_WORD_MS))) {
        text += ' ' + valid[next].word;
        next++;
      }
      tokens.push({ start, text, grouped: next - j > 1, emphasis: i % 2 === 0 && next === valid.length });
      j = next;
    }
  });
  return tokens.sort((a, b) => a.start - b.start);
}

function tokenAt(starts: number[], position: number) {
  'worklet';
  let lo = 0;
  let hi = starts.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (starts[mid] <= position) lo = mid + 1;
    else hi = mid;
  }
  return lo - 1;
}

function transitionAt(starts: number[], index: number) {
  'worklet';
  if (index === 0) return 0;
  const gap = (starts[index + 1] ?? Infinity) - starts[index];
  // Let short cues reach the center early. A single-frame transition is clearer as a cut.
  return gap < MIN_WORD_HOLD_MS ? 0 : Math.min(TRANSITION_MS, gap * 0.42);
}

function clamp(value: number) {
  'worklet';
  return Math.min(1, Math.max(0, value));
}

type Motion = { cursor: number; index: number; stretch: number };

type VWordProps = {
  token: Token; i: number; size: number; width: number; height: number; font: string;
  focus: boolean; reduced: boolean; rapid: boolean; accent: string; secondary: string; monochrome: boolean;
  motion: SharedValue<Motion>;
};

function WordGhost({ i, motion, color, font, size, text }: {
  i: number; motion: SharedValue<Motion>; color: SharedValue<string>;
  font: string; size: number; text: string;
}) {
  const ghost = useAnimatedStyle(() => {
    const { cursor, stretch } = motion.get();
    const trail = stretch * (1 - clamp(Math.abs(i - cursor)));
    return { opacity: trail * 0.3, color: color.get(), transform: [{ translateY: trail * size * 0.14 }] };
  });
  return <Animated.Text numberOfLines={1}
    style={[styles.word, styles.ghost, { fontFamily: font, fontSize: size, lineHeight: Math.round(size * 1.03) }, ghost]}>
    {text}
  </Animated.Text>;
}

const VWord = memo(function VWord({ token, i, size, width, height, font, focus, reduced, rapid,
  accent, secondary, monochrome, motion }: VWordProps) {
  const glyphCount = useMemo(() => Array.from(token.text).length, [token.text]);
  const preferredSize = token.line ? Math.min(size * 0.56, width / 15) : size;
  const singleLineSize = width * 0.92 / (Math.max(1, glyphCount) * 0.76 + 0.9);
  const wrapSize = preferredSize * 0.7;
  const wrap = (token.grouped || token.line) && singleLineSize < wrapSize;
  const fs = wrap ? wrapSize : Math.min(preferredSize, singleLineSize);
  const box = useAnimatedStyle(() => {
    const { cursor, stretch } = motion.get();
    const rel = i - cursor;
    const scale = interpolate(rel, STACK, [0.12, 0.3, 1, 0.3, 0.12], Extrapolation.CLAMP);
    return {
      opacity: interpolate(rel, [-1.2, -1, 0, 1, 1.2], [0, 0.9, 1, 0.9, 0], Extrapolation.CLAMP),
      transform: [
        { translateY: interpolate(rel, STACK, OFFSETS, Extrapolation.CLAMP) * height },
        { scaleX: scale },
        { scaleY: scale * (1 + stretch * 0.14 * (1 - clamp(Math.abs(rel)))) },
        { skewX: (rel < 0 ? -14 * clamp(-rel) : 0) + 'deg' },
      ],
    };
  });
  const pill = useAnimatedStyle(() => ({
    backgroundColor: token.emphasis ?
      interpolateColor(clamp(Math.abs(i - motion.get().cursor)), [0, 1],
        monochrome ? ['#e8e8e8', '#e8e8e800'] : ['#f6b27c', '#f6b27c00']) : 'transparent',
  }));
  const color = useDerivedValue(() => {
    const { cursor, index, stretch } = motion.get();
    const base = interpolateColor(clamp(Math.abs(i - cursor)), [0, 1],
      [token.emphasis ? (monochrome ? '#101010' : '#7a1010') : accent, secondary]);
    return interpolateColor(i === index ? stretch * 0.85 : 0, [0, 1],
      [base, monochrome ? (token.emphasis ? '#303030' : '#ffffff') : '#ff6a1a']);
  });
  const ink = useAnimatedStyle(() => ({ color: color.get() }));
  return (
    <Animated.View pointerEvents="none" accessible={focus} accessibilityLabel={token.text}
      importantForAccessibility={focus ? 'yes' : 'no-hide-descendants'}
      style={[styles.slot, { height: size * 1.3, marginTop: -size * 0.65 }, box]}>
      {!token.line && !reduced && !rapid && <WordGhost i={i} motion={motion} color={color}
        font={font} size={fs} text={token.text} />}
      <Animated.View style={[styles.row, { borderRadius: fs * 0.2, paddingHorizontal: fs * 0.19 }, pill]}>
        <Animated.Text numberOfLines={wrap ? 2 : 1} adjustsFontSizeToFit minimumFontScale={0.55}
          style={[styles.word, styles.textRun, { fontFamily: font, fontSize: fs, lineHeight: Math.round(fs * 1.03) }, ink]}>{token.text}</Animated.Text>
      </Animated.View>
    </Animated.View>
  );
});

const BackgroundNoise = memo(function BackgroundNoise({ width, height }: { width: number; height: number }) {
  const noise = useImage(require('../assets/voxel-noise.png'));
  if (!noise) return null;
  const tileSize = noise.width() / PixelRatio.get();
  return (
    <View pointerEvents="none" importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill}>
      <Canvas style={StyleSheet.absoluteFill}>
        <Rect x={0} y={0} width={width} height={height}>
          <ImageShader image={noise} tx="repeat" ty="repeat" fit="fill"
            rect={{ x: 0, y: 0, width: tileSize, height: tileSize }} />
        </Rect>
      </Canvas>
    </View>
  );
});

const Background = memo(function Background({ width, height, accent, secondary, monochrome, drift }: {
  width: number; height: number; accent: string; secondary: string; monochrome: boolean;
  drift: SharedValue<number>;
}) {
  const warmGlow = useDerivedValue(() => {
    const phase = drift.get() * 1.05;
    return { x: width * (0.25 + 0.38 * Math.sin(phase)), y: height * (0.50 + 0.52 * Math.cos(phase)) };
  });
  const coolGlow = useDerivedValue(() => {
    const phase = drift.get() * 0.83 + 2.15;
    return { x: width * (0.73 + 0.42 * Math.cos(phase)), y: height * (0.54 + 0.58 * Math.sin(phase)) };
  });
  const sweep = useDerivedValue(() => {
    const phase = drift.get() * 0.69 + 1.2;
    return { x: width * (0.50 + 0.52 * Math.sin(phase)), y: height * (0.54 + 0.48 * Math.cos(phase * 2)) };
  });
  const r = Math.max(width, height);
  const warmRadius = useDerivedValue(() => r * (0.44 + 0.10 * Math.sin(drift.get() * 1.3)));
  const coolRadius = useDerivedValue(() => r * (0.47 + 0.12 * Math.cos(drift.get() * 1.08)));
  const vignette = monochrome ? ['#080808f1', '#080808dc', '#08080800'] : ['#080404f1', '#080404dc', '#08040400'];
  const bounds = { x: 0, y: 0, width, height };
  return (
    <View pointerEvents="none" importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill}>
      <Canvas style={[styles.backdrop, { width, height }]}>
        <Rect {...bounds} color={monochrome ? '#0a0a0a' : '#0c0605'} />
        <Rect {...bounds}><RadialGradient c={warmGlow} r={warmRadius} colors={[secondary + '89', secondary + '00']} /></Rect>
        <Rect {...bounds}><RadialGradient c={coolGlow} r={coolRadius} colors={[accent + '8c', accent + '00']} /></Rect>
        <Rect {...bounds}><RadialGradient c={sweep} r={r * 0.38} colors={[secondary + '74', secondary + '00']} /></Rect>
        <Rect {...bounds}><RadialGradient c={{ x: width / 2, y: height / 2 }} r={r * 0.57}
          colors={vignette} positions={[0, 0.24, 1]} /></Rect>
      </Canvas>
    </View>
  );
});

type Props = {
  lines: Line[]; anchor: Anchor | null; active: boolean;
  accent?: string; secondary?: string; fontFamily: string; reduced?: boolean;
};

const grayscale = /^#(..)\1\1$/i;

export const VoxelLyrics = memo(function VoxelLyrics({ lines, anchor, active, accent = '#ffffff', secondary = '#a0a0a0',
  fontFamily, reduced = false }: Props) {
  const monochrome = grayscale.test(accent) && grayscale.test(secondary);
  const tokens = useMemo(() => buildTokens(lines), [lines]);
  const starts = useMemo(() => tokens.map(token => token.start), [tokens]);
  const transitions = useMemo(() => starts.map((_, i) => transitionAt(starts, i)), [starts]);
  const drift = useSharedValue(0);
  const driftElapsed = useSharedValue(0);
  const clock = useSharedValue<Anchor>({ position: -1, at: 0, speed: 0, length: 0 });
  const snap = useSharedValue(-1);
  const motion = useSharedValue<Motion>({ index: -1, cursor: -2, stretch: 0 });
  const [index, setIndex] = useState(-1);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const measure = useCallback(({ nativeEvent: { layout: { width, height } } }: LayoutChangeEvent) => {
    setSize(previous => previous.width === width && previous.height === height ? previous : { width, height });
  }, []);
  const updateMotion = useCallback((position: number, jump = false) => {
    'worklet';
    const previous = motion.get();
    const current = previous.index;
    // Reuse the active cue while playback stays between its start and the next cue.
    const start = current < 0 ? -Infinity : starts[current] ?? Infinity;
    const i = position >= start && position < (starts[current + 1] ?? Infinity) ? current : tokenAt(starts, position);
    if (jump) snap.set(i);
    else if (i !== current) snap.set(-1);

    const duration = i < 0 || reduced || snap.get() === i ? 0 : transitions[i];
    const t = duration ? clamp((position - starts[i]) / duration) : 1;
    const cursor = i < 0 ? -2 : i - 1 + t * (2 - t);
    const stretch = t === 1 ? 0 : Math.sin(Math.PI * t);
    if (i !== current || cursor !== previous.cursor || stretch !== previous.stretch) {
      motion.set({ index: i, cursor, stretch });
    }
    if (i !== current) scheduleOnRN(setIndex, i);
  }, [motion, reduced, snap, starts, transitions]);
  const frame = useFrameCallback(useCallback(({ timeSincePreviousFrame }) => {
    'worklet';
    const reading = clock.get();
    if (reading.speed > 0) updateMotion(positionAt(reading, performance.now()));
    if (!reduced) {
      const elapsed = driftElapsed.get() + (timeSincePreviousFrame ?? 0);
      driftElapsed.set(elapsed);
      if (elapsed - drift.get() * 1000 >= DRIFT_INTERVAL_MS) drift.set(elapsed / 1000);
    }
  }, [clock, drift, driftElapsed, reduced, updateMotion]), false);
  const animate = active && tokens.length > 0 && (anchor?.speed ?? 0) > 0;
  useEffect(() => {
    frame.setActive(animate);
    return () => frame.setActive(false);
  }, [frame, animate]);

  const sync = useCallback((position: number, speed: number, length: number) => {
    'worklet';
    const now = performance.now();
    const previous = clock.get();
    const jump = previous.position < 0 || Math.abs(positionAt(previous, now) - position) > 240;
    clock.set({ position, at: now, speed, length });
    updateMotion(position, jump);
  }, [clock, updateMotion]);
  useEffect(() => {
    if (active && anchor) scheduleOnUI(sync, positionAt(anchor, performance.now()), anchor.speed, anchor.length);
  }, [active, anchor, sync]);

  const { width, height } = size;
  const fs = Math.round(Math.min(width * 0.19, height * 0.24));
  return (
    <View style={styles.root} onLayout={measure}>
      {width > 0 && height > 0 && <>
        <Background width={width / BACKDROP_SCALE} height={height / BACKDROP_SCALE}
          accent={accent} secondary={secondary} monochrome={monochrome} drift={drift} />
        <BackgroundNoise width={width} height={height} />
        {index >= 0 && tokens.slice(Math.max(0, index - 2), index + 4).map((token, offset) => {
          const i = Math.max(0, index - 2) + offset;
          return <VWord key={i} token={token} i={i} size={fs} width={width} height={height}
            font={fontFamily} focus={i === index} reduced={reduced}
            rapid={Boolean(token.grouped) || transitions[i] < 95 || (i > 0 && transitions[i - 1] < 95)}
            accent={accent} secondary={secondary} monochrome={monochrome} motion={motion} />;
        })}
      </>}
    </View>
  );
});

const styles = StyleSheet.create({
  root: { flex: 1, width: '100%', overflow: 'hidden', backgroundColor: '#0a0a0a' },
  backdrop: { position: 'absolute', left: 0, top: 0, transformOrigin: 'top left', transform: [{ scale: BACKDROP_SCALE }] },
  slot: { position: 'absolute', left: 0, right: 0, top: '50%', alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', maxWidth: '92%', paddingVertical: 2 },
  word: { includeFontPadding: false, textAlign: 'center' },
  textRun: { flexShrink: 1 },
  ghost: { position: 'absolute' },
});
