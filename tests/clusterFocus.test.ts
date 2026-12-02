import { describe, expect, it } from 'vitest';
import {
  clusterAtPoint,
  clusterCountCopy,
  clusterDimTopic,
  createAlphaEase,
  easeAlpha,
  memberOfCluster,
  pointerCluster,
  type PointerCluster,
} from '@/lib/graph/clusterFocus';
import type { Point } from '@/lib/graph/hulls';

function square(x: number, y: number, size: number): Point[] {
  return [
    [x, y],
    [x + size, y],
    [x + size, y + size],
    [x, y + size],
  ];
}

describe('clusterCountCopy', () => {
  it('names the whole map, and one note, and a topic', () => {
    expect(clusterCountCopy(120, null)).toEqual({ full: '120 notes', rest: 'notes' });
    expect(clusterCountCopy(1, null)).toEqual({ full: '1 note', rest: 'note' });
    expect(clusterCountCopy(24, 'Meetings')).toEqual({
      full: '24 notes in Meetings',
      rest: 'notes in Meetings',
    });
    expect(clusterCountCopy(1, 'Meetings')).toEqual({
      full: '1 note in Meetings',
      rest: 'note in Meetings',
    });
  });
});

describe('memberOfCluster', () => {
  it('matches the hub and the notes that belong to it', () => {
    expect(memberOfCluster({ id: 'topic-meetings', kind: 'topic' }, 'topic-meetings')).toBe(true);
    expect(memberOfCluster({ id: 'topic-design', kind: 'topic' }, 'topic-meetings')).toBe(false);
    expect(
      memberOfCluster({ id: 'note-sync', kind: 'note', topicId: 'topic-meetings' }, 'topic-meetings'),
    ).toBe(true);
    expect(
      memberOfCluster({ id: 'note-sync', kind: 'note', topicId: 'topic-design' }, 'topic-meetings'),
    ).toBe(false);
    expect(memberOfCluster(undefined, 'topic-meetings')).toBe(false);
  });
});

describe('pointerCluster', () => {
  it('keeps a note on neighbor highlight and still names its topic', () => {
    expect(pointerCluster({ kind: 'note', topicId: 'topic-meetings' })).toEqual({
      mode: 'note',
      topicId: 'topic-meetings',
    });
    expect(pointerCluster({ kind: 'note', topicId: null })).toEqual({ mode: 'note', topicId: null });
  });

  it('treats the hub and the membrane as the cluster', () => {
    expect(pointerCluster({ kind: 'topic', topicId: 'topic-design' })).toEqual({
      mode: 'cluster',
      topicId: 'topic-design',
    });
    expect(pointerCluster({ kind: 'hull', topicId: 'topic-design' })).toEqual({
      mode: 'cluster',
      topicId: 'topic-design',
    });
    expect(pointerCluster({ kind: 'empty' })).toEqual({ mode: null, topicId: null });
  });
});

describe('clusterDimTopic', () => {
  const cluster: PointerCluster = { mode: 'cluster', topicId: 'topic-design' };
  const note: PointerCluster = { mode: 'note', topicId: 'topic-meetings' };
  const away: PointerCluster = { mode: null, topicId: null };

  it('lets a cluster under the pointer win, and keeps legend focus on empty map', () => {
    expect(clusterDimTopic(true, cluster, 'topic-meetings', false)).toBe('topic-design');
    expect(clusterDimTopic(true, note, 'topic-meetings', false)).toBeNull();
    expect(clusterDimTopic(true, away, 'topic-meetings', false)).toBe('topic-meetings');
    expect(clusterDimTopic(false, away, 'topic-meetings', false)).toBe('topic-meetings');
    expect(clusterDimTopic(false, away, null, false)).toBeNull();
  });

  it('does not dim while a note is being dragged', () => {
    expect(clusterDimTopic(true, cluster, 'topic-meetings', true)).toBeNull();
    expect(clusterDimTopic(false, away, 'topic-meetings', true)).toBeNull();
  });
});

describe('easeAlpha', () => {
  it('snaps when motion is reduced, time is stopped, or the current value is unusable', () => {
    expect(easeAlpha(0.2, 1, 0.2, true)).toBe(1);
    expect(easeAlpha(0.2, 1, 0, false)).toBe(1);
    expect(easeAlpha(Number.NaN, 0.15, 0.2, false)).toBe(0.15);
    expect(easeAlpha(0.2, Number.NaN, 0.2, false)).toBe(1);
  });

  it('moves toward the target and then settles on it', () => {
    const step = easeAlpha(1, 0.15, 1 / 60, false);
    expect(step).toBeGreaterThan(0.15);
    expect(step).toBeLessThan(1);
    let value = 1;
    for (let frame = 0; frame < 90; frame += 1) {
      value = easeAlpha(value, 0.15, 1 / 60, false);
    }
    expect(value).toBe(0.15);
  });
});

describe('createAlphaEase', () => {
  it('starts at the target and then eases', () => {
    const ease = createAlphaEase();
    expect(ease.get('a')).toBeUndefined();
    expect(ease.step('a', 1, 1 / 60, false)).toBe(1);
    const next = ease.step('a', 0.15, 1 / 60, false);
    expect(next).toBeGreaterThan(0.15);
    expect(next).toBeLessThan(1);
    expect(ease.get('a')).toBe(next);
    expect(ease.step('a', 0.15, 1 / 60, true)).toBe(0.15);
  });
});

describe('clusterAtPoint', () => {
  const hulls = new Map<string, Point[]>([
    ['near', square(0, 0, 40)],
    ['far', square(200, 200, 40)],
  ]);
  const hubs = [
    { id: 'near', x: 20, y: 20 },
    { id: 'far', x: 220, y: 220 },
  ];

  it('returns the cluster whose membrane contains the point', () => {
    expect(clusterAtPoint(12, 30, hulls, hubs, 0)).toBe('near');
    expect(clusterAtPoint(500, 500, hulls, hubs, 0)).toBeNull();
    expect(clusterAtPoint(Number.NaN, 0, hulls, hubs, 0)).toBeNull();
  });

  it('includes the breathing rim just outside the settled outline', () => {
    expect(clusterAtPoint(20, -10, hulls, hubs, 0)).toBeNull();
    expect(clusterAtPoint(20, -10, hulls, hubs)).toBe('near');
    expect(clusterAtPoint(20, -40, hulls, hubs)).toBeNull();
  });

  it('picks the nearest hub when membranes overlap, and ignores a short ring', () => {
    const overlap = new Map<string, Point[]>([
      ['left', square(0, 0, 80)],
      ['right', square(0, 0, 80)],
      ['short', [[0, 0], [4, 0]]],
    ]);
    const overlapHubs = [
      { id: 'left', x: 10, y: 10 },
      { id: 'right', x: 70, y: 70 },
    ];
    expect(clusterAtPoint(20, 20, overlap, overlapHubs, 0)).toBe('left');
    expect(clusterAtPoint(60, 60, overlap, overlapHubs, 0)).toBe('right');
    expect(clusterAtPoint(2, 0, new Map([['short', [[0, 0], [4, 0]]]]), [], 0)).toBeNull();
  });

  it('still hits a membrane that has no hub', () => {
    expect(clusterAtPoint(10, 10, new Map([['solo', square(0, 0, 30)]]), [], 0)).toBe('solo');
  });
});
