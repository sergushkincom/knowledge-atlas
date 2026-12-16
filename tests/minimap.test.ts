import { describe, expect, it } from 'vitest';
import type { Point } from '@/lib/graph/hulls';
import {
  centerAfterDrag,
  clusterOnMinimap,
  expandRect,
  minimapGesture,
  MINIMAP_DRAG_SLOP,
  pointInRect,
  projectWorld,
  snapBounds,
  toGraph,
  toMinimap,
  viewportRect,
  worldBounds,
  type MinimapProjection,
} from '@/lib/graph/minimap';

function square(x: number, y: number, size: number): Point[] {
  return [
    [x, y],
    [x + size, y],
    [x + size, y + size],
    [x, y + size],
  ];
}

describe('worldBounds', () => {
  it('pads the atlas and ignores points that are not numbers', () => {
    expect(worldBounds([])).toBeNull();
    expect(worldBounds([{ x: Number.NaN, y: 0 }])).toBeNull();
    const bounds = worldBounds([
      { x: 0, y: 0 },
      { x: 100, y: 40 },
      { x: Number.POSITIVE_INFINITY, y: 10 },
    ]);
    expect(bounds).toEqual({ minX: -56, minY: -56, maxX: 156, maxY: 96 });
  });

  it('gives a single point a span large enough to draw', () => {
    const bounds = worldBounds([{ x: 10, y: 10 }], 0);
    expect(bounds).not.toBeNull();
    expect((bounds?.maxX ?? 0) - (bounds?.minX ?? 0)).toBeGreaterThanOrEqual(80);
    expect((bounds?.maxY ?? 0) - (bounds?.minY ?? 0)).toBeGreaterThanOrEqual(80);
  });
});

describe('snapBounds', () => {
  it('keeps a small drift inside the same cell', () => {
    const first = snapBounds({ minX: -10, minY: 5, maxX: 90, maxY: 70 });
    const drifted = snapBounds({ minX: -8, minY: 7, maxX: 92, maxY: 71 });
    expect(drifted).toEqual(first);
    expect(snapBounds({ minX: 0, minY: 0, maxX: 10, maxY: 10 }, 0).minX).toBe(0);
  });
});

describe('projectWorld', () => {
  const bounds = { minX: 0, minY: 0, maxX: 200, maxY: 100 };

  it('fits the atlas inside the card and letterboxes the long side', () => {
    const projection = projectWorld(bounds, 100, 100, 10);
    expect(projection).not.toBeNull();
    if (!projection) {
      return;
    }
    const origin = toMinimap(0, 0, projection);
    const far = toMinimap(200, 100, projection);
    expect(origin).not.toBeNull();
    expect(far).not.toBeNull();
    expect(origin!.x).toBeGreaterThanOrEqual(10 - 0.01);
    expect(origin!.y).toBeGreaterThanOrEqual(10 - 0.01);
    expect(far!.x).toBeLessThanOrEqual(90 + 0.01);
    expect(far!.y).toBeLessThanOrEqual(90 + 0.01);
    expect(far!.x - origin!.x).toBeCloseTo((far!.y - origin!.y) * 2, 5);
  });

  it('refuses a card that is too small to draw', () => {
    expect(projectWorld(bounds, 8, 80)).toBeNull();
    expect(toMinimap(0, 0, { scale: 0, offsetX: 0, offsetY: 0, width: 10, height: 10 })).toBeNull();
    expect(toGraph(0, 0, { scale: 0, offsetX: 0, offsetY: 0, width: 10, height: 10 })).toBeNull();
  });

  it('round-trips a graph point through the card', () => {
    const projection = projectWorld(bounds, 180, 120, 8);
    expect(projection).not.toBeNull();
    if (!projection) {
      return;
    }
    const painted = toMinimap(40, 25, projection);
    expect(painted).not.toBeNull();
    expect(toGraph(painted!.x, painted!.y, projection)).toEqual({ x: 40, y: 25 });
    expect(toMinimap(Number.NaN, 0, projection)).toBeNull();
  });
});

describe('viewportRect', () => {
  const projection: MinimapProjection = {
    scale: 0.5,
    offsetX: 10,
    offsetY: 20,
    width: 200,
    height: 120,
  };

  it('shrinks when the camera zooms in', () => {
    const wide = viewportRect({ k: 1, x: 0, y: 0 }, { width: 200, height: 100 }, projection);
    const close = viewportRect({ k: 2, x: 0, y: 0 }, { width: 200, height: 100 }, projection);
    expect(wide).not.toBeNull();
    expect(close).not.toBeNull();
    expect(close!.width).toBeCloseTo(wide!.width / 2);
    expect(close!.height).toBeCloseTo(wide!.height / 2);
    expect(close!.x + close!.width / 2).toBeCloseTo(wide!.x + wide!.width / 2);
  });

  it('follows a pan by the same shift as the camera center', () => {
    const before = viewportRect({ k: 1, x: 0, y: 0 }, { width: 100, height: 80 }, projection);
    const after = viewportRect({ k: 1, x: 20, y: -10 }, { width: 100, height: 80 }, projection);
    expect(before && after).toBeTruthy();
    if (!before || !after) {
      return;
    }
    expect(after.x - before.x).toBeCloseTo(20 * projection.scale);
    expect(after.y - before.y).toBeCloseTo(-10 * projection.scale);
  });

  it('ignores a camera that is not ready', () => {
    const viewport = { width: 100, height: 80 };
    expect(viewportRect({ k: 0, x: 0, y: 0 }, viewport, projection)).toBeNull();
    expect(viewportRect({ k: 1, x: Number.NaN, y: 0 }, viewport, projection)).toBeNull();
    expect(viewportRect({ k: 1, x: 0, y: 0 }, { width: 0, height: 80 }, projection)).toBeNull();
  });
});

describe('expandRect and pointInRect', () => {
  it('grows a tiny frame from its center and leaves a large one', () => {
    expect(expandRect({ x: 10, y: 10, width: 4, height: 2 }, 12)).toEqual({
      x: 6,
      y: 5,
      width: 12,
      height: 12,
    });
    const large = { x: 1, y: 2, width: 40, height: 30 };
    expect(expandRect(large, 8)).toEqual(large);
    expect(expandRect(large, Number.NaN)).toEqual(large);
  });

  it('counts the edges as inside', () => {
    const rect = { x: 5, y: 5, width: 10, height: 10 };
    expect(pointInRect(5, 5, rect)).toBe(true);
    expect(pointInRect(15, 15, rect)).toBe(true);
    expect(pointInRect(15.1, 10, rect)).toBe(false);
    expect(pointInRect(Number.NaN, 10, rect)).toBe(false);
  });
});

describe('centerAfterDrag', () => {
  const projection: MinimapProjection = {
    scale: 0.5,
    offsetX: 0,
    offsetY: 0,
    width: 100,
    height: 80,
  };

  it('moves the camera by the pointer travel in graph space', () => {
    expect(centerAfterDrag({ x: 10, y: 4 }, { x: 20, y: 20 }, { x: 30, y: 16 }, projection)).toEqual({
      x: 30,
      y: -4,
    });
    expect(centerAfterDrag({ x: Number.NaN, y: 0 }, { x: 0, y: 0 }, { x: 1, y: 1 }, projection)).toBeNull();
    expect(
      centerAfterDrag({ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 1, y: 1 }, { ...projection, scale: 0 }),
    ).toBeNull();
  });
});

describe('minimapGesture', () => {
  it('pans only when the press started on the frame and then moved', () => {
    expect(minimapGesture(MINIMAP_DRAG_SLOP, true)).toBe('pan');
    expect(minimapGesture(MINIMAP_DRAG_SLOP - 0.1, true)).toBe('focus');
    expect(minimapGesture(0, false)).toBe('focus');
    expect(minimapGesture(12, false)).toBe('none');
    expect(minimapGesture(Number.NaN, true)).toBe('none');
    expect(minimapGesture(-1, true)).toBe('none');
  });
});

describe('clusterOnMinimap', () => {
  it('names the cluster under the pointer', () => {
    const projection = projectWorld({ minX: 0, minY: 0, maxX: 200, maxY: 200 }, 100, 100, 0);
    expect(projection).not.toBeNull();
    if (!projection) {
      return;
    }
    const hulls = new Map<string, Point[]>([
      ['topic-meetings', square(10, 10, 40)],
      ['topic-design', square(120, 120, 40)],
    ]);
    const hubs = [
      { id: 'topic-meetings', x: 30, y: 30 },
      { id: 'topic-design', x: 140, y: 140 },
    ];
    const meetings = toMinimap(30, 30, projection);
    const empty = toMinimap(80, 80, projection);
    expect(meetings && clusterOnMinimap(meetings.x, meetings.y, projection, hulls, hubs)).toBe('topic-meetings');
    expect(empty && clusterOnMinimap(empty.x, empty.y, projection, hulls, hubs)).toBeNull();
    expect(clusterOnMinimap(0, 0, { ...projection, scale: 0 }, hulls, hubs)).toBeNull();
  });
});
