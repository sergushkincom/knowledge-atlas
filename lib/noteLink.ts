import type { Note } from '@/lib/types';

export const NOTE_PARAM = 'note';

/** A URL slug for a title. Empty when the title has no letters or digits. */
export function noteSlug(title: string): string {
  return title
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

/**
 * A `note` query matches a note id, or a single note whose title slugs to the
 * same value. An unknown id, an empty slug, or two notes with one slug match nothing.
 */
export function findNoteByParam(notes: readonly Note[], param: string): Note | null {
  const trimmed = param.trim();
  if (!trimmed) {
    return null;
  }
  const byId = notes.find((note) => note.id === trimmed);
  if (byId) {
    return byId;
  }
  const slug = noteSlug(trimmed);
  if (!slug) {
    return null;
  }
  let found: Note | null = null;
  for (const note of notes) {
    const titleSlug = noteSlug(note.title);
    if (!titleSlug || titleSlug !== slug) {
      continue;
    }
    if (found) {
      return null;
    }
    found = note;
  }
  return found;
}

export function readNoteParam(search: string): string | null {
  const value = new URLSearchParams(search).get(NOTE_PARAM);
  if (!value) {
    return null;
  }
  const trimmed = value.trim();
  return trimmed || null;
}

/** Absolute address that opens this note. The query value is the note id. */
export function noteShareHref(href: string, noteId: string): string {
  const url = new URL(href);
  url.searchParams.set(NOTE_PARAM, noteId);
  return url.toString();
}

/**
 * Write or clear `?note=` on the current history entry.
 * The existing history state is passed through. Next.js treats a state that
 * already carries its own marker as a native replace, so the query changes
 * without a route change.
 */
export function replaceNoteParam(noteId: string | null): void {
  if (typeof window === 'undefined') {
    return;
  }
  const url = new URL(window.location.href);
  if (noteId) {
    url.searchParams.set(NOTE_PARAM, noteId);
  } else {
    url.searchParams.delete(NOTE_PARAM);
  }
  const next = `${url.pathname}${url.search}${url.hash}`;
  const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  if (next === current) {
    return;
  }
  window.history.replaceState(window.history.state, '', next);
}
