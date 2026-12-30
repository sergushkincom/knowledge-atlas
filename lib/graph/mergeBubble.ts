/**
 * Two circles joined by a neck, drawn while a new note merges into its cluster.
 *
 * The neck uses the same idea as Cult UI Merging Bubbles (MIT, Nolly Studio):
 * https://www.cult-ui.com/docs/components/merging-bubbles
 * Adapted here for canvas, so a note can grow into the membrane instead of popping in.
 */

export interface MergeCircle {
  x: number;
  y: number;
  r: number;
}

export interface MergeHandle {
  x: number;
  y: number;
}

export interface MergeNeck {
  left: MergeHandle;
  right: MergeHandle;
  control: MergeHandle;
}

/**
 * Handle points for a metaball neck between two circles.
 * `spread` is how far the neck reaches along each rim, 0 to 1.
 */
export function mergeNeck(a: MergeCircle, b: MergeCircle, spread = 0.55): MergeNeck | null {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dist = Math.hypot(dx, dy);
  if (!(dist > 0.5) || a.r <= 0 || b.r <= 0) {
    return null;
  }
  const reach = a.r + b.r;
  if (dist > reach * 2.4) {
    return null;
  }
  const nx = dx / dist;
  const ny = dy / dist;
  const px = -ny;
  const py = nx;
  const pull = Math.min(1, Math.max(0.15, spread)) * Math.min(a.r, b.r);
  const waist = Math.max(2, Math.min(a.r, b.r) * 0.42);
  const midX = a.x + nx * (dist * (a.r / reach));
  const midY = a.y + ny * (dist * (a.r / reach));
  return {
    left: { x: a.x + nx * a.r * 0.15 + px * pull, y: a.y + ny * a.r * 0.15 + py * pull },
    right: { x: b.x - nx * b.r * 0.15 + px * pull, y: b.y - ny * b.r * 0.15 + py * pull },
    control: { x: midX + px * waist, y: midY + py * waist },
  };
}

export function drawMergeBubble(
  context: CanvasRenderingContext2D,
  note: MergeCircle,
  hub: MergeCircle,
  fill: string,
  alpha: number,
): void {
  if (alpha <= 0.02 || note.r <= 0.4) {
    return;
  }
  const neck = mergeNeck(note, hub);
  context.save();
  context.globalAlpha = alpha;
  context.fillStyle = fill;
  context.beginPath();
  context.arc(note.x, note.y, note.r, 0, Math.PI * 2);
  context.fill();
  if (neck) {
    const mirror = {
      x: neck.control.x - 2 * (neck.control.x - (note.x + hub.x) / 2),
      y: neck.control.y - 2 * (neck.control.y - (note.y + hub.y) / 2),
    };
    context.beginPath();
    context.moveTo(neck.left.x, neck.left.y);
    context.quadraticCurveTo(neck.control.x, neck.control.y, neck.right.x, neck.right.y);
    context.quadraticCurveTo(mirror.x, mirror.y, neck.left.x, neck.left.y);
    context.closePath();
    context.fill();
  }
  context.restore();
}
