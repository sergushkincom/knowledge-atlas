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

/** Camera ease into a cluster. Reduced motion jumps, so the duration is zero. */
export const FOCUS_DURATION_MS = 680;

/** Matches the graph's zoom limits, so a frame never asks for a scale the canvas will refuse. */
export const FOCUS_ZOOM_MIN = 0.25;
export const FOCUS_ZOOM_MAX = 6;

/**
 * Extra graph-space around the membrane. The drawn rim breathes, and the
 * topic label sits just outside the nodes.
 */
const FRAME_SLACK = 26;

/** Notes outside the open cluster disappear. The hub stays faint so the outline still has a name. */
export const OUTLINE_NOTE_ALPHA = 0;
export const OUTLINE_HUB_ALPHA = 0.4;

/** Resting rim of a cluster that is not the one you entered. A hovered rim goes to 1. */
export const OUTLINE_RIM_ALPHA = 0.72;

export interface GraphFrame {
  x: number;
  y: number;
  scale: number;
}

export interface RadiusPoint {
  x?: number;
  y?: number;
  radius: number;
}

export function focusMoveDuration(reduced: boolean): number {
  return reduced ? 0 : FOCUS_DURATION_MS;
}

/** Screen padding around a focused cluster. Narrow windows keep more of the map for the finger. */
export function clusterFramePadding(width: number, height: number): number {
  if (!(width > 0) || !(height > 0)) {
    return 36;
  }
  const desired = width < 1024 ? 44 : 96;
  return Math.max(20, Math.min(desired, Math.floor(Math.min(width, height) * 0.16)));
}

/**
 * Center and scale that fit a membrane in the viewport.
 * The scale stays inside the graph's zoom limits.
 */
export function frameCluster(
  points: readonly Point[],
  viewport: { width: number; height: number },
  padding = 88,
  limits: { min: number; max: number } = { min: FOCUS_ZOOM_MIN, max: FOCUS_ZOOM_MAX },
): GraphFrame | null {
  if (!(viewport.width >= 32) || !(viewport.height >= 32)) {
    return null;
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const point of points) {
    const x = point[0];
    const y = point[1];
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      continue;
    }
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  if (!Number.isFinite(minX) || !Number.isFinite(maxX)) {
    return null;
  }
  minX -= FRAME_SLACK;
  minY -= FRAME_SLACK;
  maxX += FRAME_SLACK;
  maxY += FRAME_SLACK;
  const spanX = Math.max(maxX - minX, 1);
  const spanY = Math.max(maxY - minY, 1);
  const pad = Math.max(0, Math.min(padding, viewport.width / 2 - 16, viewport.height / 2 - 16));
  const availW = Math.max(32, viewport.width - pad * 2);
  const availH = Math.max(32, viewport.height - pad * 2);
  const raw = Math.min(availW / spanX, availH / spanY);
  const scale = Math.min(limits.max, Math.max(limits.min, raw));
  return { x: (minX + maxX) / 2, y: (minY + maxY) / 2, scale };
}

/**
 * Node opacity while a cluster is open.
 * Null means nothing is open, so hover and search keep their own fade.
 * A search hit outside the open cluster stays lit, so a query is not swallowed.
 */
export function lockedNodeAlpha(
  node: ClusterNode,
  lockedTopicId: string | null,
  matches: boolean,
  filtering: boolean,
): number | null {
  if (!lockedTopicId) {
    return null;
  }
  if (memberOfCluster(node, lockedTopicId)) {
    return matches ? 1 : CLUSTER_DIM_ALPHA;
  }
  if (filtering && matches) {
    return 1;
  }
  return node.kind === 'topic' ? OUTLINE_HUB_ALPHA : OUTLINE_NOTE_ALPHA;
}

/** Link multiplier while a cluster is open. Null means the lock is off. */
export function lockedLinkFactor(
  lockedTopicId: string | null,
  source: ClusterNode | undefined,
  target: ClusterNode | undefined,
  sourceMatches: boolean,
  targetMatches: boolean,
  filtering: boolean,
): number | null {
  if (!lockedTopicId) {
    return null;
  }
  const sourceIn = memberOfCluster(source, lockedTopicId);
  const targetIn = memberOfCluster(target, lockedTopicId);
  if (sourceIn && targetIn) {
    return !filtering || (sourceMatches && targetMatches) ? 1 : CLUSTER_LINK_DIM_ALPHA;
  }
  if (filtering && sourceMatches && targetMatches) {
    return 1;
  }
  return 0;
}

/**
 * Fill and rim while a cluster is open.
 * The open cluster keeps its bubble. The others drop the fill and keep a rim.
 */
export function lockedHullLayers(
  lockedTopicId: string | null,
  topicId: string,
  rimHot: boolean,
): { fill: number; rim: number } | null {
  if (!lockedTopicId) {
    return null;
  }
  if (lockedTopicId === topicId) {
    return { fill: 1, rim: 0 };
  }
  return { fill: 0, rim: rimHot ? 1 : OUTLINE_RIM_ALPHA };
}

/** True when the point lands on a node the pointer can grab. */
export function pointHitsNode(
  x: number,
  y: number,
  nodes: readonly RadiusPoint[],
  zoom: number,
  compact: boolean,
): boolean {
  if (!Number.isFinite(x) || !Number.isFinite(y)) {
    return false;
  }
  const scale = Math.max(Number.isFinite(zoom) && zoom > 0 ? zoom : 1, 0.2);
  const minRadius = compact ? 26 / scale : 8;
  for (const node of nodes) {
    if (typeof node.x !== 'number' || typeof node.y !== 'number') {
      continue;
    }
    const reach = Math.max(node.radius, minRadius);
    if (Math.hypot(node.x - x, node.y - y) <= reach) {
      return true;
    }
  }
  return false;
}

/**
 * Membrane under a point, ignoring nodes.
 * A double-click on a note still belongs to that note (unpin), not to the cluster.
 */
export function membraneAtPoint(
  x: number,
  y: number,
  hulls: ReadonlyMap<string, Point[]>,
  hubs: readonly HubPoint[],
  nodes: readonly RadiusPoint[],
  zoom: number,
  compact: boolean,
): string | null {
  if (pointHitsNode(x, y, nodes, zoom, compact)) {
    return null;
  }
  return clusterAtPoint(x, y, hulls, hubs);
}
