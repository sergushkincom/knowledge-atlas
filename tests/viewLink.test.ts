import { describe, expect, it } from 'vitest';
import { readSharedView, viewShareHref, type ViewState } from '@/lib/viewLink';

const state: ViewState = {
  view: 'graph',
  layers: { topics: true, links: true, similarity: false, tags: false, people: false },
  topicId: null,
  shown: null,
};
const search = (next: Partial<ViewState>, href = 'https://atlas.test/') =>
  new URL(viewShareHref(href, { ...state, ...next })).search;

describe('share link', () => {
  it('reads back the view it was made from', () => {
    const layers = { ...state.layers, links: false, similarity: true };
    expect(readSharedView(search({ layers, topicId: 'topic-german', shown: 48 }))).toEqual({
      view: null,
      layers,
      topicId: 'topic-german',
      shown: 48,
    });
    expect(readSharedView(search({ view: 'folder' }))?.view).toBe('folder');
  });

  it('keeps the open note and replaces an older view', () => {
    const params = new URLSearchParams(search({}, 'https://atlas.test/?note=note-a&shown=3&view=list'));
    expect(params.get('note')).toBe('note-a');
    expect(params.has('shown')).toBe(false);
    expect(params.has('view')).toBe(false);
  });

  it('can share a map with every layer off', () => {
    const off = { topics: false, links: false, similarity: false, tags: false, people: false };
    expect(readSharedView(search({ layers: off }))?.layers).toEqual(off);
  });

  it('ignores an address without a view, and parts that do not parse', () => {
    expect(readSharedView('?note=note-a')).toBeNull();
    expect(readSharedView('?view=board&layers=topics.magic&shown=-4')).toEqual({
      view: null,
      layers: null,
      topicId: null,
      shown: null,
    });
  });
});
