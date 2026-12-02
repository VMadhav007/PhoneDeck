import React, { createContext, useContext } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Feather from '@expo/vector-icons/Feather';

export const fonts = {
  body: 'SpaceGrotesk', heading: 'SpaceGroteskMedium', mono: 'SpaceMono', display: 'Doto',
  dock: 'InterText', dockHeading: 'InterDisplayLight',
};

const palettes = {
  dark: {
    background: '#000000', panel: '#101010', panelRaised: '#1A1A1A', line: '#303030',
    outline: '#6B6B6B', text: '#F4F4F0', muted: '#A4A4A0', ink: '#000000',
    signal: '#FA6B50', danger: '#FF6C71', success: '#90C9A5', ripple: '#FFFFFF24',
  },
  light: {
    background: '#F5F4EF', panel: '#EBEAE4', panelRaised: '#E2E0D8', line: '#CCCAC1',
    outline: '#77756E', text: '#171714', muted: '#57564F', ink: '#F5F4EF',
    signal: '#AB371E', danger: '#B5131A', success: '#2D6545', ripple: '#0000001C',
  },
};

const frameWidth = 1000;

function makeTheme(mode, colors) {
  const styles = StyleSheet.create({
    app: { flex: 1, backgroundColor: colors.background },
    frame: { flex: 1, width: '100%', maxWidth: frameWidth, alignSelf: 'center' },
    content: { padding: 20, gap: 16 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
    split: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
    card: { backgroundColor: colors.panel, borderRadius: 8, padding: 16, gap: 12 },
    heading: { color: colors.text, fontFamily: fonts.heading, fontSize: 40, lineHeight: 44, letterSpacing: -2 },
    label: { color: colors.text, fontFamily: fonts.body, fontSize: 16 },
    muted: { color: colors.muted, fontFamily: fonts.body, fontSize: 16 },
    caption: { color: colors.muted, fontFamily: fonts.mono, fontSize: 11, letterSpacing: 0.6, textTransform: 'uppercase' },
    readout: { color: colors.text, fontFamily: fonts.mono, fontVariant: ['tabular-nums'] },
    error: { color: colors.danger, fontFamily: fonts.body, fontSize: 16 },
    button: { minHeight: 48, minWidth: 48, flexDirection: 'row', gap: 8, alignItems: 'center',
      justifyContent: 'center', borderRadius: 6, paddingHorizontal: 12, paddingVertical: 8,
      backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.outline },
    buttonText: { flexShrink: 1, fontFamily: fonts.body, fontSize: 16, textAlign: 'center' },
    input: { color: colors.text, fontFamily: fonts.mono, backgroundColor: colors.panel,
      borderColor: colors.outline, borderWidth: 1, borderRadius: 6, padding: 12, minWidth: 88, minHeight: 48 },
  });
  return { mode, colors, styles };
}

export const themes = {
  dark: makeTheme('dark', palettes.dark),
  light: makeTheme('light', palettes.light),
};
export const ThemeContext = createContext(themes.dark);
export const useTheme = () => useContext(ThemeContext);

export const DeckLayoutContext = createContext(null);
export const useDeckLayout = () => useContext(DeckLayoutContext);

export function Icon({ name, color, size = 20 }) {
  const { colors } = useTheme();
  return <Feather name={name} color={color ?? colors.text} size={size} accessible={false} importantForAccessibility="no" />;
}

export function Button({ label, onPress, disabled = false, selected, danger = false,
  icon, iconOnly = false, style, role = 'button' }) {
  const { colors, styles } = useTheme();
  const foreground = selected ? colors.ink : danger ? colors.danger : colors.text;
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityLabel={label}
      accessibilityState={{ disabled, selected }}
      disabled={disabled}
      onPress={onPress}
      android_ripple={{ color: colors.ripple, foreground: true }}
      style={({ pressed, focused }) => [styles.button, selected && { backgroundColor: colors.text, borderColor: colors.text },
        style, focused && { borderColor: foreground }, disabled ? { opacity: 0.48 } : pressed && { opacity: 0.72 }]}
    >
      {icon ? <Icon name={icon} color={foreground} /> : null}
      {!iconOnly && <Text style={[styles.buttonText, { color: foreground }]}>{label}</Text>}
    </Pressable>
  );
}

export function Message({ error, children }) {
  const { styles } = useTheme();
  if (!children) return null;
  return <Text accessibilityLiveRegion="polite" style={error ? styles.error : styles.muted}>{children}</Text>;
}

export function units(value, suffix, scale = 1, decimals = 0) {
  return Number.isFinite(value) ? (value / scale).toFixed(decimals) + suffix : '—';
}

export function elapsed(seconds) {
  const whole = Math.max(0, Math.floor(seconds || 0));
  return Math.floor(whole / 60) + ':' + String(whole % 60).padStart(2, '0');
}
