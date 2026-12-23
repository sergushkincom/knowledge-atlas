import type { Point } from '@/lib/graph/hulls';

/** Size of a cluster name tag on screen. It keeps this size at every zoom. */
export const LABEL_FONT_PX = 12;
export const LABEL_HEIGHT = 20;
export const LABEL_PADDING_X = 7;

/** The most the drawn membrane breathes past the settled outline. */
const BREATH_MAX = 23;

export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface FitItem {
  hull: readonly Point[];
  /** Width of the name tag in screen pixels. Zero when it is not drawn. */
  labelWidth: number;
}

/**
 * Where a cluster's name tag hangs from, in graph space: the lower rim of the
 * membrane, under its middle. Notes stay a hull padding inside the rim, so a
 * tag that starts there does not land on them at any zoom.
 */
export function labelAnchor(hull: readonly Point[]): { x: number; y: number } | null {
  if (hull.length < 3) {
    return null;
  }
  const x = hull.reduce((sum, point) => sum + point[0], 0) / hull.length;
  let y = -Infinity;
  for (let index = 0; index < hull.length; index += 1) {
    const a = hull[index];
    const b = hull[(index + 1) % hull.length];
    if (Math.min(a[0], b[0]) > x || Math.max(a[0], b[0]) < x) {
      continue;
    }
    const span = b[0] - a[0];
    y = Math.max(y, span === 0 ? Math.max(a[1], b[1]) : a[1] + ((b[1] - a[1]) * (x - a[0])) / span);
  }
  return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
}

/** Room the panels on top of the graph take. Matches the legend, the hint and the minimap. */
export function overlayInsets(viewportWidth: number, compact: boolean): Insets {
  if (!compact) {
    return { top: 16, right: 204, bottom: 16, left: 228 };
  }
  return { top: viewportWidth >= 640 ? 132 : 16, right: 12, bottom: 16, left: 12 };
}

/**
 * Center and scale that keep every membrane and its name tag inside the free
 * part of the viewport. Tags do not shrink with the map, so the scale is
 * searched for instead of divided out.
 */
export function fitClusters(
  items: readonly FitItem[],
  viewport: { width: number; height: number },
  insets: Insets,
  limits: { min: number; max: number },
): { x: number; y: number; scale: number } | null {
  const left = Math.min(insets.left, viewport.width / 4);
  const right = Math.min(insets.right, viewport.width / 4);
  const top = Math.min(insets.top, viewport.height / 4);
  const bottom = Math.min(insets.bottom, viewport.height / 4);
  const width = viewport.width - left - right;
  const height = viewport.height - top - bottom;
  if (!(width >= 32) || !(height >= 32)) {
    return null;
  }

  const boundsAt = (scale: number) => {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const { hull, labelWidth } of items) {
      for (const [x, y] of hull) {
        minX = Math.min(minX, (x - BREATH_MAX) * scale);
        maxX = Math.max(maxX, (x + BREATH_MAX) * scale);
        minY = Math.min(minY, (y - BREATH_MAX) * scale);
        maxY = Math.max(maxY, (y + BREATH_MAX) * scale);
      }
      const anchor = labelWidth > 0 ? labelAnchor(hull) : null;
      if (anchor) {
        minX = Math.min(minX, anchor.x * scale - labelWidth / 2);
        maxX = Math.max(maxX, anchor.x * scale + labelWidth / 2);
        maxY = Math.max(maxY, anchor.y * scale + LABEL_HEIGHT);
      }
    }
    return { minX, minY, maxX, maxY };
  };
  const fits = (scale: number) => {
    const box = boundsAt(scale);
    return box.maxX - box.minX <= width && box.maxY - box.minY <= height;
  };

  if (!Number.isFinite(boundsAt(1).minX)) {
    return null;
  }
  let low = limits.min;
  let high = limits.max;
  if (fits(high)) {
    low = high;
  } else {
    for (let step = 0; step < 20; step += 1) {
      const middle = (low + high) / 2;
      if (fits(middle)) {
        low = middle;
      } else {
        high = middle;
      }
    }
  }
  const box = boundsAt(low);
  return {
    x: ((box.minX + box.maxX) / 2 - (left - right) / 2) / low,
    y: ((box.minY + box.maxY) / 2 - (top - bottom) / 2) / low,
    scale: low,
  };
}
