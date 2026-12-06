import { useEffect, useRef, useState } from 'react';

type Anchor = { position: number; at: number; speed: number; length: number; event?: string };
type Sample = {
  status?: string; rate?: number; length?: number; position?: number;
  receivedAt?: number; event?: string;
};

export function positionAt(anchor: Anchor, now: number) {
  'worklet';
  return Math.min(anchor.length, Math.max(0, anchor.position + (now - anchor.at) * anchor.speed));
}

export function useLyricClock(sample: Sample, enabled: boolean, preview: number | null) {
  const saved = useRef<Anchor | null>(null);
  const [anchor, setAnchor] = useState<Anchor | null>(null);

  useEffect(() => {
    if (!enabled || !sample.length) {
      saved.current = null;
      return;
    }
    const now = performance.now();
    const length = sample.length / 1000;
    const speed = preview == null && sample.status === 'Playing' ? sample.rate || 1 : 0;
    const reported = preview == null ?
      Math.min(length, (sample.position || 0) / 1000 + (now - (sample.receivedAt ?? now)) * speed) :
      Math.min(length, preview * 1000);
    const previous = saved.current;
    const predicted = previous ? positionAt(previous, now) : reported;
    const difference = reported - predicted;
    const position = speed && previous?.speed === speed && previous.event === sample.event && Math.abs(difference) < 100 ?
      predicted + difference * 0.25 : reported;
    const reading = { position, at: now, speed, length, event: sample.event };
    saved.current = reading;
    setAnchor(reading);
  }, [enabled, preview, sample]);

  return anchor;
}
