'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import { prefersReducedMotion } from '@/lib/graph/motion';

/**
 * One digit column. The new digit rolls in from above when the count grows
 * and from below when it shrinks. prefers-reduced-motion shows the digit
 * with no travel.
 */
function RollingDigit({ value, direction }: { value: number; direction: -1 | 0 | 1 }) {
  const shown = useRef(value);
  const [reel, setReel] = useState<{
    from: number;
    to: number;
    phase: 'idle' | 'start' | 'run';
    direction: -1 | 1;
  }>({ from: value, to: value, phase: 'idle', direction: 1 });

  useLayoutEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const snap = () => {
      if (!media.matches) {
        return;
      }
      shown.current = value;
      setReel({ from: value, to: value, phase: 'idle', direction: 1 });
    };
    media.addEventListener('change', snap);
    return () => media.removeEventListener('change', snap);
  }, [value]);

  useLayoutEffect(() => {
    if (value === shown.current) {
      return;
    }
    const from = shown.current;
    shown.current = value;
    const roll: -1 | 1 = direction === 0 ? (value > from ? 1 : -1) : direction;
    if (prefersReducedMotion()) {
      setReel({ from: value, to: value, phase: 'idle', direction: roll });
      return;
    }
    setReel({ from, to: value, phase: 'start', direction: roll });
    const frame = requestAnimationFrame(() => {
      setReel((current) =>
        current.phase === 'start' && current.to === value
          ? { from, to: value, phase: 'run', direction: roll }
          : current,
      );
    });
    return () => cancelAnimationFrame(frame);
  }, [value, direction]);

  const rolling = reel.phase !== 'idle';
  const upward = reel.direction >= 0;
  const top = !rolling ? value : upward ? reel.from : reel.to;
  const bottom = !rolling ? null : upward ? reel.to : reel.from;
  const shift = !rolling
    ? '0%'
    : upward
      ? reel.phase === 'run'
        ? '-50%'
        : '0%'
      : reel.phase === 'run'
        ? '0%'
        : '-50%';

  return (
    <span className="relative inline-block h-[1em] w-[1ch] overflow-hidden leading-none">
      <span
        className={reel.phase === 'run' ? 'digit-reel block' : 'block'}
        style={{ transform: `translateY(${shift})` }}
        onTransitionEnd={(event) => {
          if (event.propertyName !== 'transform' || event.target !== event.currentTarget) {
            return;
          }
          setReel({ from: value, to: value, phase: 'idle', direction: 1 });
        }}
      >
        <span className="block h-[1em] text-center leading-none">{top}</span>
        {bottom === null ? null : <span className="block h-[1em] text-center leading-none">{bottom}</span>}
      </span>
    </span>
  );
}

export function RollingCount({ value }: { value: number }) {
  const safe = Math.max(0, Math.trunc(value));
  const [track, setTrack] = useState({ value: safe, direction: 0 as -1 | 0 | 1 });
  if (track.value !== safe) {
    setTrack({ value: safe, direction: safe > track.value ? 1 : -1 });
  }
  const direction: -1 | 0 | 1 =
    track.value === safe ? track.direction : safe > track.value ? 1 : -1;

  const digits = String(safe).split('');

  return (
    <span className="inline-flex h-[1em] items-center tabular-nums" aria-hidden>
      {digits.map((digit, index) => (
        <RollingDigit
          key={digits.length - 1 - index}
          value={Number(digit)}
          direction={direction}
        />
      ))}
    </span>
  );
}
