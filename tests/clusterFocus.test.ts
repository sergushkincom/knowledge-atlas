import { describe, expect, it } from 'vitest';
import {
  clusterAtPoint,
  clusterCountCopy,
  clusterDimTopic,
  clusterFramePadding,
  createAlphaEase,
  easeAlpha,
  FOCUS_DURATION_MS,
  FOCUS_ZOOM_MAX,
  FOCUS_ZOOM_MIN,
  frameCluster,
  focusMoveDuration,
  lockedHullLayers,
  lockedLinkFactor,
  lockedNodeAlpha,
  membraneAtPoint,
  memberOfCluster,
  OUTLINE_HUB_ALPHA,
  OUTLINE_NOTE_ALPHA,
  OUTLINE_RIM_ALPHA,
  pointHitsNode,
  pointerCluster,
  CLUSTER_DIM_ALPHA,
  CLUSTER_LINK_DIM_ALPHA,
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

describe('focusMoveDuration', () => {
  it('eases, and jumps when motion is reduced', () => {
    expect(focusMoveDuration(false)).toBe(FOCUS_DURATION_MS);
    expect(focusMoveDuration(true)).toBe(0);
  });
});

describe('clusterFramePadding', () => {
  it('uses a wider margin on a desktop canvas and a tighter one on a phone', () => {
    expect(clusterFramePadding(1440, 800)).toBe(96);
    expect(clusterFramePadding(390, 700)).toBe(44);
    expect(clusterFramePadding(200, 100)).toBe(20);
    expect(clusterFramePadding(0, 10)).toBe(36);
    expect(clusterFramePadding(10, 0)).toBe(36);
  });
});

describe('frameCluster', () => {
  it('returns null when there is nothing to frame or the viewport is tiny', () => {
    expect(frameCluster([], { width: 800, height: 600 })).toBeNull();
    expect(frameCluster([[Number.NaN, 0], [1, Number.POSITIVE_INFINITY]], { width: 800, height: 600 })).toBeNull();
    expect(frameCluster([[0, 0], [10, 10]], { width: 20, height: 600 })).toBeNull();
    expect(frameCluster([[0, 0]], { width: 800, height: 10 })).toBeNull();
  });

  it('centers the membrane and leaves slack for the rim', () => {
    const frame = frameCluster(
      [
        [0, 0],
        [100, 0],
      ],
      { width: 800, height: 600 },
      40,
    );
    expect(frame).not.toBeNull();
    if (!frame) {
      return;
    }
    expect(frame.x).toBeCloseTo(50, 6);
    expect(frame.y).toBeCloseTo(0, 6);
    expect(frame.scale).toBeCloseTo(Math.min(720 / 152, 520 / 52), 6);
    expect(frame.scale).toBeGreaterThan(1);
  });

  it('clamps the scale to the graph zoom limits', () => {
    const close = frameCluster([[0, 0]], { width: 2000, height: 2000 }, 0);
    expect(close?.scale).toBe(FOCUS_ZOOM_MAX);
    const wide = frameCluster(
      [
        [0, 0],
        [10_000, 0],
      ],
      { width: 200, height: 200 },
      0,
    );
    expect(wide?.scale).toBe(FOCUS_ZOOM_MIN);
  });

  it('shrinks padding that would eat the viewport', () => {
    const frame = frameCluster([[0, 0], [40, 40]], { width: 80, height: 80 }, 500);
    expect(frame).not.toBeNull();
    expect(frame?.scale).toBeGreaterThan(0);
    expect(frame?.scale).toBeLessThanOrEqual(FOCUS_ZOOM_MAX);
  });

  it('ignores a bad vertex and still frames the rest', () => {
    const frame = frameCluster(
      [
        [10, 10],
        [Number.NaN, 4],
        [30, 20],
      ],
      { width: 400, height: 400 },
      20,
    );
    expect(frame?.x).toBeCloseTo(20, 6);
    expect(frame?.y).toBeCloseTo(15, 6);
  });
});

describe('lockedNodeAlpha', () => {
  const note = { id: 'note', kind: 'note' as const, topicId: 'open' };
  const outsider = { id: 'other', kind: 'note' as const, topicId: 'shut' };
  const hub = { id: 'shut', kind: 'topic' as const };

  it('leaves the fade alone when no cluster is open', () => {
    expect(lockedNodeAlpha(note, null, true, false)).toBeNull();
  });

  it('keeps the open cluster readable and turns the rest into outlines', () => {
    expect(lockedNodeAlpha(note, 'open', true, false)).toBe(1);
    expect(lockedNodeAlpha(note, 'open', false, true)).toBe(CLUSTER_DIM_ALPHA);
    expect(lockedNodeAlpha(outsider, 'open', true, false)).toBe(OUTLINE_NOTE_ALPHA);
    expect(lockedNodeAlpha(hub, 'open', true, false)).toBe(OUTLINE_HUB_ALPHA);
  });

  it('keeps a search hit outside the open cluster', () => {
    expect(lockedNodeAlpha(outsider, 'open', true, true)).toBe(1);
    expect(lockedNodeAlpha(hub, 'open', true, true)).toBe(1);
    expect(lockedNodeAlpha(outsider, 'open', false, true)).toBe(OUTLINE_NOTE_ALPHA);
  });
});

describe('lockedLinkFactor', () => {
  const inside = { id: 'a', kind: 'note' as const, topicId: 'open' };
  const outside = { id: 'b', kind: 'note' as const, topicId: 'shut' };

  it('is null when no cluster is open', () => {
    expect(lockedLinkFactor(null, inside, inside, true, true, false)).toBeNull();
  });

  it('keeps links inside the open cluster and drops the rest', () => {
    expect(lockedLinkFactor('open', inside, inside, true, true, false)).toBe(1);
    expect(lockedLinkFactor('open', inside, inside, true, true, true)).toBe(1);
    expect(lockedLinkFactor('open', inside, inside, false, true, true)).toBe(CLUSTER_LINK_DIM_ALPHA);
    expect(lockedLinkFactor('open', inside, outside, true, true, false)).toBe(0);
    expect(lockedLinkFactor('open', undefined, outside, true, true, false)).toBe(0);
  });

  it('keeps a link when both ends match an active search', () => {
    expect(lockedLinkFactor('open', outside, outside, true, true, true)).toBe(1);
    expect(lockedLinkFactor('open', outside, outside, true, false, true)).toBe(0);
  });
});

describe('lockedHullLayers', () => {
  it('is null when no cluster is open', () => {
    expect(lockedHullLayers(null, 'open', false)).toBeNull();
  });

  it('keeps the open bubble and draws the others as rims', () => {
    expect(lockedHullLayers('open', 'open', true)).toEqual({ fill: 1, rim: 0 });
    expect(lockedHullLayers('open', 'shut', false)).toEqual({ fill: 0, rim: OUTLINE_RIM_ALPHA });
    expect(lockedHullLayers('open', 'shut', true)).toEqual({ fill: 0, rim: 1 });
  });
});

describe('pointHitsNode', () => {
  const nodes = [
    { x: 0, y: 0, radius: 4 },
    { x: 80, y: 0, radius: 28 },
    { radius: 10 },
  ];

  it('uses the desktop grab radius and ignores a node with no position', () => {
    expect(pointHitsNode(0, 10, nodes, 1, false)).toBe(false);
    expect(pointHitsNode(0, 7, nodes, 1, false)).toBe(true);
    expect(pointHitsNode(80, 20, nodes, 1, false)).toBe(true);
    expect(pointHitsNode(80, 40, nodes, 1, false)).toBe(false);
    expect(pointHitsNode(Number.NaN, 0, nodes, 1, false)).toBe(false);
  });

  it('widens the grab on a phone and floors a broken zoom', () => {
    expect(pointHitsNode(0, 20, nodes, 1, true)).toBe(true);
    expect(pointHitsNode(0, 30, nodes, 1, true)).toBe(false);
    expect(pointHitsNode(0, 7, nodes, Number.NaN, false)).toBe(true);
    expect(pointHitsNode(0, 7, nodes, 0, false)).toBe(true);
  });
});

describe('membraneAtPoint', () => {
  const hulls = new Map<string, Point[]>([['near', square(0, 0, 80)]]);
  const hubs = [{ id: 'near', x: 40, y: 40 }];
  const nodes = [{ x: 40, y: 40, radius: 18 }];

  it('returns the membrane and refuses a point on a node', () => {
    expect(membraneAtPoint(10, 12, hulls, hubs, nodes, 1, false)).toBe('near');
    expect(membraneAtPoint(40, 40, hulls, hubs, nodes, 1, false)).toBeNull();
    expect(membraneAtPoint(200, 200, hulls, hubs, nodes, 1, false)).toBeNull();
  });
});
