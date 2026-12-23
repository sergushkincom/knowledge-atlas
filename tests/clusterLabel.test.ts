import { describe, expect, it } from 'vitest';
import { fitClusters, LABEL_HEIGHT, labelAnchor, overlayInsets } from '@/lib/graph/clusterLabel';
import type { Point } from '@/lib/graph/hulls';

const square = (x: number, y: number, half = 40): Point[] => [
  [x - half, y - half],
  [x + half, y - half],
  [x + half, y + half],
  [x - half, y + half],
];
const limits = { min: 0.25, max: 1.25 };

describe('labelAnchor', () => {
  it('sits on the lower rim, under the middle, at the outline', () => {
    const anchor = labelAnchor(square(10, 20));
    expect(anchor).toEqual({ x: 10, y: 60 });
  });

  it('follows a slanted rim instead of floating at the lowest corner', () => {
    const anchor = labelAnchor([
      [0, 0],
      [90, 0],
      [0, 90],
    ]);
    expect(anchor?.x).toBe(30);
    expect(anchor?.y).toBeCloseTo(60);
  });

  it('has no place without an outline', () => {
    expect(labelAnchor([])).toBeNull();
  });
});

describe('fitClusters', () => {
  const items = [
    { hull: square(-300, -300), labelWidth: 60 },
    { hull: square(320, 280), labelWidth: 130 },
  ];

  for (const [name, viewport, compact] of [
    ['phone', { width: 390, height: 640 }, true],
    ['tablet', { width: 768, height: 860 }, true],
    ['desktop', { width: 1440, height: 780 }, false],
  ] as const) {
    it(`keeps membranes and name tags clear of the panels on a ${name}`, () => {
      const insets = overlayInsets(viewport.width, compact);
      const frame = fitClusters(items, viewport, insets, limits);
      expect(frame).not.toBeNull();
      if (!frame) {
        return;
      }
      const toX = (x: number) => (x - frame.x) * frame.scale + viewport.width / 2;
      const toY = (y: number) => (y - frame.y) * frame.scale + viewport.height / 2;
      for (const { hull, labelWidth } of items) {
        const anchor = labelAnchor(hull)!;
        const xs = [...hull.map((point) => toX(point[0])), toX(anchor.x) - labelWidth / 2, toX(anchor.x) + labelWidth / 2];
        const ys = [...hull.map((point) => toY(point[1])), toY(anchor.y) + LABEL_HEIGHT];
        expect(Math.min(...xs)).toBeGreaterThanOrEqual(insets.left - 0.5);
        expect(Math.max(...xs)).toBeLessThanOrEqual(viewport.width - insets.right + 0.5);
        expect(Math.min(...ys)).toBeGreaterThanOrEqual(insets.top - 0.5);
        expect(Math.max(...ys)).toBeLessThanOrEqual(viewport.height - insets.bottom + 0.5);
      }
    });
  }

  it('does not zoom past the limit for one small cluster', () => {
    const frame = fitClusters([items[0]], { width: 1440, height: 780 }, overlayInsets(1440, false), limits);
    expect(frame?.scale).toBe(limits.max);
  });

  it('gives up without clusters or without room', () => {
    expect(fitClusters([], { width: 390, height: 640 }, overlayInsets(390, true), limits)).toBeNull();
    expect(fitClusters(items, { width: 20, height: 20 }, overlayInsets(20, true), limits)).toBeNull();
  });
});
