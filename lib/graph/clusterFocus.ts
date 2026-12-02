import { polygonContains } from 'd3-polygon';
import type { Point } from '@/lib/graph/hulls';
import type { HubPoint } from '@/lib/graph/hitTest';

/** Same dim as a hovered node's neighbors, so a focused cluster matches that fade. */
export const CLUSTER_DIM_ALPHA = 0.15;

/** Links outside the focus fade a little further than the nodes, as they already did. */
export const CLUSTER_LINK_DIM_ALPHA = 0.08;

/**
 * The drawn membrane breathes past the settled outline. Hit testing uses the
 * outline pushed out by about that breath, so the rim still counts as the cluster.
 */
export const HULL_HIT_PADDING = 18;

/** How quickly a fade catches its target. About a third of a second to settle. */
const ALPHA_EASE_RATE = 9;
const ALPHA_SETTLE = 0.004;

export interface ClusterNode {
  id: string;
  kind: 'note' | 'topic';
  topicId?: string;
}

export type PointerTarget =
  | { kind: 'note'; topicId: string | null }
  | { kind: 'topic'; topicId: string }
  | { kind: 'hull'; topicId: string }
  | { kind: 'empty' };

export interface PointerCluster {
  /** Cluster dim on the canvas. A note keeps the existing neighbor highlight instead. */
  mode: 'cluster' | 'note' | null;
  /** Topic to light in the legend. Null when the pointer is over empty map. */
  topicId: string | null;
}

export function clusterCountCopy(
  count: number,
  topicName: string | null,
): { full: string; rest: string } {
  const word = count === 1 ? 'note' : 'notes';
  const rest = topicName ? `${word} in ${topicName}` : word;
  return { full: `${count} ${rest}`, rest };
}

export function memberOfCluster(node: ClusterNode | undefined, topicId: string): boolean {
  if (!node) {
    return false;
  }
  if (node.kind === 'topic') {
    return node.id === topicId;
  }
  return node.topicId === topicId;
}

/**
 * What the pointer is over, as the legend and the canvas should treat it.
 * A note still belongs to its cluster for the legend. The canvas keeps the
 * neighbor highlight for that note. The hub and the membrane are the cluster.
 */
export function pointerCluster(target: PointerTarget): PointerCluster {
  if (target.kind === 'note') {
    return { mode: 'note', topicId: target.topicId };
  }
  if (target.kind === 'topic' || target.kind === 'hull') {
    return { mode: 'cluster', topicId: target.topicId };
  }
  return { mode: null, topicId: null };
}

/**
 * Topic whose hull should dim the others. A cluster under the pointer wins.
 * A note under the pointer keeps the neighbor highlight instead. An empty
 * spot on the graph falls through to the legend, so keyboard focus stays
 * visible if the pointer is just resting on the map.
 */
export function clusterDimTopic(
  pointerInside: boolean,
  pointer: PointerCluster,
  legendTopicId: string | null,
  dragging: boolean,
): string | null {
  if (dragging) {
    return null;
  }
  if (pointerInside && pointer.mode === 'cluster') {
    return pointer.topicId;
  }
  if (pointerInside && pointer.mode === 'note') {
    return null;
  }
  return legendTopicId;
}

export function easeAlpha(current: number, target: number, dt: number, reduced: boolean): number {
  if (!Number.isFinite(target)) {
    return 1;
  }
  if (!Number.isFinite(current) || reduced || !(dt > 0)) {
    return target;
  }
  const next = current + (target - current) * (1 - Math.exp(-ALPHA_EASE_RATE * dt));
  if (Math.abs(target - next) <= ALPHA_SETTLE) {
    return target;
  }
  return next;
}

export interface AlphaEase {
  step(id: string, target: number, dt: number, reduced: boolean): number;
  get(id: string): number | undefined;
}

export function createAlphaEase(): AlphaEase {
  const values = new Map<string, number>();
  return {
    step(id, target, dt, reduced) {
      const next = easeAlpha(values.get(id) ?? target, target, dt, reduced);
      values.set(id, next);
      return next;
    },
    get(id) {
      return values.get(id);
    },
  };
}

function inflate(points: readonly Point[], padding: number): Point[] {
  let sx = 0;
  let sy = 0;
  for (const point of points) {
    sx += point[0];
    sy += point[1];
  }
  const cx = sx / points.length;
  const cy = sy / points.length;
  return points.map((point) => {
    const dx = point[0] - cx;
    const dy = point[1] - cy;
    const length = Math.hypot(dx, dy) || 1;
    return [point[0] + (dx / length) * padding, point[1] + (dy / length) * padding];
  });
}

/**
 * Cluster under a point. Overlapping membranes resolve to the nearest hub,
 * matching `findNoteDropTarget` in this repo (`lib/graph/hitTest.ts`).
 */
export function clusterAtPoint(
  x: number,
  y: number,
  hulls: ReadonlyMap<string, Point[]>,
  hubs: readonly HubPoint[],
  padding = HULL_HIT_PADDING,
): string | null {
  if (!Number.isFinite(x) || !Number.isFinite(y)) {
    return null;
  }
  let closest: { id: string; distance: number } | null = null;
  for (const [topicId, polygon] of hulls) {
    if (polygon.length < 3) {
      continue;
    }
    const hit = padding > 0 ? inflate(polygon, padding) : polygon;
    if (!polygonContains(hit, [x, y])) {
      continue;
    }
    const hub = hubs.find((item) => item.id === topicId);
    const distance = hub ? Math.hypot(hub.x - x, hub.y - y) : 0;
    if (!closest || distance < closest.distance) {
      closest = { id: topicId, distance };
    }
  }
  return closest?.id ?? null;
}
