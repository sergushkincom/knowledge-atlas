'use client';

import { Pause, Play } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { prefersReducedMotion } from '@/lib/graph/motion';
import { topicSwatch } from '@/lib/theme/palette';
import {
  advancePlay,
  buildTimeline,
  clampProgress,
  formatTimelineDate,
  snapshotAt,
  topicBirths,
} from '@/lib/timeline';
import type { Assignment, Note, ThemeName, Topic } from '@/lib/types';

export function TimelineScrubber({
  notes,
  assignments,
  topics,
  theme,
  progress,
  playing,
  onProgress,
  onPlaying,
}: {
  notes: Note[];
  assignments: Assignment[];
  topics: Topic[];
  theme: ThemeName;
  progress: number;
  playing: boolean;
  onProgress: (value: number) => void;
  onPlaying: (value: boolean) => void;
}) {
  const model = useMemo(() => buildTimeline(notes, assignments), [notes, assignments]);
  const snap = snapshotAt(model, progress);
  const births = useMemo(() => topicBirths(model), [model]);
  const topicsById = useMemo(() => new Map(topics.map((topic) => [topic.id, topic])), [topics]);
  const trackRef = useRef<HTMLDivElement>(null);
  const playRef = useRef({ progress, onProgress, onPlaying });
  const [hoverAt, setHoverAt] = useState<number | null>(null);
  const reduced = typeof window !== 'undefined' ? prefersReducedMotion() : false;

  useEffect(() => {
    playRef.current = { progress, onProgress, onPlaying };
  }, [progress, onProgress, onPlaying]);

  useEffect(() => {
    if (!playing) {
      return;
    }
    let frame = 0;
    let last = performance.now();
    let current = playRef.current.progress;
    const tick = (now: number) => {
      const next = advancePlay(current, now - last);
      last = now;
      current = next;
      playRef.current.onProgress(next);
      if (next >= 1) {
        playRef.current.onPlaying(false);
        return;
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing]);

  function progressFromClientX(clientX: number): number {
    const track = trackRef.current;
    if (!track) {
      return progress;
    }
    const box = track.getBoundingClientRect();
    if (box.width <= 0) {
      return progress;
    }
    return clampProgress((clientX - box.left) / box.width);
  }

  function seek(clientX: number) {
    onPlaying(false);
    onProgress(progressFromClientX(clientX));
  }

  function onTrackPointerDown(event: PointerEvent<HTMLDivElement>) {
    event.currentTarget.setPointerCapture(event.pointerId);
    seek(event.clientX);
  }

  function onTrackPointerMove(event: PointerEvent<HTMLDivElement>) {
    setHoverAt(progressFromClientX(event.clientX));
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      seek(event.clientX);
    }
  }

  function togglePlay() {
    if (playing) {
      onPlaying(false);
      return;
    }
    if (progress >= 1) {
      onProgress(0);
    }
    onPlaying(true);
  }

  function onSliderKey(event: KeyboardEvent<HTMLDivElement>) {
    const total = Math.max(model.marks.length, 1);
    const step = 1 / total;
    if (event.key === 'ArrowRight' || event.key === 'ArrowUp') {
      event.preventDefault();
      onPlaying(false);
      onProgress(clampProgress(progress + step));
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') {
      event.preventDefault();
      onPlaying(false);
      onProgress(clampProgress(progress - step));
    } else if (event.key === 'Home') {
      event.preventDefault();
      onPlaying(false);
      onProgress(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      onPlaying(false);
      onProgress(1);
    } else if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      togglePlay();
    }
  }

  const dateLabel = formatTimelineDate(snap.currentAt) || formatTimelineDate(model.startAt);
  const startLabel = formatTimelineDate(model.startAt);
  const endLabel = formatTimelineDate(model.endAt);
  const hoverSnap = hoverAt === null ? null : snapshotAt(model, hoverAt);
  const fill = `${(snap.progress * 100).toFixed(3)}%`;

  return (
    <div
      className="atlas-timeline shrink-0 border-t border-border bg-surface px-2 py-1.5 lg:px-3 lg:py-2"
      data-testid="atlas-timeline"
      data-progress={snap.progress.toFixed(4)}
      data-visible-count={snap.visibleCount}
      data-playing={playing ? 'true' : 'false'}
    >
      <div className="flex items-center gap-2 lg:gap-3">
        <button
          type="button"
          aria-label={playing ? 'Pause timeline' : 'Play timeline'}
          aria-pressed={playing}
          onClick={togglePlay}
          className="grid size-11 shrink-0 place-items-center rounded-full border border-border bg-elevated text-foreground hover:bg-hover lg:size-8"
        >
          {playing ? <Pause size={14} fill="currentColor" /> : <Play size={14} fill="currentColor" className="ml-0.5" />}
        </button>
        <div className="min-w-0 flex-1">
          <div className="mb-1 flex items-baseline justify-between gap-2 text-[11px] text-muted lg:text-[12px]">
            <span className="truncate tabular-nums text-foreground">{dateLabel}</span>
            <span className="shrink-0 tabular-nums">
              {snap.visibleCount} of {model.marks.length}
            </span>
          </div>
          <div
            ref={trackRef}
            role="slider"
            tabIndex={0}
            aria-label="Knowledge base timeline"
            aria-valuemin={0}
            aria-valuemax={model.marks.length}
            aria-valuenow={snap.visibleCount}
            aria-valuetext={`${snap.visibleCount} notes, ${dateLabel}`}
            onKeyDown={onSliderKey}
            onPointerDown={onTrackPointerDown}
            onPointerMove={onTrackPointerMove}
            onPointerUp={(event) => {
              if (event.currentTarget.hasPointerCapture(event.pointerId)) {
                event.currentTarget.releasePointerCapture(event.pointerId);
              }
            }}
            onPointerLeave={() => setHoverAt(null)}
            className="relative h-11 cursor-pointer touch-none rounded-md lg:h-8"
          >
            <div className="absolute inset-x-0 top-1/2 h-[5px] -translate-y-1/2 rounded-full bg-border" />
            <div
              className="absolute top-1/2 left-0 h-[5px] -translate-y-1/2 rounded-full bg-accent"
              style={{ width: fill }}
            />
            {births.map((birth) => {
              const topic = topicsById.get(birth.topicId);
              if (!topic) {
                return null;
              }
              const swatch = topicSwatch(topic.color, theme);
              return (
                <span
                  key={birth.topicId}
                  aria-hidden
                  className="absolute top-1/2 size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full"
                  style={{ left: `${birth.at * 100}%`, background: swatch.node }}
                />
              );
            })}
            <span
              aria-hidden
              className={`absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-accent bg-elevated shadow-sm ${
                reduced ? '' : 'atlas-timeline-thumb'
              }`}
              style={{ left: fill }}
            />
            {hoverSnap && hoverAt !== null ? (
              <span
                className="pointer-events-none absolute -top-1 z-10 -translate-x-1/2 -translate-y-full rounded-md border border-border bg-elevated px-1.5 py-0.5 text-[11px] text-foreground shadow-sm"
                style={{ left: `${hoverAt * 100}%` }}
              >
                {formatTimelineDate(hoverSnap.currentAt)} · {hoverSnap.visibleCount}
              </span>
            ) : null}
          </div>
          <div className="mt-0.5 hidden justify-between text-[11px] text-muted sm:flex">
            <span>{startLabel}</span>
            <span>{endLabel}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
