'use client';

import { forwardRef, useEffect, useImperativeHandle, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { drawSmoothHull, type Point } from '@/lib/graph/hulls';
import type { HubPoint } from '@/lib/graph/hitTest';
import {
  centerAfterDrag,
  clusterOnMinimap,
  expandRect,
  minimapGesture,
  pointInRect,
  projectWorld,
  snapBounds,
  toMinimap,
  viewportRect,
  worldBounds,
  type Camera,
  type MinimapProjection,
  type ViewRect,
} from '@/lib/graph/minimap';

const ACCENT = '#2383E2';
const CARD_PAD = 8;
const FRAME_MIN = 10;
const FRAME_HIT = 18;

export interface MinimapPaint {
  hulls: ReadonlyMap<string, Point[]>;
  nodes: readonly { x?: number; y?: number }[];
  colors: ReadonlyMap<string, string>;
  hubs: readonly HubPoint[];
  camera: Camera | null;
  viewport: { width: number; height: number };
  background: string;
  focusedId: string | null;
}

export interface MinimapHandle {
  paint(input: MinimapPaint): void;
}

interface LiveView {
  projection: MinimapProjection | null;
  frame: ViewRect | null;
  hit: ViewRect | null;
  hulls: ReadonlyMap<string, Point[]>;
  hubs: readonly HubPoint[];
  center: { x: number; y: number } | null;
}

interface Press {
  pointerId: number;
  startPointer: { x: number; y: number };
  startCenter: { x: number; y: number };
  onFrame: boolean;
  clusterId: string | null;
}

function withAlpha(hex: string, alpha: number): string {
  const normalized = hex.replace('#', '');
  if (normalized.length !== 6) {
    return hex;
  }
  const red = Number.parseInt(normalized.slice(0, 2), 16);
  const green = Number.parseInt(normalized.slice(2, 4), 16);
  const blue = Number.parseInt(normalized.slice(4, 6), 16);
  if (![red, green, blue].every((channel) => Number.isFinite(channel))) {
    return hex;
  }
  return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
}

function centroid(points: readonly Point[]): { x: number; y: number } | null {
  if (points.length === 0) {
    return null;
  }
  let x = 0;
  let y = 0;
  for (const point of points) {
    x += point[0];
    y += point[1];
  }
  return { x: x / points.length, y: y / points.length };
}

function traceFrame(context: CanvasRenderingContext2D, rect: ViewRect) {
  const radius = Math.min(3, rect.width / 2, rect.height / 2);
  context.beginPath();
  context.roundRect(rect.x + 0.5, rect.y + 0.5, Math.max(0, rect.width - 1), Math.max(0, rect.height - 1), radius);
}

/** Keep the stroke on the card. A view larger than the atlas still reads as a closed frame. */
function clampRect(rect: ViewRect, width: number, height: number): ViewRect {
  const inset = 2;
  const x = Math.min(Math.max(rect.x, inset), width - inset - FRAME_MIN);
  const y = Math.min(Math.max(rect.y, inset), height - inset - FRAME_MIN);
  const right = Math.max(x + FRAME_MIN, Math.min(rect.x + rect.width, width - inset));
  const bottom = Math.max(y + FRAME_MIN, Math.min(rect.y + rect.height, height - inset));
  return { x, y, width: right - x, height: bottom - y };
}

export const Minimap = forwardRef<MinimapHandle, {
  onPan: (x: number, y: number) => void;
  onZoomBy: (deltaY: number) => void;
  onFocusCluster: (id: string) => void;
}>(function Minimap({ onPan, onZoomBy, onFocusCluster }, ref) {
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const liveRef = useRef<LiveView>({
    projection: null,
    frame: null,
    hit: null,
    hulls: new Map(),
    hubs: [],
    center: null,
  });
  const pressRef = useRef<Press | null>(null);
  const hoverRef = useRef<string | null>(null);
  const onPanRef = useRef(onPan);
  const onZoomRef = useRef(onZoomBy);
  const onFocusRef = useRef(onFocusCluster);
  onPanRef.current = onPan;
  onZoomRef.current = onZoomBy;
  onFocusRef.current = onFocusCluster;
  const [grabbing, setGrabbing] = useState(false);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) {
      return;
    }
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      event.stopPropagation();
      onZoomRef.current(event.deltaY);
    };
    root.addEventListener('wheel', onWheel, { passive: false });
    return () => root.removeEventListener('wheel', onWheel);
  }, []);

  useImperativeHandle(ref, () => ({
    paint(input: MinimapPaint) {
      const canvas = canvasRef.current;
      const root = rootRef.current;
      if (!canvas || !root) {
        return;
      }
      const cssWidth = canvas.clientWidth;
      const cssHeight = canvas.clientHeight;
      if (cssWidth < 16 || cssHeight < 16) {
        return;
      }
      const points = input.nodes.flatMap((node) =>
        typeof node.x === 'number' && typeof node.y === 'number' ? [{ x: node.x, y: node.y }] : [],
      );
      for (const hull of input.hulls.values()) {
        for (const point of hull) {
          points.push({ x: point[0], y: point[1] });
        }
      }
      const bounds = worldBounds(points);
      const projection = bounds ? projectWorld(snapBounds(bounds), cssWidth, cssHeight, CARD_PAD) : null;
      const frame =
        projection && input.camera ? viewportRect(input.camera, input.viewport, projection) : null;
      const hit = frame ? expandRect(frame, FRAME_HIT) : null;
      liveRef.current = {
        projection,
        frame,
        hit,
        hulls: input.hulls,
        hubs: input.hubs,
        center: input.camera ? { x: input.camera.x, y: input.camera.y } : null,
      };

      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      const bufferWidth = Math.round(cssWidth * ratio);
      const bufferHeight = Math.round(cssHeight * ratio);
      if (canvas.width !== bufferWidth || canvas.height !== bufferHeight) {
        canvas.width = bufferWidth;
        canvas.height = bufferHeight;
      }
      const context = canvas.getContext('2d');
      if (!context) {
        return;
      }
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      context.clearRect(0, 0, cssWidth, cssHeight);
      context.fillStyle = input.background;
      context.fillRect(0, 0, cssWidth, cssHeight);

      if (projection) {
        const ordered = [...input.hulls.entries()].sort((a, b) => {
          if (a[0] === input.focusedId) {
            return 1;
          }
          if (b[0] === input.focusedId) {
            return -1;
          }
          return 0;
        });
        const marks: string[] = [];
        for (const [topicId, hull] of ordered) {
          const color = input.colors.get(topicId);
          if (!color || hull.length < 3) {
            continue;
          }
          const mapped = hull.flatMap((point) => {
            const next = toMinimap(point[0], point[1], projection);
            return next ? ([[next.x, next.y]] as Point[]) : [];
          });
          const hot = topicId === hoverRef.current || topicId === input.focusedId;
          context.save();
          drawSmoothHull(context, mapped, withAlpha(color, hot ? 0.9 : 0.72), withAlpha(color, 0.95), hot ? 1.6 : 1.15);
          context.restore();
          const middle = centroid(hull);
          const dot = middle ? toMinimap(middle.x, middle.y, projection) : null;
          if (dot) {
            marks.push(`${topicId}:${dot.x.toFixed(1)}:${dot.y.toFixed(1)}`);
            context.beginPath();
            context.arc(dot.x, dot.y, 2.2, 0, Math.PI * 2);
            context.fillStyle = color;
            context.fill();
          }
        }
        root.dataset.clusters = marks.join(',');
      } else {
        root.dataset.clusters = '';
      }

      if (frame) {
        const visible = clampRect(expandRect(frame, FRAME_MIN), cssWidth, cssHeight);
        context.save();
        traceFrame(context, visible);
        context.fillStyle = 'rgba(35, 131, 226, 0.14)';
        context.fill();
        context.lineWidth = 3;
        context.strokeStyle = 'rgba(255, 255, 255, 0.28)';
        context.stroke();
        context.lineWidth = 1.5;
        context.strokeStyle = ACCENT;
        context.stroke();
        context.restore();
        root.dataset.frame = `${frame.x.toFixed(1)},${frame.y.toFixed(1)},${frame.width.toFixed(1)},${frame.height.toFixed(1)}`;
      } else {
        root.dataset.frame = '';
      }
    },
  }));

  function localPoint(event: { clientX: number; clientY: number }) {
    const canvas = canvasRef.current;
    if (!canvas) {
      return null;
    }
    const rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.button !== 0) {
      return;
    }
    const point = localPoint(event);
    const live = liveRef.current;
    if (!point || !live.projection) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    const clusterId = clusterOnMinimap(point.x, point.y, live.projection, live.hulls, live.hubs);
    pressRef.current = {
      pointerId: event.pointerId,
      startPointer: point,
      startCenter: live.center ?? { x: 0, y: 0 },
      onFrame: live.hit ? pointInRect(point.x, point.y, live.hit) : false,
      clusterId,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function onPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const point = localPoint(event);
    if (!point) {
      return;
    }
    event.stopPropagation();
    const live = liveRef.current;
    const press = pressRef.current;
    if (press && press.pointerId === event.pointerId && live.projection && live.center) {
      const travel = Math.hypot(point.x - press.startPointer.x, point.y - press.startPointer.y);
      if (minimapGesture(travel, press.onFrame) === 'pan') {
        const next = centerAfterDrag(press.startCenter, press.startPointer, point, live.projection);
        if (next) {
          if (!grabbing) {
            setGrabbing(true);
          }
          onPanRef.current(next.x, next.y);
        }
      }
      return;
    }
    hoverRef.current = live.projection
      ? clusterOnMinimap(point.x, point.y, live.projection, live.hulls, live.hubs)
      : null;
  }

  function endPress(event: ReactPointerEvent<HTMLDivElement>, commit: boolean) {
    const point = localPoint(event);
    const press = pressRef.current;
    pressRef.current = null;
    if (grabbing) {
      setGrabbing(false);
    }
    if (!press || !point) {
      return;
    }
    event.stopPropagation();
    if (!commit || !press.clusterId) {
      return;
    }
    const travel = Math.hypot(point.x - press.startPointer.x, point.y - press.startPointer.y);
    if (minimapGesture(travel, press.onFrame) === 'focus') {
      onFocusRef.current(press.clusterId);
    }
  }

  return (
    <div
      ref={rootRef}
      role="region"
      aria-label="Atlas overview"
      data-testid="atlas-minimap"
      className={`atlas-minimap pointer-events-auto absolute top-3 right-3 z-10 h-[112px] w-[176px] max-sm:hidden overflow-hidden rounded-lg border border-border bg-surface shadow-sm touch-none ${
        grabbing ? 'cursor-grabbing' : 'cursor-grab'
      }`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(event) => endPress(event, true)}
      onPointerCancel={(event) => endPress(event, false)}
      onLostPointerCapture={() => {
        pressRef.current = null;
        if (grabbing) {
          setGrabbing(false);
        }
      }}
    >
      <p className="sr-only">Drag the frame to move the view. Click a cluster to focus it.</p>
      <canvas ref={canvasRef} aria-hidden className="block size-full" />
    </div>
  );
});
