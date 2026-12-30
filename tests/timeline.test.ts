import { describe, expect, it } from 'vitest';
import {
  advancePlay,
  appearAmount,
  buildTimeline,
  clampProgress,
  formatTimelineDate,
  orderNotesByCreated,
  progressForCount,
  snapshotAt,
  TIMELINE_PLAY_MS,
  topicBirths,
  visibleCountAt,
} from '@/lib/timeline';

const notes = [
  { id: 'c', createdAt: '2026-03-12T12:00:00.000Z' },
  { id: 'a', createdAt: '2026-01-10T12:00:00.000Z' },
  { id: 'b', createdAt: '2026-01-10T12:00:00.000Z' },
  { id: 'd', createdAt: '2026-06-01T12:00:00.000Z' },
];

const assignments = [
  { noteId: 'a', topicId: 'topic-meetings' },
  { noteId: 'b', topicId: 'topic-meetings' },
  { noteId: 'c', topicId: 'topic-design' },
  { noteId: 'd', topicId: 'topic-design' },
];

describe('orderNotesByCreated', () => {
  it('sorts by creation date, then id, so a shared day still has an order', () => {
    expect(orderNotesByCreated(notes).map((note) => note.id)).toEqual(['a', 'b', 'c', 'd']);
  });
});

describe('visibleCountAt', () => {
  it('starts empty, ends full, and never skips the last step', () => {
    expect(visibleCountAt(0, 4)).toBe(0);
    expect(visibleCountAt(1, 4)).toBe(4);
    expect(visibleCountAt(0.01, 4)).toBe(1);
    expect(visibleCountAt(0.5, 4)).toBe(2);
    expect(visibleCountAt(2, 4)).toBe(4);
    expect(visibleCountAt(-1, 4)).toBe(0);
    expect(visibleCountAt(0.4, 0)).toBe(0);
  });
});

describe('snapshotAt', () => {
  const model = buildTimeline(notes, assignments);

  it('reveals notes one by one and grows each topic count', () => {
    expect(snapshotAt(model, 0).visibleCount).toBe(0);
    const first = snapshotAt(model, 0.25);
    expect([...first.visibleIds]).toEqual(['a']);
    expect(first.countsByTopic.get('topic-meetings')).toBe(1);
    expect(first.countsByTopic.get('topic-design')).toBeUndefined();
    const later = snapshotAt(model, 0.75);
    expect(later.visibleCount).toBe(3);
    expect(later.countsByTopic.get('topic-design')).toBe(1);
    const all = snapshotAt(model, 1);
    expect(all.visibleCount).toBe(4);
    expect(all.currentAt).toBe('2026-06-01T12:00:00.000Z');
  });

  it('records when each topic first appears', () => {
    expect(topicBirths(model)).toEqual([
      { topicId: 'topic-meetings', at: 0 },
      { topicId: 'topic-design', at: 2 / 3 },
    ]);
  });
});

describe('play and appear', () => {
  it('advances across the play window and stops at the end', () => {
    expect(advancePlay(0, TIMELINE_PLAY_MS / 2)).toBeCloseTo(0.5);
    expect(advancePlay(0.9, TIMELINE_PLAY_MS)).toBe(1);
    expect(advancePlay(0.2, -10)).toBe(0.2);
  });

  it('snaps appear under reduced motion and eases otherwise', () => {
    expect(appearAmount(0, true)).toBe(1);
    expect(appearAmount(0, false)).toBe(0);
    expect(appearAmount(10_000, false)).toBe(1);
    const mid = appearAmount(210, false);
    expect(mid).toBeGreaterThan(0.5);
    expect(mid).toBeLessThan(1);
  });
});

describe('helpers', () => {
  it('clamps progress and formats a UTC date', () => {
    expect(clampProgress(Number.NaN)).toBe(1);
    expect(progressForCount(0, 4)).toBe(0);
    expect(progressForCount(4, 4)).toBe(1);
    expect(progressForCount(2, 4)).toBe(0.5);
    expect(formatTimelineDate('2026-03-12T12:00:00.000Z')).toBe('12 Mar 2026');
    expect(formatTimelineDate(null)).toBe('');
  });
});
