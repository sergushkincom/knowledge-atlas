'use client';

import { forceCollide } from 'd3-force';
import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type Ref,
} from 'react';
import ForceGraph2D from 'react-force-graph-2d';
import { Minimap, type MinimapHandle } from '@/components/graph/Minimap';
import { arrivalOpacity } from '@/lib/arrival';
import { buildGraph } from '@/lib/graph/buildGraph';
import { createClusterForce, seededPosition, type ClusterBody } from '@/lib/graph/forces';
import { bubbleMembrane, buildClusterHulls, drawBubbleHull, drawSmoothHull, type Point } from '@/lib/graph/hulls';
import { drawMergeBubble } from '@/lib/graph/mergeBubble';
import {
  fitClusters,
  LABEL_FONT_PX,
  LABEL_HEIGHT,
  LABEL_PADDING_X,
  labelAnchor,
  overlayInsets,
} from '@/lib/graph/clusterLabel';
import { findHubDropTarget, findNoteDropTarget, type HubPoint } from '@/lib/graph/hitTest';
import {
  clusterAtPoint,
  clusterDimTopic,
  clusterFramePadding,
  CLUSTER_DIM_ALPHA,
  CLUSTER_LINK_DIM_ALPHA,
  createAlphaEase,
  focusMoveDuration,
  FOCUS_ZOOM_MAX,
  FOCUS_ZOOM_MIN,
  frameCluster,
  lockedHullLayers,
  lockedLinkFactor,
  lockedNodeAlpha,
  membraneAtPoint,
  OUTLINE_HUB_ALPHA,
  memberOfCluster,
  pointerCluster,
  type AlphaEase,
  type PointerCluster,
} from '@/lib/graph/clusterFocus';
import { createClusterMotion, prefersReducedMotion, type ClusterMotion } from '@/lib/graph/motion';
import { themeBackgrounds, topicSwatch } from '@/lib/theme/palette';
import { appearAmount } from '@/lib/timeline';
import { useAtlasStore } from '@/lib/store';
import type { EdgeKind, LayerVisibility, NoteSource, ThemeName, TopicColor } from '@/lib/types';

export interface GraphCanvasHandle {
  focus: (id: string) => void;
  fit: () => void;
}

interface SimNode extends ClusterBody {
  label: string;
  color: TopicColor;
  radius: number;
  pinned: boolean;
  lowConfidence: boolean;
  confidence?: number;
}

interface SimLink {
  id: string;
  kind: EdgeKind;
  weight?: number;
  source: string | SimNode;
  target: string | SimNode;
}

interface GraphApi {
  d3Force: (name: string, fn?: object | null) => unknown;
  d3ReheatSimulation: () => void;
  centerAt: (x?: number, y?: number, duration?: number) => { x: number; y: number } | null;
  zoom: (scale?: number, duration?: number) => number | null;
  zoomToFit: (duration?: number, padding?: number, nodeFilter?: (node: SimNode) => boolean) => void;
  graph2ScreenCoords: (x: number, y: number) => { x: number; y: number };
  screen2GraphCoords: (x: number, y: number) => { x: number; y: number };
}

interface DropChip {
  x: number;
  y: number;
  label: string;
}

interface TooltipState {
  x: number;
  y: number;
  title: string;
  meta: string;
}

const ACCENT = '#2383E2';
/** Above 1.3 every note shows its title, so the full map stops short of that. */
const FIT_ZOOM_MAX = 1.25;
const AtlasGraph = ForceGraph2D as unknown as (props: Record<string, unknown> & { ref?: Ref<GraphApi> }) => ReactElement;

function truncate(label: string, max = 28): string {
  return label.length <= max ? label : `${label.slice(0, max - 1)}…`;
}

let measureContext: CanvasRenderingContext2D | null = null;

/** Screen width of a cluster's name tag. */
function labelWidth(name: string): number {
  measureContext ??= document.createElement('canvas').getContext('2d');
  if (!measureContext) {
    return 0;
  }
  measureContext.font = `600 ${LABEL_FONT_PX}px Inter, sans-serif`;
  return measureContext.measureText(truncate(name)).width + LABEL_PADDING_X * 2;
}

function endpointId(value: string | SimNode | undefined): string {
  if (!value) {
    return '';
  }
  return typeof value === 'string' ? value : value.id;
}

function linkVisible(kind: EdgeKind, layers: LayerVisibility): boolean {
  if (kind === 'belongs') {
    return layers.topics;
  }
  if (kind === 'link') {
    return layers.links;
  }
  if (kind === 'similar') {
    return layers.similarity;
  }
  if (kind === 'tag') {
    return layers.tags;
  }
  return layers.people;
}

function edgeColor(kind: EdgeKind, theme: ThemeName, alpha: number): string {
  if (kind === 'link') {
    return `rgba(140, 170, 210, ${0.38 * alpha})`;
  }
  if (kind === 'belongs') {
    const channel = theme === 'dark' ? '230, 230, 230' : '25, 25, 25';
    return `rgba(${channel}, ${0.28 * alpha})`;
  }
  const channel = theme === 'dark' ? '180, 180, 180' : '70, 70, 70';
  return `rgba(${channel}, ${0.55 * alpha})`;
}

export const GraphCanvas = forwardRef<GraphCanvasHandle, {
  selectedId: string | null;
  query: string;
  sources: NoteSource[] | null;
  onSelect: (id: string | null) => void;
  onMoved: (noteId: string, topicId: string) => void;
  onMerged: (sourceId: string, targetId: string) => void;
  onPinned: (id: string, x: number, y: number) => void;
  onUnpinned: (id: string) => void;
  /** Topic the legend is hovering or focusing. Null while the pointer is the source. */
  legendTopicId: string | null;
  /** Topic the legend row should show, from either side. */
  activeTopicId: string | null;
  onGraphTopic: (id: string | null) => void;
  /** Cluster the camera is inside. Null is the full map. */
  focusedTopicId: string | null;
  onEnterCluster: (id: string) => void;
  /** Notes the timeline has revealed. Null means the full map. */
  timelineVisibleIds: ReadonlySet<string> | null;
}>(function GraphCanvas({
  selectedId,
  query,
  sources,
  onSelect,
  onMoved,
  onMerged,
  onPinned,
  onUnpinned,
  legendTopicId,
  activeTopicId,
  onGraphTopic,
  focusedTopicId,
  onEnterCluster,
  timelineVisibleIds,
}, ref) {
  const notes = useAtlasStore((state) => state.notes);
  const topics = useAtlasStore((state) => state.topics);
  const assignments = useAtlasStore((state) => state.assignments);
  const layouts = useAtlasStore((state) => state.layouts);
  const unsortedArrival = useAtlasStore((state) => state.unsortedArrival);
  const layers = useAtlasStore((state) => state.settings.layers);
  const theme = useAtlasStore((state) => state.settings.theme);

  const wrapRef = useRef<HTMLDivElement>(null);
  const minimapRef = useRef<MinimapHandle>(null);
  const fgRef = useRef<GraphApi | null>(null);
  const positions = useRef(new Map<string, { x: number; y: number }>());
  const hullsRef = useRef(new Map<string, Point[]>());
  const fittedRef = useRef(false);
  /** The camera keeps the whole map in view until the layout rests or the reader takes over. */
  const followRef = useRef(true);
  /** Animation frame of the camera move in progress, 0 when the camera rests. */
  const flightRef = useRef(0);
  const motionRef = useRef<ClusterMotion | null>(null);
  if (motionRef.current === null) {
    motionRef.current = createClusterMotion();
  }
  const motion = motionRef.current;
  const dragRef = useRef(false);
  const zoomRef = useRef(1);
  const ownsReturn = useRef(false);
  const skipReturn = useRef(false);
  const focusedTopicPropRef = useRef<string | null>(null);
  focusedTopicPropRef.current = focusedTopicId;
  const onEnterClusterRef = useRef(onEnterCluster);
  onEnterClusterRef.current = onEnterCluster;
  const lastTap = useRef<{ t: number; x: number; y: number } | null>(null);
  const frameFocusedRef = useRef<(topicId: string, duration: number) => void>(() => undefined);
  const fitAllRef = useRef<(duration: number) => void>(() => undefined);
  const openMembraneRef = useRef<(clientX: number, clientY: number) => void>(() => undefined);
  const [size, setSize] = useState({ width: 800, height: 640 });
  const sizeRef = useRef(size);
  sizeRef.current = size;
  const [chip, setChip] = useState<DropChip | null>(null);
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);
  const [settled, setSettled] = useState(false);
  const [hubMarker, setHubMarker] = useState('');
  const [noteMarker, setNoteMarker] = useState('');
  const compactRef = useRef(false);

  const viewRef = useRef({
    layers,
    theme,
    query,
    sources,
    selectedId,
    hoverId: null as string | null,
    dropId: null as string | null,
    legendTopicId: null as string | null,
    focusedTopicId: null as string | null,
    timelineVisibleIds: null as ReadonlySet<string> | null,
    pointerInside: false,
    pointerButtons: 0,
    pointerPoint: null as { x: number; y: number } | null,
    pointerMode: null as PointerCluster['mode'],
    pointerTopic: null as string | null,
    pointerKind: null as 'note' | 'topic' | 'hull' | 'empty' | null,
  });
  viewRef.current = {
    ...viewRef.current,
    layers,
    theme,
    query,
    sources,
    selectedId,
    legendTopicId,
    focusedTopicId,
    timelineVisibleIds,
  };

  const fadeRef = useRef<{
    nodes: AlphaEase;
    links: AlphaEase;
    hulls: AlphaEase;
    rims: AlphaEase;
    emphasis: AlphaEase;
  } | null>(null);
  if (fadeRef.current === null) {
    fadeRef.current = {
      nodes: createAlphaEase(),
      links: createAlphaEase(),
      hulls: createAlphaEase(),
      rims: createAlphaEase(),
      emphasis: createAlphaEase(),
    };
  }
  const fade = fadeRef.current;
  const publishedTopic = useRef<string | null>(null);
  const onGraphTopicRef = useRef(onGraphTopic);
  onGraphTopicRef.current = onGraphTopic;
  const settleTimer = useRef<number | null>(null);

  const appearAtRef = useRef(new Map<string, number>());
  const seenVisibleRef = useRef<ReadonlySet<string> | null>(null);

  const arrivalRef = useRef<{
    startedAt: number;
    count: number;
    index: Map<string, number>;
  } | null>(null);
  const arrivalStamp = unsortedArrival?.startedAt ?? null;
  if ((arrivalRef.current?.startedAt ?? null) !== arrivalStamp) {
    arrivalRef.current = unsortedArrival
      ? {
          startedAt: unsortedArrival.startedAt,
          count: unsortedArrival.ids.length,
          index: new Map(unsortedArrival.ids.map((id, index) => [id, index])),
        }
      : null;
  }

  function timelineHasNote(id: string): boolean {
    const visible = viewRef.current.timelineVisibleIds;
    return visible === null || visible.has(id);
  }

  function timelineHasTopic(topicId: string): boolean {
    const visible = viewRef.current.timelineVisibleIds;
    if (visible === null) {
      return true;
    }
    for (const assignment of assignments) {
      if (assignment.topicId === topicId && visible.has(assignment.noteId)) {
        return true;
      }
    }
    return false;
  }

  function timelineShown(node: { id: string; kind: 'note' | 'topic'; topicId?: string }): boolean {
    if (node.kind === 'topic') {
      return timelineHasTopic(node.id);
    }
    return timelineHasNote(node.id);
  }

  function appearOf(id: string): number {
    if (!timelineShown({ id, kind: notesById.has(id) ? 'note' : 'topic' })) {
      return 0;
    }
    const started = appearAtRef.current.get(id);
    if (started === undefined) {
      return 1;
    }
    return appearAmount(performance.now() - started, prefersReducedMotion());
  }

  function topicPaintRadius(node: SimNode): number {
    const visible = visibleTopicCounts.counts.get(node.id) ?? 0;
    const total = visibleTopicCounts.totals.get(node.id) ?? 0;
    if (total <= 0) {
      return node.radius;
    }
    const t = Math.min(1, visible / total);
    return 12 + (node.radius - 12) * (0.35 + 0.65 * t);
  }

  function paintMergeBubbles(
    context: CanvasRenderingContext2D,
    nodes: SimNode[],
    reduced: boolean,
  ) {
    if (reduced || viewRef.current.timelineVisibleIds === null) {
      return;
    }
    const hubs = new Map<string, SimNode>();
    for (const node of nodes) {
      if (node.kind === 'topic') {
        hubs.set(node.id, node);
      }
    }
    for (const node of nodes) {
      if (node.kind !== 'note' || node.x == null || node.y == null || !node.topicId) {
        continue;
      }
      const started = appearAtRef.current.get(node.id);
      if (started === undefined) {
        continue;
      }
      const appear = appearAmount(performance.now() - started, false);
      if (appear <= 0 || appear >= 1) {
        continue;
      }
      const hub = hubs.get(node.topicId);
      if (!hub || hub.x == null || hub.y == null) {
        continue;
      }
      const swatch = topicSwatch(node.color, viewRef.current.theme);
      const neck = 1 - appear;
      drawMergeBubble(
        context,
        { x: node.x, y: node.y, r: node.radius * (0.42 + 0.58 * appear) },
        { x: hub.x, y: hub.y, r: topicPaintRadius(hub) },
        swatch.node,
        0.72 * neck,
      );
    }
  }

  function revealOf(id: string): number {
    const appear = appearOf(id);
    if (appear <= 0) {
      return 0;
    }
    const arrival = arrivalRef.current;
    if (!arrival) {
      return appear;
    }
    const index = arrival.index.get(id);
    if (index === undefined) {
      return appear;
    }
    return appear * arrivalOpacity(
      index,
      arrival.count,
      performance.now() - arrival.startedAt,
      prefersReducedMotion(),
    );
  }

  const topicIds = useMemo(() => topics.map((topic) => topic.id), [topics]);
  const notesById = useMemo(() => new Map(notes.map((note) => [note.id, note])), [notes]);
  const topicsById = useMemo(() => new Map(topics.map((topic) => [topic.id, topic])), [topics]);
  const inboxId = topics.find((topic) => topic.isInbox)?.id;
  const visibleTopicCounts = useMemo(() => {
    const counts = new Map<string, number>();
    const totals = new Map<string, number>();
    for (const assignment of assignments) {
      totals.set(assignment.topicId, (totals.get(assignment.topicId) ?? 0) + 1);
      if (timelineVisibleIds === null || timelineVisibleIds.has(assignment.noteId)) {
        counts.set(assignment.topicId, (counts.get(assignment.topicId) ?? 0) + 1);
      }
    }
    return { counts, totals };
  }, [assignments, timelineVisibleIds]);

  if (seenVisibleRef.current !== timelineVisibleIds) {
    const previous = seenVisibleRef.current;
    const now = typeof performance !== 'undefined' ? performance.now() : 0;
    if (timelineVisibleIds && previous) {
      for (const id of timelineVisibleIds) {
        if (!previous.has(id)) {
          appearAtRef.current.set(id, now);
        }
      }
      for (const id of previous) {
        if (!timelineVisibleIds.has(id)) {
          appearAtRef.current.delete(id);
        }
      }
      for (const topic of topics) {
        const before = [...previous].some((id) =>
          assignments.some((assignment) => assignment.noteId === id && assignment.topicId === topic.id),
        );
        const after = (visibleTopicCounts.counts.get(topic.id) ?? 0) > 0;
        if (!before && after) {
          appearAtRef.current.set(topic.id, now);
        }
        if (before && !after) {
          appearAtRef.current.delete(topic.id);
        }
      }
    } else if (timelineVisibleIds && !previous) {
      appearAtRef.current.clear();
    }
    seenVisibleRef.current = timelineVisibleIds;
  }

  const graphData = useMemo(() => {
    const derived = buildGraph({ notes, topics, assignments });
    const nodes: SimNode[] = derived.nodes.map((node) => {
      const saved = positions.current.get(node.id);
      const seeded = seededPosition(node.id, node.kind, node.topicId, topicIds);
      return {
        id: node.id,
        kind: node.kind,
        topicId: node.topicId,
        label: node.label,
        color: node.color,
        radius: node.radius,
        pinned: node.pinned,
        lowConfidence: node.lowConfidence,
        confidence: node.confidence,
        x: saved?.x ?? seeded.x,
        y: saved?.y ?? seeded.y,
      };
    });
    const links: SimLink[] = derived.edges.map((edge) => ({
      id: edge.id,
      kind: edge.kind,
      weight: edge.weight,
      source: edge.source,
      target: edge.target,
    }));
    return { nodes, links };
  }, [notes, topics, assignments, topicIds]);

  const dataRef = useRef(graphData);
  dataRef.current = graphData;
  // Pin a flying note before the force layout warms up, or those ticks
  // would drag it across the map before the first paint of the arc.
  motion.sync(graphData.nodes, prefersReducedMotion());

  useEffect(() => {
    return () => {
      if (settleTimer.current !== null) {
        window.clearTimeout(settleTimer.current);
      }
    };
  }, []);

  useEffect(() => {
    const element = wrapRef.current;
    if (!element) {
      return;
    }
    const measure = () => {
      setSize({ width: element.clientWidth, height: element.clientHeight });
      compactRef.current = element.clientWidth < 1024;
    };
    const compactQuery = window.matchMedia('(max-width: 1023px)');
    const syncCompact = () => {
      compactRef.current = compactQuery.matches || element.clientWidth < 1024;
    };
    measure();
    syncCompact();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    compactQuery.addEventListener('change', syncCompact);
    return () => {
      observer.disconnect();
      compactQuery.removeEventListener('change', syncCompact);
    };
  }, []);

  useEffect(() => {
    const fg = fgRef.current;
    const duration = focusMoveDuration(prefersReducedMotion());
    if (!focusedTopicId) {
      if (ownsReturn.current) {
        ownsReturn.current = false;
        if (!skipReturn.current && fg) {
          fitAllRef.current(duration);
        }
      }
      skipReturn.current = false;
      return;
    }
    ownsReturn.current = true;
    skipReturn.current = false;
    followRef.current = false;
    frameFocusedRef.current(focusedTopicId, duration);
  }, [focusedTopicId]);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) {
      return;
    }
    const onDouble = (event: MouseEvent) => {
      openMembraneRef.current(event.clientX, event.clientY);
    };
    wrap.addEventListener('dblclick', onDouble);
    return () => wrap.removeEventListener('dblclick', onDouble);
  }, []);

  useEffect(() => {
    const fg = fgRef.current;
    if (!fg) {
      return;
    }
    const charge = fg.d3Force('charge') as { strength: (fn: (node: SimNode) => number) => void } | undefined;
    charge?.strength((node) => (node.kind === 'topic' ? -420 : -14));
    const link = fg.d3Force('link') as {
      distance: (fn: (item: SimLink) => number) => void;
      strength: (fn: (item: SimLink) => number) => void;
    } | undefined;
    link?.distance((item) => (item.kind === 'belongs' ? (item.weight === 1 ? 58 : 96) : 120));
    link?.strength((item) => {
      if (item.kind === 'belongs') {
        const source = endpointId(item.source);
        const target = endpointId(item.target);
        if (motion.flying(source) || motion.flying(target)) {
          return 0;
        }
        return item.weight === 1 ? 0.62 : 0.04;
      }
      if (item.kind === 'link') {
        return 0.06;
      }
      return 0;
    });
    fg.d3Force('cluster', createClusterForce(0.5));
    fg.d3Force('collision', forceCollide<SimNode>().radius((node) => node.radius + 7).strength(0.85));
    fg.d3ReheatSimulation();
  }, [graphData, motion]);

  useEffect(() => {
    const byId = new Map(layouts.map((layout) => [layout.id, layout]));
    let changed = false;
    for (const node of graphData.nodes) {
      const layout = byId.get(node.id);
      if (layout?.pinned) {
        if (node.fx !== layout.x || node.fy !== layout.y) {
          node.fx = layout.x;
          node.fy = layout.y;
          node.x = layout.x;
          node.y = layout.y;
          changed = true;
        }
        node.pinned = true;
      } else if (!dragRef.current && node.fx != null && !motion.flying(node.id)) {
        node.fx = undefined;
        node.fy = undefined;
        node.pinned = false;
        changed = true;
      }
    }
    if (changed) {
      fgRef.current?.d3ReheatSimulation();
    }
  }, [layouts, graphData, motion]);

  useImperativeHandle(ref, () => ({
    focus: (id: string) => {
      if (ownsReturn.current) {
        skipReturn.current = true;
        ownsReturn.current = false;
      }
      const node = dataRef.current.nodes.find((item) => item.id === id);
      const fg = fgRef.current;
      if (!node || node.x == null || node.y == null || !fg) {
        return;
      }
      followRef.current = false;
      fly({ x: node.x, y: node.y, scale: 2.4 }, prefersReducedMotion() ? 0 : 450);
    },
    fit: () => {
      if (ownsReturn.current) {
        skipReturn.current = true;
        ownsReturn.current = false;
      }
      const duration = prefersReducedMotion() ? 0 : 450;
      fitAllRef.current(duration);
    },
  }));

  function remember(nodes: SimNode[]) {
    for (const node of nodes) {
      if (typeof node.x === 'number' && typeof node.y === 'number') {
        positions.current.set(node.id, { x: node.x, y: node.y });
      }
    }
  }

  function hubsOf(nodes: SimNode[]): HubPoint[] {
    return nodes.flatMap((node) =>
      node.kind === 'topic' && node.x != null && node.y != null
        ? [{ id: node.id, x: node.x, y: node.y }]
        : [],
    );
  }

  function publishTopic(topic: string | null) {
    if (publishedTopic.current === topic) {
      return;
    }
    publishedTopic.current = topic;
    onGraphTopicRef.current(topic);
  }

  function focusedCluster(): string | null {
    const view = viewRef.current;
    return clusterDimTopic(
      view.pointerInside,
      { mode: view.pointerMode, topicId: view.pointerTopic },
      view.legendTopicId,
      dragRef.current,
    );
  }

  function nodeById(id: string): SimNode | undefined {
    return dataRef.current.nodes.find((node) => node.id === id);
  }

  function filtering(): boolean {
    const view = viewRef.current;
    return view.query.trim().length > 0 || view.sources !== null;
  }

  function endpointMatches(id: string): boolean {
    const node = nodeById(id);
    return node ? isMatch(node) : false;
  }

  function nodeTargetAlpha(node: SimNode): number {
    const locked = lockedNodeAlpha(node, viewRef.current.focusedTopicId, isMatch(node), filtering());
    if (locked !== null) {
      return locked;
    }
    const focused = focusedCluster();
    if (focused) {
      if (!isMatch(node)) {
        return CLUSTER_DIM_ALPHA;
      }
      return memberOfCluster(node, focused) ? 1 : CLUSTER_DIM_ALPHA;
    }
    if (viewRef.current.hoverId) {
      return highlightSet().has(node.id) ? 1 : CLUSTER_DIM_ALPHA;
    }
    return isMatch(node) ? 1 : CLUSTER_DIM_ALPHA;
  }

  function nodeAlpha(node: SimNode): number {
    return (fade.nodes.get(node.id) ?? nodeTargetAlpha(node)) * revealOf(node.id);
  }

  function linkTargetAlpha(link: SimLink): number {
    const source = endpointId(link.source);
    const target = endpointId(link.target);
    let alpha = Math.min(revealOf(source), revealOf(target));
    const factor = lockedLinkFactor(
      viewRef.current.focusedTopicId,
      nodeById(source),
      nodeById(target),
      endpointMatches(source),
      endpointMatches(target),
      filtering(),
    );
    if (factor !== null) {
      return alpha * factor;
    }
    const focused = focusedCluster();
    if (focused) {
      const inside =
        memberOfCluster(nodeById(source), focused) && memberOfCluster(nodeById(target), focused);
      return alpha * (inside ? 1 : CLUSTER_LINK_DIM_ALPHA);
    }
    if (viewRef.current.hoverId) {
      const highlighted = highlightSet();
      alpha *= highlighted.has(source) && highlighted.has(target) ? 1 : CLUSTER_LINK_DIM_ALPHA;
    }
    return alpha;
  }

  function hullTargetAlpha(topicId: string): number {
    const focused = focusedCluster();
    if (focused) {
      return focused === topicId ? 1 : CLUSTER_DIM_ALPHA;
    }
    if (viewRef.current.hoverId) {
      return highlightSet().has(topicId) ? 1 : CLUSTER_DIM_ALPHA;
    }
    return 1;
  }

  function syncPointerTopic() {
    const view = viewRef.current;
    if (dragRef.current) {
      return;
    }
    if (!view.pointerInside || view.pointerButtons !== 0) {
      if (!view.pointerInside) {
        view.pointerMode = null;
        view.pointerTopic = null;
        view.pointerKind = null;
        publishTopic(null);
      }
      return;
    }
    const nodes = dataRef.current.nodes;
    const hovered = view.hoverId ? nodes.find((node) => node.id === view.hoverId) : undefined;
    let next: PointerCluster;
    let kind: 'note' | 'topic' | 'hull' | 'empty';
    if (hovered?.kind === 'note') {
      next = pointerCluster({ kind: 'note', topicId: hovered.topicId ?? null });
      kind = 'note';
    } else if (hovered?.kind === 'topic') {
      next = pointerCluster({ kind: 'topic', topicId: hovered.id });
      kind = 'topic';
    } else if (view.pointerPoint) {
      const hullId = clusterAtPoint(view.pointerPoint.x, view.pointerPoint.y, hullsRef.current, hubsOf(nodes));
      next = hullId ? pointerCluster({ kind: 'hull', topicId: hullId }) : pointerCluster({ kind: 'empty' });
      kind = hullId ? 'hull' : 'empty';
    } else {
      next = pointerCluster({ kind: 'empty' });
      kind = 'empty';
    }
    if (view.pointerMode === next.mode && view.pointerTopic === next.topicId && view.pointerKind === kind) {
      return;
    }
    view.pointerMode = next.mode;
    view.pointerTopic = next.topicId;
    view.pointerKind = kind;
    publishTopic(next.topicId);
  }

  /** Moves the camera. The library's own animation cannot be stopped, so a drag would lose to it. */
  function fly(to: { x: number; y: number; scale: number }, duration: number) {
    cancelAnimationFrame(flightRef.current);
    flightRef.current = 0;
    const fg = fgRef.current;
    const from = fg?.centerAt();
    const fromScale = fg?.zoom();
    if (!fg || !from || typeof fromScale !== 'number') {
      return;
    }
    const start = performance.now();
    const step = (now: number) => {
      const t = duration > 0 ? Math.min(1, Math.max(0, (now - start) / duration)) : 1;
      const eased = 1 - (1 - t) ** 2;
      fg.centerAt(from.x + (to.x - from.x) * eased, from.y + (to.y - from.y) * eased, 0);
      fg.zoom(fromScale + (to.scale - fromScale) * eased, 0);
      flightRef.current = t < 1 ? requestAnimationFrame(step) : 0;
    };
    step(start);
  }

  /** The reader moved the map: stop following the layout and stop any camera move in progress. */
  function takeOver() {
    followRef.current = false;
    cancelAnimationFrame(flightRef.current);
    flightRef.current = 0;
  }

  useEffect(() => () => cancelAnimationFrame(flightRef.current), []);

  function frameFocused(topicId: string, duration: number) {
    const fg = fgRef.current;
    if (!fg) {
      return;
    }
    const viewport = sizeRef.current;
    const padding = clusterFramePadding(viewport.width, viewport.height);
    const hull = buildClusterHulls(dataRef.current.nodes.filter((node) => !motion.flying(node.id) && timelineShown(node))).get(topicId);
    if (hull) {
      const frame = frameCluster(hull, viewport, padding, { min: FOCUS_ZOOM_MIN, max: FOCUS_ZOOM_MAX });
      if (frame) {
        fly(frame, duration);
        return;
      }
    }
    fg.zoomToFit(duration, padding, (node: SimNode) => memberOfCluster(node, topicId));
  }
  frameFocusedRef.current = frameFocused;

  function fitAll(duration: number) {
    const fg = fgRef.current;
    if (!fg) {
      return;
    }
    const named = viewRef.current.layers.topics;
    const hulls = buildClusterHulls(dataRef.current.nodes.filter((node) => !motion.flying(node.id) && timelineShown(node)));
    const items = [...hulls].map(([topicId, hull]) => ({
      hull,
      labelWidth: named ? labelWidth(topicsById.get(topicId)?.name ?? '') : 0,
    }));
    const viewport = sizeRef.current;
    const frame = fitClusters(items, viewport, overlayInsets(viewport.width, compactRef.current), {
      min: FOCUS_ZOOM_MIN,
      max: FIT_ZOOM_MAX,
    });
    if (frame) {
      fly(frame, duration);
    }
  }
  fitAllRef.current = fitAll;

  /** Cluster names, painted after every node so nothing covers them. */
  function paintClusterLabels(context: CanvasRenderingContext2D, globalScale: number) {
    const view = viewRef.current;
    if (!view.layers.topics) {
      return;
    }
    const height = LABEL_HEIGHT / globalScale;
    for (const node of dataRef.current.nodes) {
      if (node.kind !== 'topic' || !timelineShown(node)) {
        continue;
      }
      const hull = hullsRef.current.get(node.id);
      const anchor = hull ? labelAnchor(hull) : null;
      if (!anchor) {
        continue;
      }
      const swatch = topicSwatch(node.color, view.theme);
      const width = labelWidth(node.label) / globalScale;
      const bodyAlpha = nodeAlpha(node);
      // A cluster outside the open one keeps a readable name on its outline.
      const outlined = view.focusedTopicId !== null && node.id !== view.focusedTopicId;
      context.save();
      context.globalAlpha = outlined ? Math.max(bodyAlpha, 0.8) : bodyAlpha;
      context.beginPath();
      context.roundRect(anchor.x - width / 2, anchor.y, width, height, 6 / globalScale);
      context.fillStyle = themeBackgrounds[view.theme].surface;
      context.fill();
      context.lineWidth = 1 / globalScale;
      context.strokeStyle = swatch.hullStroke;
      context.stroke();
      context.font = `600 ${LABEL_FONT_PX / globalScale}px Inter, sans-serif`;
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillStyle = swatch.label;
      context.fillText(truncate(node.label), anchor.x, anchor.y + height / 2 + 0.5 / globalScale);
      context.restore();
    }
  }

  function openMembrane(clientX: number, clientY: number) {
    if (dragRef.current) {
      return;
    }
    const fg = fgRef.current;
    const canvas = wrapRef.current?.querySelector('canvas');
    if (!fg || !canvas) {
      return;
    }
    const rect = canvas.getBoundingClientRect();
    const point = fg.screen2GraphCoords(clientX - rect.left, clientY - rect.top);
    const visible = dataRef.current.nodes.filter((node) => timelineShown(node) && nodeTargetAlpha(node) > 0.05);
    const id = membraneAtPoint(
      point.x,
      point.y,
      hullsRef.current,
      hubsOf(dataRef.current.nodes.filter((node) => timelineShown(node))),
      visible,
      zoomRef.current || 1,
      compactRef.current,
    );
    if (!id) {
      return;
    }
    onEnterClusterRef.current(id);
  }
  openMembraneRef.current = openMembrane;

  function rememberPointer(event: { clientX: number; clientY: number; buttons: number }) {
    viewRef.current.pointerInside = true;
    viewRef.current.pointerButtons = event.buttons;
    const fg = fgRef.current;
    const canvas = wrapRef.current?.querySelector('canvas');
    if (!fg || !canvas) {
      return;
    }
    const rect = canvas.getBoundingClientRect();
    viewRef.current.pointerPoint = fg.screen2GraphCoords(event.clientX - rect.left, event.clientY - rect.top);
  }

  function highlightSet(): Set<string> {
    const hoverId = viewRef.current.hoverId;
    const set = new Set<string>();
    if (!hoverId) {
      return set;
    }
    set.add(hoverId);
    for (const link of dataRef.current.links) {
      if (!linkVisible(link.kind, viewRef.current.layers)) {
        continue;
      }
      const source = endpointId(link.source);
      const target = endpointId(link.target);
      if (source === hoverId) {
        set.add(target);
      }
      if (target === hoverId) {
        set.add(source);
      }
    }
    return set;
  }

  function isMatch(node: SimNode): boolean {
    const view = viewRef.current;
    const queryText = view.query.trim().toLowerCase();
    const note = notesById.get(node.id);
    if (view.sources && node.kind === 'note' && note && !view.sources.includes(note.source)) {
      return false;
    }
    if (!queryText) {
      return true;
    }
    if (node.kind === 'topic') {
      return node.label.toLowerCase().includes(queryText);
    }
    if (!note) {
      return false;
    }
    return (
      note.title.toLowerCase().includes(queryText) ||
      note.people.some((person) => person.toLowerCase().includes(queryText)) ||
      note.tags.some((tag) => tag.toLowerCase().includes(queryText))
    );
  }

  function screenChip(node: SimNode, label: string) {
    const fg = fgRef.current;
    if (!fg || node.x == null || node.y == null) {
      return;
    }
    const point = fg.graph2ScreenCoords(node.x, node.y);
    setChip({ x: point.x, y: point.y - 36, label });
  }

  const background = theme === 'dark' ? '#191919' : '#ffffff';

  function publishMinimap() {
    const fg = fgRef.current;
    const center = fg?.centerAt() ?? null;
    const scale = fg?.zoom() ?? null;
    const camera =
      center &&
      typeof scale === 'number' &&
      scale > 0 &&
      Number.isFinite(center.x) &&
      Number.isFinite(center.y)
        ? { k: scale, x: center.x, y: center.y }
        : null;
    const colors = new Map<string, string>();
    for (const topic of topicsById.values()) {
      colors.set(topic.id, topicSwatch(topic.color, viewRef.current.theme).node);
    }
    minimapRef.current?.paint({
      hulls: hullsRef.current,
      nodes: dataRef.current.nodes.filter((node) => timelineShown(node)),
      colors,
      hubs: hubsOf(dataRef.current.nodes.filter((node) => timelineShown(node))),
      camera,
      viewport: sizeRef.current,
      background: themeBackgrounds[viewRef.current.theme].surface,
      focusedId: viewRef.current.focusedTopicId,
    });
  }

  function focusFromMinimap(id: string) {
    const duration = focusMoveDuration(prefersReducedMotion());
    if (focusedTopicPropRef.current === id) {
      frameFocusedRef.current(id, duration);
      return;
    }
    onEnterClusterRef.current(id);
  }

  function zoomFromMinimap(deltaY: number) {
    const fg = fgRef.current;
    if (!fg || !Number.isFinite(deltaY)) {
      return;
    }
    const scale = fg.zoom();
    if (typeof scale !== 'number' || !(scale > 0)) {
      return;
    }
    takeOver();
    const next = Math.min(FOCUS_ZOOM_MAX, Math.max(FOCUS_ZOOM_MIN, scale * Math.exp(-deltaY * 0.0016)));
    fg.zoom(next, 0);
  }

  return (
    <div className="relative h-full w-full">
    <div
      ref={wrapRef}
      id="atlas-graph"
      data-active-topic={activeTopicId ?? ''}
      data-focused-topic={focusedTopicId ?? ''}
      data-graph-settled={settled ? 'true' : 'false'}
      data-timeline-count={timelineVisibleIds ? timelineVisibleIds.size : notes.length}
      data-hubs={hubMarker}
      data-notes={noteMarker}
      className="relative h-full w-full touch-none overflow-hidden"
      onPointerMove={rememberPointer}
      onPointerDown={(event) => {
        takeOver();
        rememberPointer(event);
      }}
      onWheelCapture={takeOver}
      onPointerUp={(event) => {
        rememberPointer(event);
        if (event.pointerType === 'mouse') {
          return;
        }
        const now = performance.now();
        const prev = lastTap.current;
        const here = { t: now, x: event.clientX, y: event.clientY };
        lastTap.current = here;
        if (!prev || now - prev.t > 350 || Math.hypot(here.x - prev.x, here.y - prev.y) > 30) {
          return;
        }
        openMembrane(event.clientX, event.clientY);
      }}
      onPointerLeave={(event) => {
        const next = event.relatedTarget;
        if (next instanceof Node && event.currentTarget.contains(next)) {
          return;
        }
        viewRef.current.pointerInside = false;
        viewRef.current.pointerPoint = null;
        viewRef.current.pointerButtons = 0;
        viewRef.current.pointerMode = null;
        viewRef.current.pointerTopic = null;
        viewRef.current.pointerKind = null;
        viewRef.current.hoverId = null;
        publishTopic(null);
        setTooltip(null);
      }}
    >
      <AtlasGraph
        ref={fgRef}
        graphData={graphData}
        width={size.width}
        height={size.height}
        backgroundColor={background}
        cooldownTicks={180}
        warmupTicks={40}
        d3AlphaDecay={0.028}
        d3VelocityDecay={0.35}
        minZoom={FOCUS_ZOOM_MIN}
        maxZoom={FOCUS_ZOOM_MAX}
        autoPauseRedraw={false}
        enableNodeDrag
        showPointerCursor
        nodeCanvasObjectMode={() => 'replace'}
        nodeCanvasObject={(raw: SimNode, context: CanvasRenderingContext2D, globalScale: number) => {
          const node = raw;
          if (node.x == null || node.y == null) {
            return;
          }
          if (node.kind === 'topic' && !viewRef.current.layers.topics) {
            return;
          }
          if (!timelineShown(node)) {
            return;
          }
          const swatch = topicSwatch(node.color, viewRef.current.theme);
          const selected = node.id === viewRef.current.selectedId;
          const hovered = node.id === viewRef.current.hoverId;
          const lift = motion.lift(node.id);
          const grown =
            node.kind === 'topic'
              ? topicPaintRadius(node)
              : node.radius;
          const appear = appearOf(node.id);
          const radius = grown * (0.42 + 0.58 * appear) * (1 + 0.14 * lift);
          const bodyAlpha = nodeAlpha(node);
          // A hub outside the open cluster keeps its name and loses the disk,
          // so the colored rim is what you see.
          const ghostHub =
            node.kind === 'topic' &&
            viewRef.current.focusedTopicId !== null &&
            node.id !== viewRef.current.focusedTopicId &&
            bodyAlpha > 0 &&
            bodyAlpha <= OUTLINE_HUB_ALPHA + 0.02;
          context.save();
          context.globalAlpha = ghostHub ? bodyAlpha * 0.35 : bodyAlpha;
          if (lift > 0.02) {
            context.beginPath();
            context.arc(node.x, node.y, radius + 3.5 / globalScale, 0, Math.PI * 2);
            context.strokeStyle = `rgba(35, 131, 226, ${0.55 * lift})`;
            context.lineWidth = 2 / globalScale;
            context.stroke();
          }
          context.beginPath();
          context.arc(node.x, node.y, radius, 0, Math.PI * 2);
          context.fillStyle = swatch.node;
          context.fill();
          if (node.kind === 'note' && node.lowConfidence) {
            context.beginPath();
            context.arc(node.x, node.y, radius + 5 / globalScale, 0, Math.PI * 2);
            context.setLineDash([2.2 / globalScale, 1.6 / globalScale]);
            context.strokeStyle = swatch.label;
            context.lineWidth = 1.15 / globalScale;
            context.stroke();
            context.setLineDash([]);
          }
          if (selected || hovered) {
            context.beginPath();
            context.arc(node.x, node.y, radius + 2.5 / globalScale, 0, Math.PI * 2);
            context.strokeStyle = ACCENT;
            context.lineWidth = 1.5 / globalScale;
            context.stroke();
          }
          if ((node.pinned || node.fx != null) && !motion.flying(node.id)) {
            context.beginPath();
            context.arc(node.x + radius * 0.7, node.y - radius * 0.75, 2.2 / globalScale, 0, Math.PI * 2);
            context.fillStyle = swatch.label;
            context.fill();
          }
          // Cluster names are painted last, in paintClusterLabels.
          if (node.kind === 'note' && (globalScale > 1.3 || selected || hovered)) {
            const labelY = node.y + radius + 4 / globalScale;
            context.font = `400 ${10 / globalScale}px Inter, sans-serif`;
            context.textAlign = 'center';
            context.textBaseline = 'top';
            context.lineWidth = 3 / globalScale;
            context.strokeStyle = background;
            context.strokeText(truncate(node.label), node.x, labelY);
            context.fillStyle = swatch.label;
            context.fillText(truncate(node.label), node.x, labelY);
          }
          context.restore();
        }}
        nodePointerAreaPaint={(
          raw: SimNode,
          color: string,
          context: CanvasRenderingContext2D,
          globalScale = 1,
        ) => {
          const node = raw;
          if (node.x == null || node.y == null) {
            return;
          }
          if (revealOf(node.id) <= 0) {
            return;
          }
          if (!timelineShown(node)) {
            return;
          }
          if (nodeTargetAlpha(node) <= 0.02) {
            return;
          }
          if (node.kind === 'topic' && !viewRef.current.layers.topics) {
            return;
          }
          // On a phone the painted dot is a few pixels. A finger needs a wider grab.
          // zoomRef is the canvas scale; the shadow context is already scaled by it.
          const scale = Math.max(zoomRef.current || globalScale || 1, 0.2);
          const minRadius = compactRef.current ? 26 / scale : 8;
          context.fillStyle = color;
          context.beginPath();
          context.arc(node.x, node.y, Math.max(node.radius, minRadius), 0, Math.PI * 2);
          context.fill();
        }}
        linkVisibility={(raw: SimLink) => {
          if (!linkVisible(raw.kind, viewRef.current.layers)) {
            return false;
          }
          const source = endpointId(raw.source);
          const target = endpointId(raw.target);
          if (Math.min(revealOf(source), revealOf(target)) <= 0) {
            return false;
          }
          const sourceNode = nodeById(source);
          const targetNode = nodeById(target);
          if ((sourceNode && !timelineShown(sourceNode)) || (targetNode && !timelineShown(targetNode))) {
            return false;
          }
          if (raw.kind === 'belongs') {
            if (motion.flying(source) || motion.flying(target)) {
              return false;
            }
          }
          return true;
        }}
        linkColor={(raw: SimLink) => {
          const shown = fade.links.get(raw.id);
          return edgeColor(raw.kind, viewRef.current.theme, shown ?? linkTargetAlpha(raw));
        }}
        linkWidth={(raw: SimLink) => {
          const link = raw;
          if (link.kind === 'link') {
            return 0.9;
          }
          if (link.kind === 'belongs' && link.weight !== 1) {
            return 0.6;
          }
          return 0.75;
        }}
        linkLineDash={(raw: SimLink) => {
          const kind = raw.kind;
          if (kind === 'similar') {
            return [4, 3];
          }
          if (kind === 'tag' || kind === 'person') {
            return [1, 2.5];
          }
          return null;
        }}
        onZoom={(transform: { k: number; x?: number; y?: number }) => {
          zoomRef.current = transform.k;
          const wrap = wrapRef.current;
          if (!wrap) {
            return;
          }
          wrap.setAttribute('data-zoom', transform.k.toFixed(3));
          if (typeof transform.x === 'number' && typeof transform.y === 'number') {
            wrap.setAttribute('data-center', `${transform.x.toFixed(1)},${transform.y.toFixed(1)}`);
          }
        }}
        onEngineTick={() => {
          remember(dataRef.current.nodes);
          if (followRef.current) {
            fitAll(0);
          }
        }}
        onEngineStop={() => {
          if (fittedRef.current) {
            return;
          }
          fittedRef.current = true;
          const settledGraph = fgRef.current;
          if (settledGraph) {
            const topic = focusedTopicPropRef.current;
            if (topic) {
              frameFocusedRef.current(topic, focusMoveDuration(prefersReducedMotion()));
            } else if (followRef.current) {
              fitAll(0);
            }
          }
          followRef.current = false;
          settleTimer.current = window.setTimeout(() => {
            settleTimer.current = null;
            const fg = fgRef.current;
            const parts: string[] = [];
            const notesOnScreen: string[] = [];
            if (fg) {
              for (const node of dataRef.current.nodes) {
                if (node.x == null || node.y == null) {
                  continue;
                }
                const point = fg.graph2ScreenCoords(node.x, node.y);
                const x = Math.round(point.x);
                const y = Math.round(point.y);
                if (node.kind === 'topic') {
                  parts.push(`${node.id}:${x}:${y}`);
                } else {
                  notesOnScreen.push(`${node.id}:${x}:${y}:${node.topicId ?? ''}`);
                }
              }
            }
            setHubMarker(parts.join(','));
            setNoteMarker(notesOnScreen.join(','));
            setSettled(true);
          }, 700);
        }}
        onRenderFramePre={(context: CanvasRenderingContext2D, globalScale: number) => {
          const nodes = dataRef.current.nodes;
          const links = dataRef.current.links;
          const reduced = prefersReducedMotion();
          const dt = motion.advance(performance.now());
          motion.step(nodes, dt, reduced);
          remember(nodes);
          const resting = nodes.filter((node) => !motion.flying(node.id) && timelineShown(node));
          const hulls = buildClusterHulls(resting);
          hullsRef.current = motion.outlines(hulls, dt, reduced || dragRef.current);
          syncPointerTopic();
          for (const node of nodes) {
            fade.nodes.step(node.id, nodeTargetAlpha(node), dt, reduced);
          }
          for (const link of links) {
            fade.links.step(link.id, linkTargetAlpha(link), dt, reduced);
          }
          const lockedId = viewRef.current.focusedTopicId;
          for (const topicId of hullsRef.current.keys()) {
            const hot =
              viewRef.current.pointerKind === 'hull' &&
              viewRef.current.pointerTopic === topicId &&
              !dragRef.current;
            const layers = lockedHullLayers(lockedId, topicId, hot);
            fade.hulls.step(topicId, layers ? layers.fill : hullTargetAlpha(topicId), dt, reduced);
            fade.rims.step(topicId, layers ? layers.rim : 0, dt, reduced);
            const emphasisTarget = lockedId
              ? hot && lockedId !== topicId
                ? 1
                : 0
              : focusedCluster() === topicId
                ? 1
                : 0;
            fade.emphasis.step(topicId, emphasisTarget, dt, reduced);
          }
          publishMinimap();
          if (!viewRef.current.layers.topics) {
            return;
          }
          const ordered = [...hullsRef.current.entries()].sort((a, b) => {
            if (a[0] === lockedId) {
              return 1;
            }
            if (b[0] === lockedId) {
              return -1;
            }
            return 0;
          });
          for (const [topicId, hull] of ordered) {
            const topic = topicsById.get(topicId);
            if (!topic) {
              continue;
            }
            const swatch = topicSwatch(topic.color, viewRef.current.theme);
            const glow = viewRef.current.dropId === topicId;
            const emphasis = fade.emphasis.get(topicId) ?? 0;
            const fillA = fade.hulls.get(topicId) ?? 1;
            const rimA = fade.rims.get(topicId) ?? 0;
            const seed = topicId.split('').reduce((hash, char) => hash + char.charCodeAt(0), 0) / 40;
            const time = performance.now() / 1000;
            try {
              if (fillA > 0.02) {
                context.save();
                try {
                  context.globalAlpha = fillA;
                  drawBubbleHull(
                    context,
                    hull,
                    time,
                    seed,
                    swatch.hull,
                    glow || emphasis > 0.45 ? swatch.node : swatch.hullStroke,
                    (glow ? 2.4 : 1 + 1.7 * emphasis) / globalScale,
                    reduced,
                  );
                } finally {
                  context.restore();
                }
              }
              if (rimA > 0.02) {
                const membrane = reduced ? hull : bubbleMembrane(hull, time, seed);
                const width = (1.25 + 0.75 * emphasis) / globalScale;
                context.save();
                try {
                  context.globalAlpha = rimA * 0.28;
                  drawSmoothHull(context, membrane, 'rgba(0,0,0,0)', swatch.node, width * 2.6);
                  context.globalAlpha = rimA;
                  drawSmoothHull(context, membrane, 'rgba(0,0,0,0)', swatch.node, width);
                } finally {
                  context.restore();
                }
              }
            } catch {
              // A paint error must not stop the canvas loop.
            }
          }
        }}
        onRenderFramePost={(context: CanvasRenderingContext2D, globalScale: number) => {
          paintMergeBubbles(context, dataRef.current.nodes, prefersReducedMotion());
          paintClusterLabels(context, globalScale);
        }}
        onNodeHover={(raw: SimNode | null) => {
          const node = raw as SimNode | null;
          viewRef.current.hoverId = node?.id ?? null;
          if (!node || node.x == null || node.y == null || !fgRef.current) {
            setTooltip(null);
            return;
          }
          const point = fgRef.current.graph2ScreenCoords(node.x, node.y);
          if (node.kind === 'topic') {
            const topic = topicsById.get(node.id);
            setTooltip({
              x: point.x,
              y: point.y,
              title: node.label,
              meta: topic?.description ?? 'Topic',
            });
            return;
          }
          const note = notesById.get(node.id);
          const topic = node.topicId ? topicsById.get(node.topicId) : undefined;
          const date = note ? new Date(note.updatedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }) : '';
          setTooltip({
            x: point.x,
            y: point.y,
            title: node.label,
            meta: [note?.source.replace('-', ' '), date, topic?.name].filter(Boolean).join(' · '),
          });
        }}
        onNodeClick={(raw: SimNode, event: MouseEvent) => {
          const node = raw;
          if (event.detail >= 2) {
            motion.cancel(node.id);
            node.fx = undefined;
            node.fy = undefined;
            node.pinned = false;
            onUnpinned(node.id);
            fgRef.current?.d3ReheatSimulation();
            return;
          }
          onSelect(node.id);
        }}
        onBackgroundClick={() => {
          onSelect(null);
        }}
        onNodeDrag={(raw: SimNode) => {
          const node = raw;
          dragRef.current = true;
          viewRef.current.pointerMode = null;
          viewRef.current.pointerTopic = null;
          publishTopic(null);
          motion.cancel(node.id);
          setTooltip(null);
          if (node.x == null || node.y == null) {
            return;
          }
          const nodes = dataRef.current.nodes;
          const hulls = buildClusterHulls(nodes.filter((item) => !motion.flying(item.id) && timelineShown(item)));
          const hubs = hubsOf(nodes);
          const zoom = zoomRef.current || 1;
          if (node.kind === 'note') {
            const target = findNoteDropTarget(node.x, node.y, zoom, node.topicId, hulls, hubs);
            viewRef.current.dropId = target;
            if (target) {
              screenChip(node, `Move to ‘${topicsById.get(target)?.name ?? 'topic'}’`);
            } else {
              setChip(null);
            }
            return;
          }
          if (node.id === inboxId) {
            viewRef.current.dropId = null;
            setChip(null);
            return;
          }
          const target = findHubDropTarget(node.x, node.y, zoom, node.id, hubs);
          viewRef.current.dropId = target;
          if (target) {
            screenChip(node, `Merge into ‘${topicsById.get(target)?.name ?? 'topic'}’`);
          } else {
            setChip(null);
          }
        }}
        onNodeDragEnd={(raw: SimNode) => {
          const node = raw;
          dragRef.current = false;
          const target = viewRef.current.dropId;
          viewRef.current.dropId = null;
          setChip(null);
          if (node.x == null || node.y == null) {
            return;
          }
          remember([node]);
          if (node.kind === 'note' && target && target !== node.topicId) {
            node.fx = undefined;
            node.fy = undefined;
            node.pinned = false;
            node.topicId = target;
            onMoved(node.id, target);
            fgRef.current?.d3ReheatSimulation();
            return;
          }
          if (node.kind === 'topic' && target) {
            node.fx = undefined;
            node.fy = undefined;
            onMerged(node.id, target);
            fgRef.current?.d3ReheatSimulation();
            return;
          }
          node.fx = node.x;
          node.fy = node.y;
          node.pinned = true;
          onPinned(node.id, node.x, node.y);
        }}
      />
      {chip ? (
        <div
          className="pointer-events-none absolute z-20 -translate-x-1/2 rounded-md border border-border bg-elevated px-2 py-1 text-[12px] font-medium text-foreground shadow-sm"
          style={{ left: chip.x, top: chip.y }}
        >
          {chip.label}
        </div>
      ) : null}
      {tooltip && !chip ? (
        <div
          className="pointer-events-none absolute z-20 max-w-56 -translate-x-1/2 -translate-y-full rounded-md border border-border bg-elevated px-2 py-1.5 text-left shadow-sm"
          style={{ left: tooltip.x, top: tooltip.y - 10 }}
        >
          <p className="truncate text-[12px] font-medium text-foreground">{tooltip.title}</p>
          <p className="truncate text-[11px] text-muted">{tooltip.meta}</p>
        </div>
      ) : null}
    </div>
      <Minimap
        ref={minimapRef}
        onPan={(x, y) => {
          takeOver();
          fgRef.current?.centerAt(x, y, 0);
        }}
        onZoomBy={zoomFromMinimap}
        onFocusCluster={focusFromMinimap}
      />
    </div>
  );
});
