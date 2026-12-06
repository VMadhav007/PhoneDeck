import React, { useEffect, useRef } from 'react';
import { Animated, Image, StyleSheet, Text, useAnimatedValue, View } from 'react-native';
import { Image as Cover } from 'expo-image';
import { elapsed, fonts, useDeckLayout } from './ui';

const reference = require('../assets/music-vinyl-reference.jpg');
// Dimensions after rotating the original portrait artwork 90° counterclockwise.
const imageWidth = 1000;
const imageHeight = 677;
const crop = { x: 55, y: 56, width: 890, height: 565 };
const dockClearance = 58;
const record = { x: 679, y: 320, radius: 206, labelRadius: 113 };
const turn = 2 * Math.PI;
const microseconds = 1e6;
const seekStep = 10 * microseconds;

export default function VinylFace({ active, title, artist, artwork, track, position, startingPosition,
  length, seekable, problem, onArtworkError, setSwipeEnabled, onStart, onPreview, onCancel, onCommit }) {
  const { contentWidth, height } = useDeckLayout();
  const scale = Math.max(0, Math.min(contentWidth / crop.width, (height - dockClearance) / crop.height));
  const image = { width: imageWidth * scale, height: imageHeight * scale };
  const radius = record.radius * scale;
  const labelSize = 2 * record.labelRadius * scale;
  const rotation = useAnimatedValue(0);
  const angle = useRef(0);
  const gesture = useRef(null);
  const canSeek = Boolean(active && seekable);
  const time = elapsed(position);

  useEffect(() => {
    angle.current = 0;
    rotation.setValue(0);
  }, [rotation, track]);

  useEffect(() => {
    if (active || !gesture.current) return;
    gesture.current = null;
    setSwipeEnabled(true);
    onCancel();
  }, [active, onCancel, setSwipeEnabled]);

  useEffect(() => () => {
    if (gesture.current) setSwipeEnabled(true);
  }, [setSwipeEnabled]);

  function polar({ locationX, locationY }) {
    const x = locationX - radius;
    const y = locationY - radius;
    return { angle: Math.atan2(y, x), distance: Math.hypot(x, y) };
  }

  function start({ nativeEvent }) {
    const { angle: initialAngle } = polar(nativeEvent);
    const initialPosition = Math.max(0, Math.min(length, startingPosition));
    gesture.current = { lastAngle: initialAngle, position: initialPosition, travel: 0 };
    setSwipeEnabled(false);
    onStart();
  }

  function move({ nativeEvent }) {
    const drag = gesture.current;
    if (!drag) return;
    if (nativeEvent.touches.length !== 1) {
      finish(false);
      return;
    }

    const point = polar(nativeEvent);
    // The angle becomes unstable near the spindle. Resume from the next valid point.
    const next = point.distance >= radius * 0.2 ? point.angle : null;
    const previous = drag.lastAngle;
    drag.lastAngle = next;
    if (previous === null || next === null) return;

    const delta = (next - previous + 1.5 * turn) % turn - Math.PI;
    angle.current = (angle.current + delta) % turn;
    rotation.setValue(angle.current);
    drag.travel += Math.abs(delta);
    const seekPerTurn = Math.min(length, 60 * microseconds);
    drag.position = Math.max(0, Math.min(length, drag.position + delta / turn * seekPerTurn));
    onPreview(drag.position);
  }

  function finish(commit) {
    const drag = gesture.current;
    if (!drag) return;
    gesture.current = null;
    setSwipeEnabled(true);
    if (commit && drag.travel > 0.08) onCommit(drag.position);
    else onCancel();
  }

  return <View style={local.screen}>
    <View style={[local.canvas, { width: crop.width * scale, height: crop.height * scale }]}>
      <Image source={reference} accessible={false} resizeMode="stretch"
        style={[local.reference, {
          width: image.height, height: image.width,
          left: (image.width - image.height) / 2 - crop.x * scale,
          top: (image.height - image.width) / 2 - crop.y * scale,
        }]} />
      <View style={[local.record, {
        width: 2 * radius, height: 2 * radius,
        left: (record.x - crop.x) * scale - radius,
        top: (record.y - crop.y) * scale - radius,
      }]}
        accessible accessibilityRole="adjustable" accessibilityLabel={[title, artist].filter(Boolean).join(', ')}
        accessibilityHint={canSeek ? 'Turn clockwise to seek forward or counterclockwise to seek backward' : undefined}
        accessibilityValue={{ text: length > 1 ? time + ' of ' + elapsed(length / microseconds) : time }}
        accessibilityActions={canSeek ? [{ name: 'increment' }, { name: 'decrement' }] : []}
        onAccessibilityAction={({ nativeEvent: { actionName } }) => {
          if (!canSeek || !['increment', 'decrement'].includes(actionName)) return;
          const offset = actionName === 'increment' ? seekStep : -seekStep;
          onCommit(Math.max(0, Math.min(length, startingPosition + offset)));
        }}
        onStartShouldSetResponder={event => {
          if (!canSeek) return false;
          const { distance } = polar(event.nativeEvent);
          return distance <= radius && distance >= radius * 0.2;
        }}
        onResponderGrant={start} onResponderMove={move}
        onResponderRelease={() => finish(true)} onResponderTerminate={() => finish(false)}>
        <View pointerEvents="none" style={[local.label, {
          width: labelSize, height: labelSize, borderRadius: labelSize / 2,
        }]}>
          <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ rotate: rotation.interpolate({
            inputRange: [0, turn], outputRange: ['0deg', '360deg'],
          }) }] }]}>
            {artwork && <Cover source={{ uri: artwork }} style={local.artwork}
              recyclingKey={track || artwork} cachePolicy="none"
              onError={onArtworkError} />}
            <View style={local.labelMark} />
          </Animated.View>
          <Text numberOfLines={2} style={local.title}>{title}</Text>
          {artist ? <Text numberOfLines={1} style={local.artist}>{artist}</Text> : null}
          {length > 1 && <Text style={local.time}>{time}</Text>}
        </View>
      </View>
    </View>
    {problem ? <Text accessibilityLiveRegion="polite" numberOfLines={2} style={local.problem}>{problem}</Text> : null}
  </View>;
}

const local = StyleSheet.create({
  screen: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingBottom: dockClearance },
  canvas: { overflow: 'hidden' },
  reference: { position: 'absolute', transform: [{ rotate: '-90deg' }] },
  record: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  label: { overflow: 'hidden', backgroundColor: '#191b1d', borderWidth: 1, borderColor: '#b3b7b9',
    alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  artwork: { ...StyleSheet.absoluteFillObject, width: '100%', height: '100%', opacity: 0.32 },
  labelMark: { position: 'absolute', width: 3, height: 9, borderRadius: 2,
    alignSelf: 'center', top: 3, backgroundColor: '#e0b475' },
  title: { color: '#fff', fontFamily: fonts.body, fontWeight: '700', fontSize: 13, textAlign: 'center' },
  artist: { color: '#e3e1dc', fontFamily: fonts.body, fontSize: 11, textAlign: 'center' },
  time: { color: '#f4cc90', fontFamily: fonts.mono, fontSize: 10, marginTop: 3 },
  problem: { position: 'absolute', bottom: dockClearance + 4, left: 32, right: 32, textAlign: 'center',
    fontFamily: fonts.body, fontSize: 12, color: '#f4cc90', backgroundColor: '#151515' },
});
