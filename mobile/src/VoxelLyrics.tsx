import React, { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { PixelRatio, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Animated, {
  Extrapolation, interpolate, interpolateColor, useAnimatedReaction, useAnimatedStyle,
  useDerivedValue, useFrameCallback, useSharedValue, type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN, scheduleOnUI } from 'react-native-worklets';
import { Canvas, ImageShader, RadialGradient, Rect, useImage } from '@shopify/react-native-skia';
import { positionAt } from './lyricsClock';

export type Word = [start: number, end: number, text: string];
export type Line = { start: number; end: number; text: string; words: Word[] };
type Token = { t: number; text: string; emphasis: boolean; grouped?: boolean };
type Anchor = { position: number; at: number; speed: number; length: number };

const TRANSITION_MS = 190;
const MIN_WORD_HOLD_MS = 140;
const RAPID_GROUP_LIMIT = 3;
const DRIFT_INTERVAL_MS = 66;
const BACKDROP_SCALE = 2;
const STACK = [-2, -1, 0, 1, 2];
const OFFSETS = [-0.266, -0.172, 0, 0.156, 0.266];

export function buildTokens(lines: Line[]): Token[] {
  const tokens: Token[] = [];
  lines.forEach((line, i) => {
    const words: Word[] = line.words.length ? line.words : [[line.start, line.end, line.text]];
    const valid = words.flatMap(([start, end, text]): Word[] => {
      const word = text.trim().replace(/[,.!?]$/, '');
      return word ? [[start, end, word]] : [];
    });
    for (let j = 0; j < valid.length;) {
      const [t, , word] = valid[j];
      let text = word;
      let next = j + 1;
      // Give very short cues a shared, readable slot without delaying their first word.
      while (next < valid.length && valid[next][0] - t < MIN_WORD_HOLD_MS &&
        (next - j < RAPID_GROUP_LIMIT || valid[next][0] === t)) {
        text += ' ' + valid[next][2];
        next++;
      }
      tokens.push({ t, text, grouped: next - j > 1, emphasis: i % 2 === 0 && next === valid.length });
      j = next;
    }
    const last = valid.at(-1);
    if (i % 2 === 1 && last && !tokens.at(-1)?.grouped) {
      const [start, end, text] = last;
      const t = Math.max(start + (end - start) * 0.6, line.end - 650, start + MIN_WORD_HOLD_MS);
      if (line.end - t >= MIN_WORD_HOLD_MS) tokens.push({ t, text: '(' + text + ')', emphasis: false });
    }
  });
  return tokens.sort((a, b) => a.t - b.t);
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
  const gap = (starts[index + 1] ?? Infinity) - starts[index];
  // Let short cues reach the center early. A single-frame transition is clearer as a cut.
  return gap < MIN_WORD_HOLD_MS ? 0 : Math.min(TRANSITION_MS, gap * 0.42);
}

function clamp(value: number) {
  'worklet';
  return Math.min(1, Math.max(0, value));
}

type Motion = { cursor: number; index: number; stretch: number };
type LetterProps = {
  glyph: string; offset: number; i: number; fs: number; font: string; n: number;
  motion: SharedValue<Motion>; color: SharedValue<string>;
};

const InkLetter = memo(function InkLetter({ glyph, offset, i, fs, font, n, motion, color }: LetterProps) {
  const style = useAnimatedStyle(() => {
    const { cursor, stretch } = motion.get();
    const focus = 1 - clamp(Math.abs(i - cursor));
    const arch = Math.min(8, offset ** 2 * 0.72);
    const wave = Math.sin(cursor * Math.PI + n * 0.8) * stretch * 1.4;
    return { color: color.get(), transform: [
      { translateY: (arch + wave) * focus * fs / 72 },
      { rotate: offset * 2.2 * focus + 'deg' },
    ] };
  });
  return <Animated.Text style={[styles.word, { fontFamily: font, fontSize: fs, lineHeight: Math.round(fs * 1.03) }, style]}>{glyph}</Animated.Text>;
});

type VWordProps = {
  token: Token; i: number; size: number; width: number; height: number; font: string;
  focus: boolean; reduced: boolean; rapid: boolean; accent: string; secondary: string;
  motion: SharedValue<Motion>;
};

const VWord = memo(function VWord({ token, i, size, width, height, font, focus, reduced, rapid,
  accent, secondary, motion }: VWordProps) {
  const glyphs = useMemo(() => Array.from(token.text), [token.text]);
  const fs = Math.min(size, width / (Math.max(1, glyphs.length) * 0.76 + 0.9));
  const box = useAnimatedStyle(() => {
    const { cursor, stretch } = motion.get();
    const rel = i - cursor;
    const scale = interpolate(rel, STACK, [0.12, 0.3, 1, 0.28, 0.12], Extrapolation.CLAMP);
    return {
      opacity: interpolate(rel, [-1.2, -1, 0, 1, 1.2], [0, 0.9, 1, 0.9, 0], Extrapolation.CLAMP),
      transform: [
        { translateY: interpolate(rel, STACK, OFFSETS, Extrapolation.CLAMP) * height },
        { scaleX: scale },
        { scaleY: scale * (1 + stretch * 0.22 * (1 - clamp(Math.abs(rel)))) },
        { skewX: (rel < 0 ? -14 * clamp(-rel) : 0) + 'deg' },
      ],
    };
  });
  const pill = useAnimatedStyle(() => ({
    backgroundColor: token.emphasis ?
      interpolateColor(clamp(Math.abs(i - motion.get().cursor)), [0, 1], ['#f6b27c', '#f6b27c00']) : 'transparent',
  }));
  const color = useDerivedValue(() => {
    const { cursor, index, stretch } = motion.get();
    const base = interpolateColor(clamp(Math.abs(i - cursor)), [0, 1],
      [token.emphasis ? '#7a1010' : accent, secondary]);
    return interpolateColor(i === index ? stretch * 0.85 : 0, [0, 1], [base, '#ff6a1a']);
  });
  const ink = useAnimatedStyle(() => ({ color: color.get() }));
  const ghost = useAnimatedStyle(() => {
    const { cursor, stretch } = motion.get();
    const trail = stretch * (1 - clamp(Math.abs(i - cursor)));
    return { opacity: trail * 0.3, color: color.get(), transform: [{ translateY: trail * fs * 0.14 }] };
  });
  // Keep complex shaping and long words in a single native text run.
  const letters = focus && !reduced && !rapid && glyphs.length <= 11 && /^[A-Za-z0-9()'-]+$/.test(token.text);
  return (
    <Animated.View pointerEvents="none" accessible={focus} accessibilityLabel={token.text}
      importantForAccessibility={focus ? 'yes' : 'no-hide-descendants'}
      style={[styles.slot, { height: size * 1.3, marginTop: -size * 0.65 }, box]}>
      {!reduced && !rapid && <Animated.Text numberOfLines={1}
        style={[styles.word, styles.ghost, { fontFamily: font, fontSize: fs, lineHeight: Math.round(fs * 1.03) }, ghost]}>{token.text}</Animated.Text>}
      <Animated.View style={[styles.row, { borderRadius: fs * 0.2, paddingHorizontal: fs * 0.19 }, pill]}>
        {letters ? glyphs.map((glyph, n) => (
          <InkLetter key={n} glyph={glyph} n={n} offset={n - (glyphs.length - 1) / 2}
            i={i} fs={fs} font={font} motion={motion} color={color} />
        )) : <Animated.Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.55}
          style={[styles.word, { fontFamily: font, fontSize: fs, lineHeight: Math.round(fs * 1.03) }, ink]}>{token.text}</Animated.Text>}
      </Animated.View>
    </Animated.View>
  );
});

const BackgroundDust = memo(function BackgroundDust({ width, height }: { width: number; height: number }) {
  const dust = useImage(require('../assets/voxel-dust.png'));
  if (!dust) return null;
  const tileSize = dust.width() / PixelRatio.get();
  return (
    <View pointerEvents="none" importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill}>
      <Canvas style={StyleSheet.absoluteFill}>
        <Rect x={0} y={0} width={width} height={height}>
          <ImageShader image={dust} tx="repeat" ty="repeat" fit="fill"
            rect={{ x: 0, y: 0, width: tileSize, height: tileSize }} />
        </Rect>
      </Canvas>
    </View>
  );
});

function Background({ width, height, accent, secondary, drift }: {
  width: number; height: number; accent: string; secondary: string;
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
  const warmRadius = useDerivedValue(() => r * (0.48 + 0.10 * Math.sin(drift.get() * 1.3)));
  const coolRadius = useDerivedValue(() => r * (0.50 + 0.12 * Math.cos(drift.get() * 1.08)));
  const gray = /^#(..)\1\1$/i;
  const neutral = gray.test(accent) && gray.test(secondary);
  const vignette = neutral ? ['#080808f1', '#080808dc', '#08080800'] : ['#080404f1', '#080404dc', '#08040400'];
  const bounds = { x: 0, y: 0, width, height };
  return (
    <View pointerEvents="none" importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill}>
      <Canvas style={[styles.backdrop, { width, height }]}>
        <Rect {...bounds} color={neutral ? "#0a0a0a" : "#0c0605"} />
        <Rect {...bounds}><RadialGradient c={warmGlow} r={warmRadius} colors={[secondary + 'ac', secondary + '00']} /></Rect>
        <Rect {...bounds}><RadialGradient c={coolGlow} r={coolRadius} colors={[accent + '9a', accent + '00']} /></Rect>
        <Rect {...bounds}><RadialGradient c={sweep} r={r * 0.43} colors={[secondary + '92', secondary + '00']} /></Rect>
        <Rect {...bounds}><RadialGradient c={{ x: width / 2, y: height / 2 }} r={r * 0.57}
          colors={vignette} positions={[0, 0.24, 1]} /></Rect>
      </Canvas>
    </View>
  );
}

type Props = {
  lines: Line[]; pos: SharedValue<number>; anchor: Anchor | null; active: boolean;
  accent?: string; secondary?: string; fontFamily: string; reduced?: boolean;
};

export function VoxelLyrics({ lines, pos, anchor, active, accent = '#e10600', secondary = '#c8920a',
  fontFamily, reduced = false }: Props) {
  const tokens = useMemo(() => buildTokens(lines), [lines]);
  const starts = useMemo(() => tokens.map(token => token.t), [tokens]);
  const drift = useSharedValue(0);
  const driftElapsed = useSharedValue(0);
  const clock = useSharedValue<Anchor>({ position: -1, at: 0, speed: 0, length: 0 });
  const snap = useSharedValue(-1);
  const [index, setIndex] = useState(-1);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const measure = useCallback(({ nativeEvent: { layout: { width, height } } }: LayoutChangeEvent) => {
    setSize(previous => previous.width === width && previous.height === height ? previous : { width, height });
  }, []);
  const frame = useFrameCallback(useCallback(({ timeSincePreviousFrame }) => {
    'worklet';
    const reading = clock.get();
    if (reading.speed > 0) pos.set(positionAt(reading, performance.now()));
    if (!reduced) {
      const elapsed = driftElapsed.get() + (timeSincePreviousFrame ?? 0);
      driftElapsed.set(elapsed);
      if (elapsed - drift.get() * 1000 >= DRIFT_INTERVAL_MS) drift.set(elapsed / 1000);
    }
  }, [clock, drift, driftElapsed, pos, reduced]), false);
  const animate = active && (!reduced || (tokens.length > 0 && (anchor?.speed ?? 0) > 0));
  useEffect(() => {
    frame.setActive(animate);
    return () => frame.setActive(false);
  }, [frame, animate]);

  const sync = useCallback((position: number, speed: number, length: number) => {
    'worklet';
    if (pos.get() < 0 || Math.abs(pos.get() - position) > 240) snap.set(tokenAt(starts, position));
    clock.set({ position, at: performance.now(), speed, length });
    pos.set(position);
  }, [clock, pos, snap, starts]);
  useEffect(() => {
    if (active && anchor) scheduleOnUI(sync, positionAt(anchor, performance.now()), anchor.speed, anchor.length);
  }, [active, anchor, sync]);

  const k = useDerivedValue(() => tokenAt(starts, pos.get()));
  useAnimatedReaction(() => k.get(), (value, previous) => {
    if (value !== previous) scheduleOnRN(setIndex, value);
  });
  const motion = useSharedValue<Motion>({ index: -1, cursor: -2, stretch: 0 });
  useAnimatedReaction(() => {
    const i = k.get();
    if (i < 0) return { index: i, cursor: -2, stretch: 0 };
    const duration = transitionAt(starts, i);
    const t = reduced || snap.get() === i || duration === 0 ? 1 : clamp((pos.get() - starts[i]) / duration);
    return { index: i, cursor: i - (1 - t) ** 4, stretch: t === 1 ? 0 : Math.sin(Math.PI * t) };
  }, (next, previous) => {
    if (!previous || next.cursor !== previous.cursor || next.index !== previous.index || next.stretch !== previous.stretch) {
      motion.set(next);
    }
  });
  useAnimatedReaction(() => k.get(), (value, previous) => {
    if (previous !== null && value !== previous && snap.get() === previous) snap.set(-1);
  });

  const { width, height } = size;
  const fs = Math.round(Math.min(width * 0.19, height * 0.24));
  return (
    <View style={styles.root} onLayout={measure}>
      {width > 0 && height > 0 && <>
        <Background width={width / BACKDROP_SCALE} height={height / BACKDROP_SCALE} accent={accent} secondary={secondary} drift={drift} />
        <BackgroundDust width={width} height={height} />
        {tokens.slice(Math.max(0, index - 2), index + 4).map((token, offset) => {
          const i = Math.max(0, index - 2) + offset;
          return <VWord key={i} token={token} i={i} size={fs} width={width} height={height}
            font={fontFamily} focus={i === index} reduced={reduced}
            rapid={Boolean(token.grouped) || transitionAt(starts, i) < 95 || (i > 0 && transitionAt(starts, i - 1) < 95)} accent={accent} secondary={secondary} motion={motion} />;
        })}
      </>}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, width: '100%', overflow: 'hidden', backgroundColor: '#0c0605' },
  backdrop: { position: 'absolute', left: 0, top: 0, transformOrigin: 'top left', transform: [{ scale: BACKDROP_SCALE }] },
  slot: { position: 'absolute', left: 0, right: 0, top: '50%', alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 2 },
  word: { includeFontPadding: false },
  ghost: { position: 'absolute' },
});
