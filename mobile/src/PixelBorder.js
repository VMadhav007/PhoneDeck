import React, { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

const step = 3;

const PixelOutline = memo(function PixelOutline({ backgroundColor, borderColor, borderWidth }) {
  const sides = { backgroundColor, borderColor, borderLeftWidth: borderWidth, borderRightWidth: borderWidth };
  const join = { position: 'absolute', width: step, height: borderWidth, backgroundColor: borderColor };
  return (
    <View pointerEvents="none" importantForAccessibility="no-hide-descendants"
      style={StyleSheet.absoluteFill}>
      <View style={[outlineStyles.middle, sides]}>
        <View style={[join, { top: 0, left: 0 }]} />
        <View style={[join, { top: 0, right: 0 }]} />
        <View style={[join, { bottom: 0, left: 0 }]} />
        <View style={[join, { bottom: 0, right: 0 }]} />
      </View>
      <View style={[outlineStyles.cornerStep, sides, { top: step }]}>
        <View style={[join, { top: 0, left: 0 }]} />
        <View style={[join, { top: 0, right: 0 }]} />
      </View>
      <View style={[outlineStyles.cornerStep, sides, { bottom: step }]}>
        <View style={[join, { bottom: 0, left: 0 }]} />
        <View style={[join, { bottom: 0, right: 0 }]} />
      </View>
      <View style={[outlineStyles.edge, sides, { top: 0, borderTopWidth: borderWidth }]} />
      <View style={[outlineStyles.edge, sides, { bottom: 0, borderBottomWidth: borderWidth }]} />
    </View>
  );
});

const outlineStyles = StyleSheet.create({
  middle: { position: 'absolute', top: step * 2, right: 0, bottom: step * 2, left: 0 },
  cornerStep: { position: 'absolute', height: step, right: step, left: step },
  edge: { position: 'absolute', height: step, right: step * 2, left: step * 2 },
});

function surface(style) {
  const { backgroundColor, borderColor, borderWidth, ...layout } = StyleSheet.flatten(style) || {};
  if (!borderWidth) return { layout: style };
  return { layout, outline: { backgroundColor, borderColor, borderWidth } };
}

export function PixelView({ style, children, ...props }) {
  const { layout, outline } = surface(style);
  return (
    <View {...props} style={layout}>
      {outline && <PixelOutline {...outline} />}
      {children}
    </View>
  );
}

export function PixelPressable({ style, children, ...props }) {
  const getSurface = state => surface(typeof style === 'function' ? style(state) : style);
  return (
    <Pressable {...props} style={state => getSurface(state).layout}>
      {state => {
        const { outline } = getSurface(state);
        return (
          <>
            {outline && <PixelOutline {...outline} />}
            {children}
          </>
        );
      }}
    </Pressable>
  );
}
