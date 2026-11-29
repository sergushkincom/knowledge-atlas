import { afterEach, describe, expect, it, vi } from 'vitest';
import { notes } from '@/data/seed';
import { findNoteByParam, noteShareHref, noteSlug, readNoteParam, replaceNoteParam } from '@/lib/noteLink';
import type { Note } from '@/lib/types';

function note(id: string, title: string): Note {
  return {
    id,
    title,
    source: 'docs',
    createdAt: '2026-03-12T12:00:00.000Z',
    updatedAt: '2026-03-12T12:00:00.000Z',
    excerpt: '',
    content: '',
    people: [],
    tags: [],
    links: [],
    notionUrl: 'https://example.com/note',
  };
}

describe('note links', () => {
  it('slugs a title and drops marks', () => {
    expect(noteSlug('Hiring sync')).toBe('hiring-sync');
    expect(noteSlug('Gespräch mit Lena')).toBe('gesprach-mit-lena');
    expect(noteSlug('Еженедельный синк 18.02')).toBe('18-02');
    expect(noteSlug('…')).toBe('');
  });

  it('opens a note by id or by a unique title slug', () => {
    const pile = [note('note-hiring-sync', 'Hiring sync'), note('note-other', 'Other note')];
    expect(findNoteByParam(pile, 'note-hiring-sync')?.title).toBe('Hiring sync');
    expect(findNoteByParam(pile, '  hiring-sync  ')?.id).toBe('note-hiring-sync');
    expect(findNoteByParam(pile, 'Hiring Sync')?.id).toBe('note-hiring-sync');
  });

  it('ignores an unknown id, an empty slug, and a slug shared by two notes', () => {
    const pile = [note('note-a', 'Same title'), note('note-b', 'Same title')];
    expect(findNoteByParam(pile, 'note-missing')).toBeNull();
    expect(findNoteByParam(pile, '!!!')).toBeNull();
    expect(findNoteByParam(pile, 'same-title')).toBeNull();
    expect(findNoteByParam(pile, '')).toBeNull();
  });

  it('prefers the id when it collides with another note’s slug', () => {
    const pile = [note('hiring-sync', 'Something else'), note('note-hiring-sync', 'Hiring sync')];
    expect(findNoteByParam(pile, 'hiring-sync')?.id).toBe('hiring-sync');
  });

  it('resolves the demo hiring note by id and by slug', () => {
    expect(findNoteByParam(notes, 'note-hiring-sync')?.title).toBe('Hiring sync');
    expect(findNoteByParam(notes, 'hiring-sync')?.id).toBe('note-hiring-sync');
    expect(findNoteByParam(notes, 'note-not-a-real-note')).toBeNull();
  });

  it('reads the note query and builds a share address with the id', () => {
    expect(readNoteParam('?note=note-hiring-sync')).toBe('note-hiring-sync');
    expect(readNoteParam('?view=list')).toBeNull();
    expect(readNoteParam('?note=%20')).toBeNull();
    const href = noteShareHref('https://atlas.example/?view=list#map', 'note-hiring-sync');
    expect(href).toBe('https://atlas.example/?view=list&note=note-hiring-sync#map');
  });

  it('writes the note query with replaceState and clears it again', () => {
    replaceNoteParam('note-hiring-sync');

    let href = 'https://atlas.example/notes?other=1#map';
    const replaceState = vi.fn((_data: unknown, _title: string, next: string) => {
      href = new URL(next, href).toString();
    });
    const location = {
      get href() {
        return href;
      },
      get pathname() {
        return new URL(href).pathname;
      },
      get search() {
        return new URL(href).search;
      },
      get hash() {
        return new URL(href).hash;
      },
    };
    vi.stubGlobal('window', { location, history: { state: { marker: 1 }, replaceState } });

    replaceNoteParam('note-hiring-sync');
    expect(replaceState).toHaveBeenCalledWith(
      { marker: 1 },
      '',
      '/notes?other=1&note=note-hiring-sync#map',
    );

    replaceNoteParam('note-hiring-sync');
    expect(replaceState).toHaveBeenCalledTimes(1);

    replaceNoteParam(null);
    expect(replaceState).toHaveBeenLastCalledWith({ marker: 1 }, '', '/notes?other=1#map');
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});
