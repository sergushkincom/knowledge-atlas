/**
 * Timeline of the knowledge base. Notes appear in creation order as the
 * scrubber moves, so a cluster grows when its notes arrive.
 */

export interface TimelineNote {
  id: string;
  createdAt: string;
}

export interface TimelineAssignment {
  noteId: string;
  topicId: string;
}

export interface TimelineMark {
  id: string;
  createdAt: string;
  /** 0 at the first note, 1 at the last. */
  at: number;
  topicId: string | null;
}

export interface TimelineModel {
  marks: TimelineMark[];
  startAt: string | null;
  endAt: string | null;
}

export interface TimelineSnapshot {
  progress: number;
  visibleCount: number;
  visibleIds: Set<string>;
  currentAt: string | null;
  countsByTopic: Map<string, number>;
}

/** How long Play takes to walk the whole history. */
export const TIMELINE_PLAY_MS = 14_000;

/** Fade and merge of a note that just arrived. */
export const TIMELINE_APPEAR_MS = 560;

const dateFormat = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

export function clampProgress(value: number): number {
  if (!Number.isFinite(value)) {
    return 1;
  }
  return Math.min(1, Math.max(0, value));
}

export function formatTimelineDate(iso: string | null): string {
  if (!iso) {
    return '';
  }
  const time = Date.parse(iso);
  if (!Number.isFinite(time)) {
    return '';
  }
  return dateFormat.format(new Date(time));
}

function createdMs(note: TimelineNote): number {
  const time = Date.parse(note.createdAt);
  return Number.isFinite(time) ? time : 0;
}

/** Oldest first. Same timestamp keeps a stable id order so ties still appear one by one. */
export function orderNotesByCreated(notes: readonly TimelineNote[]): TimelineNote[] {
  return [...notes].sort((left, right) => {
    const delta = createdMs(left) - createdMs(right);
    if (delta !== 0) {
      return delta;
    }
    return left.id.localeCompare(right.id);
  });
}

export function buildTimeline(
  notes: readonly TimelineNote[],
  assignments: readonly TimelineAssignment[],
): TimelineModel {
  const topicOf = new Map(assignments.map((item) => [item.noteId, item.topicId]));
  const ordered = orderNotesByCreated(notes);
  const last = Math.max(ordered.length - 1, 1);
  const marks: TimelineMark[] = ordered.map((note, index) => ({
    id: note.id,
    createdAt: note.createdAt,
    at: ordered.length <= 1 ? 1 : index / last,
    topicId: topicOf.get(note.id) ?? null,
  }));
  return {
    marks,
    startAt: marks[0]?.createdAt ?? null,
    endAt: marks[marks.length - 1]?.createdAt ?? null,
  };
}

/**
 * How many notes are on the map at this progress.
 * 0 is empty, so Play can start from a blank map. 1 is every note.
 */
export function visibleCountAt(progress: number, total: number): number {
  if (total <= 0) {
    return 0;
  }
  const t = clampProgress(progress);
  if (t <= 0) {
    return 0;
  }
  if (t >= 1) {
    return total;
  }
  return Math.min(total, Math.max(1, Math.round(t * total)));
}

export function progressForCount(count: number, total: number): number {
  if (total <= 0) {
    return 1;
  }
  if (count <= 0) {
    return 0;
  }
  if (count >= total) {
    return 1;
  }
  return count / total;
}

export function snapshotAt(model: TimelineModel, progress: number): TimelineSnapshot {
  const total = model.marks.length;
  const visibleCount = visibleCountAt(progress, total);
  const visible = model.marks.slice(0, visibleCount);
  const countsByTopic = new Map<string, number>();
  const visibleIds = new Set<string>();
  for (const mark of visible) {
    visibleIds.add(mark.id);
    if (mark.topicId) {
      countsByTopic.set(mark.topicId, (countsByTopic.get(mark.topicId) ?? 0) + 1);
    }
  }
  return {
    progress: clampProgress(progress),
    visibleCount,
    visibleIds,
    currentAt: visible[visible.length - 1]?.createdAt ?? model.startAt,
    countsByTopic,
  };
}

/** First time each topic has a note, for ticks on the track. */
export function topicBirths(model: TimelineModel): { topicId: string; at: number }[] {
  const seen = new Set<string>();
  const births: { topicId: string; at: number }[] = [];
  for (const mark of model.marks) {
    if (!mark.topicId || seen.has(mark.topicId)) {
      continue;
    }
    seen.add(mark.topicId);
    births.push({ topicId: mark.topicId, at: mark.at });
  }
  return births;
}

export function advancePlay(progress: number, dtMs: number, durationMs = TIMELINE_PLAY_MS): number {
  if (durationMs <= 0) {
    return 1;
  }
  return clampProgress(progress + Math.max(0, dtMs) / durationMs);
}

/** 0 before the note arrives, then an ease-out to 1. Reduced motion is always 1. */
export function appearAmount(elapsedMs: number, reduced: boolean, durationMs = TIMELINE_APPEAR_MS): number {
  if (reduced || durationMs <= 0) {
    return 1;
  }
  if (elapsedMs <= 0) {
    return 0;
  }
  if (elapsedMs >= durationMs) {
    return 1;
  }
  const t = elapsedMs / durationMs;
  return 1 - (1 - t) * (1 - t);
}
