import React, { memo, useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { sendMouse, useFeed } from './bridge';
import { PixelGrid } from './Indicators';
import { useDeckLayout, useTheme } from './ui';

const batchSize = 16;
const frameMs = 1000 / 60;
const pointerGain = 2.6;
const clickAreaTop = 0.78;
const padAspectRatio = 2;
const bound = value => Math.round(Math.max(-1600, Math.min(1600, value)) * 10) / 10;
const untilNextFrame = lastSent => Math.max(0, frameMs - (performance.now() - lastSent));

export default memo(function Mouse({ active, canUpdate, setSwipeEnabled }) {
  const { colors, styles } = useTheme();
  const { contentWidth, height } = useDeckLayout();
  const padWidth = Math.max(96, Math.min(620, contentWidth - 40, (height - 116) * padAspectRatio));
  const padHeight = padWidth / padAspectRatio;
  const connection = useFeed('/connection', active, 2500, canUpdate);
  const token = connection.data?.mouse === null && active ? connection.data.token : null;
  const [error, setError] = useState('');
  const [touching, setTouching] = useState(false);
  const transport = useRef({ token: null, queue: [], timer: null, sending: false, lastSent: -Infinity, failed: false });
  const motion = useRef({ dx: 0, dy: 0, frame: null });
  const gesture = useRef(null);
  const status = error || connection.error || connection.data?.mouse ||
    (connection.data && !('mouse' in connection.data) ? 'Restart the desktop bridge to use Mouse.' : '');

  const flush = useCallback(async function flush() {
    const stream = transport.current;
    stream.timer = null;
    if (stream.sending || !stream.token || !stream.queue.length) return;

    const requestToken = stream.token;
    const batch = stream.queue.splice(0, batchSize);
    for (const event of batch) {
      if (event[0] === 'move' || event[0] === 'scroll') {
        event[1] = bound(event[1]);
        event[2] = bound(event[2]);
      }
    }
    stream.sending = true;
    stream.lastSent = performance.now();
    try {
      await sendMouse(requestToken, batch);
      if (stream.token === requestToken && stream.failed) {
        stream.failed = false;
        setError('');
      }
    } catch (failure) {
      if (stream.token === requestToken) {
        stream.failed = true;
        stream.queue.length = 0;
        setError(failure.message);
      }
    } finally {
      stream.sending = false;
      if (stream.token && stream.queue.length) {
        stream.timer = setTimeout(flush, untilNextFrame(stream.lastSent));
      }
    }
  }, []);

  useEffect(() => {
    const stream = transport.current;
    stream.token = token;
    return () => {
      clearTimeout(stream.timer);
      stream.timer = null;
      stream.queue.length = 0;
      stream.token = null;
      if (motion.current.frame !== null) cancelAnimationFrame(motion.current.frame);
      motion.current = { dx: 0, dy: 0, frame: null };
      if (gesture.current) {
        gesture.current = null;
        setSwipeEnabled(true);
      }
    };
  }, [token, setSwipeEnabled]);

  useEffect(() => {
    if (!token) setTouching(false);
  }, [token]);

  function enqueue(kind, ...values) {
    const stream = transport.current;
    if (!stream.token) return;
    const tail = stream.queue.at(-1);
    if ((kind === 'move' || kind === 'scroll') && tail?.[0] === kind) {
      tail[1] += values[0];
      tail[2] += values[1];
    } else if (stream.queue.length < batchSize * 2) {
      stream.queue.push([kind, ...values]);
    }
    if (stream.timer === null && !stream.sending) {
      stream.timer = setTimeout(flush, untilNextFrame(stream.lastSent));
    }
  }

  function sendMotionFrame() {
    const remaining = motion.current;
    remaining.frame = null;
    // Spread uneven touch samples over display frames while preserving their sum.
    const fraction = Math.hypot(remaining.dx, remaining.dy) >= 0.6 ? 0.65 : 1;
    const dx = remaining.dx * fraction;
    const dy = remaining.dy * fraction;
    remaining.dx -= dx;
    remaining.dy -= dy;
    if (dx || dy) enqueue('move', dx, dy);
    if (remaining.dx || remaining.dy) remaining.frame = requestAnimationFrame(sendMotionFrame);
  }

  function finishMotion() {
    const { dx, dy, frame } = motion.current;
    if (frame !== null) cancelAnimationFrame(frame);
    motion.current = { dx: 0, dy: 0, frame: null };
    if (dx || dy) enqueue('move', dx, dy);
  }

  function click(button) {
    finishMotion();
    enqueue('click', button);
  }

  function beginTouch({ nativeEvent: { touches, locationX, locationY } }) {
    const touch = touches[0];
    if (!touch) return;
    setSwipeEnabled(false);
    setTouching(true);
    gesture.current = {
      x: touch.pageX, y: touch.pageY, count: 1, maxFingers: 1,
      inRightClickArea: (touch.locationX ?? locationX) >= padWidth / 2 &&
        (touch.locationY ?? locationY) >= padHeight * clickAreaTop,
      dx: 0, dy: 0, moved: false, scrolled: false, started: performance.now(),
    };
  }

  function moveTouch({ nativeEvent: { touches } }) {
    const current = gesture.current;
    const count = Math.min(touches.length, 2);
    if (!current || count === 0) return;
    const first = touches[0];
    const second = count === 2 ? touches[1] : first;
    const x = (first.pageX + second.pageX) / 2;
    const y = (first.pageY + second.pageY) / 2;
    current.maxFingers = Math.max(current.maxFingers, count);
    if (count !== current.count) {
      if (count === 2) finishMotion();
      Object.assign(current, { x, y, count, dx: 0, dy: 0 });
      return;
    }
    if (count < current.maxFingers) return;
    const dx = x - current.x;
    const dy = y - current.y;
    current.x = x;
    current.y = y;
    current.dx += dx;
    current.dy += dy;
    if (!current.moved && Math.hypot(current.dx, current.dy) < 3) return;

    current.moved = true;
    if (count === 2) {
      current.scrolled = true;
      enqueue('scroll', -current.dx * 0.65, -current.dy * 0.65);
    } else {
      const remaining = motion.current;
      remaining.dx += current.dx * pointerGain;
      remaining.dy += current.dy * pointerGain;
      if (remaining.frame === null) remaining.frame = requestAnimationFrame(sendMotionFrame);
    }
    current.dx = 0;
    current.dy = 0;
  }

  function endTouch(cancelled) {
    const current = gesture.current;
    if (!current) return;
    gesture.current = null;
    setSwipeEnabled(true);
    setTouching(false);
    if (current.scrolled) enqueue('end-scroll');
    if (!cancelled && !current.moved && performance.now() - current.started < 300) {
      click(current.maxFingers === 2 || current.inRightClickArea ? 'right' : 'left');
    }
  }

  return (
    <View style={[styles.frame, styles.content, local.frame]}>
      <View style={styles.split}>
        <Text accessibilityRole="header" style={[styles.heading, local.title]}>Mouse</Text>
        {(status || !token) && (
          <Text accessibilityLiveRegion="polite" numberOfLines={2}
            style={[status ? styles.error : styles.caption, local.status]}>
            {status || 'Connecting to desktop…'}
          </Text>
        )}
      </View>
      <View style={local.controls}>
        <View accessible accessibilityRole="button" accessibilityLabel="Touchpad"
          accessibilityHint="Drag to move. Tap to click, tap the lower-right corner to right-click, or drag with two fingers to scroll."
          accessibilityState={{ disabled: !token }}
          accessibilityActions={[{ name: 'activate' }, { name: 'rightClick', label: 'Right click' }]}
          onAccessibilityAction={({ nativeEvent: { actionName } }) =>
            click(actionName === 'rightClick' ? 'right' : 'left')}
          onStartShouldSetResponder={() => Boolean(token) && canUpdate()}
          onResponderGrant={beginTouch}
          onResponderStart={({ nativeEvent: { touches } }) => {
            const current = gesture.current;
            if (current && touches.length >= 2) current.maxFingers = 2;
          }}
          onResponderMove={moveTouch}
          onResponderRelease={() => endTouch(false)}
          onResponderTerminate={() => endTouch(true)}
          style={[local.pad, { width: padWidth, height: padHeight,
            backgroundColor: colors.panelRaised, borderColor: colors.signal },
            !token && local.disabled]}>
          <PixelGrid id="mouse-dots" color={colors.muted} spacing={16} radius={1.2}
            style={[local.dots, touching && local.touching]} />
          <View pointerEvents="none" importantForAccessibility="no-hide-descendants"
            style={[local.clickArea, { borderColor: colors.line }]}>
            <View style={[local.clickDivider, { backgroundColor: colors.line }]} />
          </View>
        </View>
      </View>
    </View>
  );
});

const local = StyleSheet.create({
  frame: { maxWidth: 920, gap: 8, paddingTop: 12, paddingBottom: 60 },
  title: { fontSize: 32, lineHeight: 36 },
  status: { flex: 1, fontSize: 13, textAlign: 'right' },
  controls: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  pad: { borderRadius: 18, borderWidth: 2, overflow: 'hidden' },
  dots: { ...StyleSheet.absoluteFill, opacity: 0.2 },
  touching: { opacity: 0.34 },
  disabled: { opacity: 0.45 },
  clickArea: { position: 'absolute', top: `${clickAreaTop * 100}%`, bottom: 0, left: 0, right: 0,
    borderTopWidth: StyleSheet.hairlineWidth, alignItems: 'center' },
  clickDivider: { width: StyleSheet.hairlineWidth, flex: 1 },
});
