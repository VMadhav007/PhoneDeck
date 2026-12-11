export const panelBorder = { borderColor: '#111114', borderWidth: 6 };

export function panelMotionForDock(progress, horizontalScale = 0.98, dockOffsetY = -14) {
  const interpolate = (from, to) => progress.interpolate({ inputRange: [0, 1], outputRange: [from, to] });
  return { transform: [
    { translateY: interpolate(0, dockOffsetY) },
    { scaleX: interpolate(1, horizontalScale) },
    { scaleY: interpolate(1, 0.94) },
  ] };
}
