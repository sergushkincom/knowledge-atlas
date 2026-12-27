import type { Assignment, Note } from '@/lib/types';

export const NOTE_SORTS = ['date', 'name', 'doubtful'] as const;
export type NoteSort = (typeof NOTE_SORTS)[number];

export const NOTE_SORT_LABELS: Record<NoteSort, string> = {
  date: 'Date',
  name: 'Name',
  doubtful: 'Doubtful first',
};

export interface SortableNote {
  note: Note;
  assignment?: Assignment;
}

function confidenceOf(row: SortableNote): number {
  return row.assignment?.confidence ?? 0;
}

function byTitle(left: SortableNote, right: SortableNote): number {
  return left.note.title.localeCompare(right.note.title) || left.note.id.localeCompare(right.note.id);
}

/** Newest first, matching the old List and Folder order. Equal dates keep their place. */
function byDate(left: SortableNote, right: SortableNote): number {
  return right.note.updatedAt.localeCompare(left.note.updatedAt);
}

/**
 * Lowest assignment confidence first. That score is the doubt signal already
 * stored on each placement; notes under 60% are the ones the map marks.
 * A missing assignment counts as 0, the same as a note that landed in Unsorted.
 */
function byDoubt(left: SortableNote, right: SortableNote): number {
  return confidenceOf(left) - confidenceOf(right) || byTitle(left, right);
}

export function compareNotes(left: SortableNote, right: SortableNote, sort: NoteSort): number {
  if (sort === 'name') {
    return byTitle(left, right);
  }
  if (sort === 'doubtful') {
    return byDoubt(left, right);
  }
  return byDate(left, right);
}

export function sortNotes<T extends SortableNote>(rows: readonly T[], sort: NoteSort): T[] {
  return [...rows].sort((left, right) => compareNotes(left, right, sort));
}
