import type { LayerVisibility } from '@/lib/types';

/**
 * The Share link. It carries what is on screen: the view, the layers, the open
 * cluster and the timeline. Notes, topics and corrections stay in the browser.
 */
export const VIEW_PARAMS = { view: 'view', layers: 'layers', topic: 'topic', shown: 'shown' } as const;

const VIEWS = ['graph', 'list', 'folder'] as const;
export type SharedViewName = (typeof VIEWS)[number];

const LAYER_KEYS = ['topics', 'links', 'similarity', 'tags', 'people'] as const satisfies readonly (keyof LayerVisibility)[];

export interface ViewState {
  view: SharedViewName;
  layers: LayerVisibility;
  topicId: string | null;
  /** Notes on the map at this point of the timeline. Null is the whole history. */
  shown: number | null;
}

export interface SharedView {
  view: SharedViewName | null;
  layers: LayerVisibility | null;
  topicId: string | null;
  shown: number | null;
}

/** The layers are always written, because the reader may have saved other ones. */
export function viewShareHref(href: string, state: ViewState): string {
  const url = clearedViewUrl(href);
  const params = url.searchParams;
  if (state.view !== 'graph') {
    params.set(VIEW_PARAMS.view, state.view);
  }
  params.set(VIEW_PARAMS.layers, LAYER_KEYS.filter((key) => state.layers[key]).join('.') || 'none');
  if (state.topicId) {
    params.set(VIEW_PARAMS.topic, state.topicId);
  }
  if (state.shown !== null) {
    params.set(VIEW_PARAMS.shown, String(state.shown));
  }
  return url.toString();
}

function readLayers(value: string | null): LayerVisibility | null {
  if (!value) {
    return null;
  }
  const on = value === 'none' ? [] : value.split('.');
  if (on.some((key) => !(LAYER_KEYS as readonly string[]).includes(key))) {
    return null;
  }
  return {
    topics: on.includes('topics'),
    links: on.includes('links'),
    similarity: on.includes('similarity'),
    tags: on.includes('tags'),
    people: on.includes('people'),
  };
}

/** Null when the address carries no view. A part that does not parse is left out. */
export function readSharedView(search: string): SharedView | null {
  const params = new URLSearchParams(search);
  if (!Object.values(VIEW_PARAMS).some((name) => params.has(name))) {
    return null;
  }
  const shown = params.get(VIEW_PARAMS.shown) ?? '';
  return {
    view: VIEWS.find((view) => view === params.get(VIEW_PARAMS.view)) ?? null,
    layers: readLayers(params.get(VIEW_PARAMS.layers)),
    topicId: params.get(VIEW_PARAMS.topic),
    shown: /^\d{1,6}$/.test(shown) ? Number(shown) : null,
  };
}

function clearedViewUrl(href: string): URL {
  const url = new URL(href);
  for (const name of Object.values(VIEW_PARAMS)) {
    url.searchParams.delete(name);
  }
  return url;
}

/** Once the view is on screen the address drops it, so it never describes a view that has changed since. */
export function clearViewParams(): void {
  const next = clearedViewUrl(window.location.href);
  if (next.href !== window.location.href) {
    window.history.replaceState(window.history.state, '', `${next.pathname}${next.search}${next.hash}`);
  }
}
