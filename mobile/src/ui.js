import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

export const colors = {
  background: '#101419',
  panel: '#1b222a',
  line: '#34414c',
  text: '#f1f5f7',
  muted: '#a6b5c0',
  accent: '#7ee2cc',
  ink: '#102620',
  danger: '#ffb0ab',
};

export const styles = StyleSheet.create({
  app: { flex: 1, backgroundColor: colors.background },
  frame: { flex: 1, width: '100%', maxWidth: 1000, alignSelf: 'center' },
  content: { padding: 16, gap: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  split: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  card: { backgroundColor: colors.panel, borderColor: colors.line, borderWidth: 1, borderRadius: 16, padding: 14, gap: 10 },
  heading: { color: colors.text, fontSize: 24, fontWeight: '700' },
  label: { color: colors.text, fontSize: 16, fontWeight: '600' },
  muted: { color: colors.muted, fontSize: 14 },
  error: { color: colors.danger, fontSize: 14 },
  button: { minHeight: 46, alignItems: 'center', justifyContent: 'center', borderRadius: 12,
    paddingHorizontal: 13, paddingVertical: 8, backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.line },
  selected: { backgroundColor: colors.accent, borderColor: colors.accent },
  input: { color: colors.text, borderColor: colors.line, borderWidth: 1, borderRadius: 10, padding: 10, minWidth: 88 },
});

export function Button({ label, onPress, disabled = false, selected, danger = false, style, role = 'button' }) {
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityState={{ disabled, selected }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.button, selected && styles.selected, style,
        (disabled || pressed) && { opacity: disabled ? 0.46 : 0.75 }]}
    >
      <Text style={{ color: selected ? colors.ink : danger ? colors.danger : colors.text,
        fontWeight: '700', textAlign: 'center' }}>
        {label}
      </Text>
    </Pressable>
  );
}

export function Message({ error, children }) {
  if (!children) return null;
  return <Text accessibilityLiveRegion="polite" style={error ? styles.error : styles.muted}>{children}</Text>;
}

export function Meter({ value, color = colors.accent, trackColor = colors.line, height = 4 }) {
  return (
    <View style={{ height, borderRadius: height / 2, backgroundColor: trackColor, overflow: 'hidden' }}>
      <View style={{ width: Math.max(0, Math.min(100, value || 0)) + '%', height, backgroundColor: color }} />
    </View>
  );
}

export function units(value, suffix, scale = 1, decimals = 0) {
  return Number.isFinite(value) ? (value / scale).toFixed(decimals) + suffix : '—';
}

export function elapsed(seconds) {
  const whole = Math.max(0, Math.floor(seconds || 0));
  return Math.floor(whole / 60) + ':' + String(whole % 60).padStart(2, '0');
}
