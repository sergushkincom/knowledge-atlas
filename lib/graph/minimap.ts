import { clusterAtPoint } from '@/lib/graph/clusterFocus';
import type { Point } from '@/lib/graph/hulls';
import type { HubPoint } from '@/lib/graph/hitTest';

/**
 * The force-graph camera is a scale plus the graph point at the middle of
 * the screen. The minimap fits the whole atlas and draws that view as a frame.
 */

export interface GraphPoint {
  x: number;
  y: number;
}

export interface WorldBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface MinimapProjection {
  scale: number;
  offsetX: number;
  offsetY: number;
  width: number;
  height: number;
}

export interface ViewRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Scale and the graph point currently in the middle of the viewport. */
export interface Camera {
  k: number;
  x: number;
  y: number;
}

const MIN_SPAN = 80;

/** Movement below this, in minimap pixels, is a click. Past it, a frame drag pans. */
export const MINIMAP_DRAG_SLOP = 4;

/** Extra pixels around a cluster so a click on a small blob still lands. */
export const MINIMAP_HIT_PX = 8;

export function worldBounds(points: readonly GraphPoint[], margin = 56): WorldBounds | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let count = 0;
  for (const point of points) {
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) {
      continue;
    }
    count += 1;
    minX = Math.min(minX, point.x);
    minY = Math.min(minY, point.y);
    maxX = Math.max(maxX, point.x);
    maxY = Math.max(maxY, point.y);
  }
  if (count === 0) {
    return null;
  }
  minX -= margin;
  minY -= margin;
  maxX += margin;
  maxY += margin;
  if (maxX - minX < MIN_SPAN) {
    const mid = (minX + maxX) / 2;
    minX = mid - MIN_SPAN / 2;
    maxX = mid + MIN_SPAN / 2;
  }
  if (maxY - minY < MIN_SPAN) {
    const mid = (minY + maxY) / 2;
    minY = mid - MIN_SPAN / 2;
    maxY = mid + MIN_SPAN / 2;
  }
  return { minX, minY, maxX, maxY };
}

/** Quantize the atlas bounds so a settling layout does not rescale the overview. */
export function snapBounds(bounds: WorldBounds, step = 48): WorldBounds {
  const size = Number.isFinite(step) && step > 0 ? step : 48;
  return {
    minX: Math.floor(bounds.minX / size) * size,
    minY: Math.floor(bounds.minY / size) * size,
    maxX: Math.ceil(bounds.maxX / size) * size,
    maxY: Math.ceil(bounds.maxY / size) * size,
  };
}

export function projectWorld(
  bounds: WorldBounds,
  width: number,
  height: number,
  padding = 8,
): MinimapProjection | null {
  if (!(width >= 16) || !(height >= 16)) {
    return null;
  }
  const pad = Math.max(0, Math.min(padding, width / 4, height / 4));
  const spanX = Math.max(bounds.maxX - bounds.minX, 1);
  const spanY = Math.max(bounds.maxY - bounds.minY, 1);
  const innerW = Math.max(1, width - pad * 2);
  const innerH = Math.max(1, height - pad * 2);
  const scale = Math.min(innerW / spanX, innerH / spanY);
  if (!(scale > 0)) {
    return null;
  }
  const usedW = spanX * scale;
  const usedH = spanY * scale;
  return {
    scale,
    offsetX: pad + (innerW - usedW) / 2 - bounds.minX * scale,
    offsetY: pad + (innerH - usedH) / 2 - bounds.minY * scale,
    width,
    height,
  };
}

export function toMinimap(x: number, y: number, projection: MinimapProjection): GraphPoint | null {
  if (!(projection.scale > 0) || !Number.isFinite(x) || !Number.isFinite(y)) {
    return null;
  }
  return {
    x: x * projection.scale + projection.offsetX,
    y: y * projection.scale + projection.offsetY,
  };
}

export function toGraph(x: number, y: number, projection: MinimapProjection): GraphPoint | null {
  if (!(projection.scale > 0) || !Number.isFinite(x) || !Number.isFinite(y)) {
    return null;
  }
  return {
    x: (x - projection.offsetX) / projection.scale,
    y: (y - projection.offsetY) / projection.scale,
  };
}

export function viewportRect(
  camera: Camera,
  viewport: { width: number; height: number },
  projection: MinimapProjection,
): ViewRect | null {
  if (!(camera.k > 0) || !Number.isFinite(camera.x) || !Number.isFinite(camera.y)) {
    return null;
  }
  if (!(viewport.width > 0) || !(viewport.height > 0)) {
    return null;
  }
  const halfW = viewport.width / (2 * camera.k);
  const halfH = viewport.height / (2 * camera.k);
  const topLeft = toMinimap(camera.x - halfW, camera.y - halfH, projection);
  const bottomRight = toMinimap(camera.x + halfW, camera.y + halfH, projection);
  if (!topLeft || !bottomRight) {
    return null;
  }
  const width = bottomRight.x - topLeft.x;
  const height = bottomRight.y - topLeft.y;
  if (!(width > 0) || !(height > 0)) {
    return null;
  }
  return { x: topLeft.x, y: topLeft.y, width, height };
}

/** Grow a tiny frame so it stays visible and grabbable. A large frame is unchanged. */
export function expandRect(rect: ViewRect, minSize: number): ViewRect {
  const size = Number.isFinite(minSize) && minSize > 0 ? minSize : 0;
  const width = Math.max(rect.width, size);
  const height = Math.max(rect.height, size);
  return {
    x: rect.x + (rect.width - width) / 2,
    y: rect.y + (rect.height - height) / 2,
    width,
    height,
  };
}

export function pointInRect(x: number, y: number, rect: ViewRect): boolean {
  if (!Number.isFinite(x) || !Number.isFinite(y)) {
    return false;
  }
  return x >= rect.x && y >= rect.y && x <= rect.x + rect.width && y <= rect.y + rect.height;
}

export function centerAfterDrag(
  startCenter: GraphPoint,
  startPointer: GraphPoint,
  pointer: GraphPoint,
  projection: MinimapProjection,
): GraphPoint | null {
  if (!(projection.scale > 0)) {
    return null;
  }
  if (!Number.isFinite(startCenter.x) || !Number.isFinite(startCenter.y)) {
    return null;
  }
  return {
    x: startCenter.x + (pointer.x - startPointer.x) / projection.scale,
    y: startCenter.y + (pointer.y - startPointer.y) / projection.scale,
  };
}

/**
 * A press on the view frame that moves is a pan. A press that stays put focuses
 * the cluster under it, including when the frame covers that cluster.
 * A drag that did not start on the frame does neither.
 */
export function minimapGesture(travel: number, pressedOnFrame: boolean): 'pan' | 'focus' | 'none' {
  if (!Number.isFinite(travel) || travel < 0) {
    return 'none';
  }
  if (pressedOnFrame && travel >= MINIMAP_DRAG_SLOP) {
    return 'pan';
  }
  if (travel < MINIMAP_DRAG_SLOP) {
    return 'focus';
  }
  return 'none';
}

export function clusterOnMinimap(
  x: number,
  y: number,
  projection: MinimapProjection,
  hulls: ReadonlyMap<string, Point[]>,
  hubs: readonly HubPoint[],
): string | null {
  const graph = toGraph(x, y, projection);
  if (!graph) {
    return null;
  }
  const slop = MINIMAP_HIT_PX / projection.scale;
  return clusterAtPoint(graph.x, graph.y, hulls, hubs, slop);
}
