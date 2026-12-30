import { describe, expect, it } from 'vitest';
import { mergeNeck } from '@/lib/graph/mergeBubble';

describe('mergeNeck', () => {
  it('builds a neck between two nearby circles', () => {
    const neck = mergeNeck({ x: 0, y: 0, r: 10 }, { x: 24, y: 0, r: 16 });
    expect(neck).not.toBeNull();
    expect(neck!.left.y).toBeGreaterThan(0);
    expect(neck!.right.y).toBeGreaterThan(0);
    expect(neck!.control.x).toBeGreaterThan(0);
    expect(neck!.control.x).toBeLessThan(24);
  });

  it('returns nothing when the circles are too far apart or empty', () => {
    expect(mergeNeck({ x: 0, y: 0, r: 8 }, { x: 200, y: 0, r: 8 })).toBeNull();
    expect(mergeNeck({ x: 0, y: 0, r: 0 }, { x: 10, y: 0, r: 8 })).toBeNull();
    expect(mergeNeck({ x: 4, y: 4, r: 8 }, { x: 4, y: 4, r: 8 })).toBeNull();
  });
});
