import { describe, expect, it } from 'vitest';
import { compareNotes, sortNotes, type SortableNote } from '@/lib/noteSort';
import type { Assignment, Note } from '@/lib/types';

function note(overrides: Partial<Note> & Pick<Note, 'id' | 'title'>): Note {
  return {
    source: 'docs',
    createdAt: '2026-03-12T12:00:00.000Z',
    updatedAt: '2026-03-12T12:00:00.000Z',
    excerpt: '',
    content: '',
    people: [],
    tags: [],
    links: [],
    notionUrl: 'https://www.notion.so/knowledge-atlas/note',
    ...overrides,
  };
}

function assignment(noteId: string, confidence: number): Assignment {
  return {
    noteId,
    topicId: 'topic-meetings',
    secondaryTopicIds: [],
    confidence,
    reason: 'Guess.',
    origin: 'ai',
    locked: false,
  };
}

function row(id: string, title: string, updatedAt: string, confidence?: number): SortableNote {
  return {
    note: note({ id, title, updatedAt }),
    assignment: confidence === undefined ? undefined : assignment(id, confidence),
  };
}

describe('sortNotes', () => {
  const older = row('old', 'Zebra', '2026-03-01T12:00:00.000Z', 0.9);
  const newer = row('new', 'Alpha', '2026-04-01T12:00:00.000Z', 0.8);
  const unsure = row('low', 'Middle', '2026-03-15T12:00:00.000Z', 0.33);
  const missing = row('gap', 'Bare', '2026-03-10T12:00:00.000Z');

  it('keeps newest first for date', () => {
    expect(sortNotes([older, unsure, newer], 'date').map((item) => item.note.id)).toEqual([
      'new',
      'low',
      'old',
    ]);
  });

  it('orders by title for name', () => {
    expect(sortNotes([older, unsure, newer], 'name').map((item) => item.note.title)).toEqual([
      'Alpha',
      'Middle',
      'Zebra',
    ]);
  });

  it('puts the lowest confidence first, and a missing assignment before those', () => {
    expect(sortNotes([older, newer, unsure, missing], 'doubtful').map((item) => item.note.id)).toEqual([
      'gap',
      'low',
      'new',
      'old',
    ]);
  });

  it('breaks confidence ties by title, then id', () => {
    const left = row('b', 'Same', '2026-03-12T12:00:00.000Z', 0.4);
    const right = row('a', 'Same', '2026-03-12T12:00:00.000Z', 0.4);
    expect(compareNotes(left, right, 'doubtful')).toBeGreaterThan(0);
    expect(sortNotes([left, right], 'doubtful').map((item) => item.note.id)).toEqual(['a', 'b']);
  });

  it('keeps the original order when two notes share a date', () => {
    const left = row('b', 'Later id', '2026-03-12T12:00:00.000Z', 0.9);
    const right = row('a', 'Earlier id', '2026-03-12T12:00:00.000Z', 0.8);
    expect(sortNotes([left, right], 'date').map((item) => item.note.id)).toEqual(['b', 'a']);
  });
});
