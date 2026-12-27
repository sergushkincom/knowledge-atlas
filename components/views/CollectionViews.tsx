'use client';

import { useMemo, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { SortControl } from '@/components/views/SortControl';
import { noteArrivalStyle } from '@/lib/arrival';
import { sortNotes, type NoteSort } from '@/lib/noteSort';
import { buildTopicTree, formatNoteDate, notesForTopic, SOURCE_LABELS } from '@/lib/selectors';
import { useAtlasStore } from '@/lib/store';
import { topicSwatch } from '@/lib/theme/palette';
import type { Note, NoteSource } from '@/lib/types';

const TOPIC_EMOJI: Record<string, string> = {
  'topic-meetings': '📅',
  'topic-one-on-ones': '👤',
  'topic-interviews': '🎯',
  'topic-design': '✏️',
  'topic-reading': '📚',
  'topic-health': '🏃',
  'topic-life': '🏠',
  'topic-german': '🇩🇪',
  'topic-inbox': '📥',
};

function matches(note: Note, query: string, sources: NoteSource[] | null): boolean {
  if (sources && !sources.includes(note.source)) {
    return false;
  }
  const text = query.trim().toLowerCase();
  if (!text) {
    return true;
  }
  return (
    note.title.toLowerCase().includes(text) ||
    note.people.some((person) => person.toLowerCase().includes(text)) ||
    note.tags.some((tag) => tag.toLowerCase().includes(text))
  );
}

export function CollectionViews({
  view,
  query,
  sources,
  selectedId,
  onSelect,
}: {
  view: 'list' | 'folder';
  query: string;
  sources: NoteSource[] | null;
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const notes = useAtlasStore((state) => state.notes);
  const topics = useAtlasStore((state) => state.topics);
  const assignments = useAtlasStore((state) => state.assignments);
  const theme = useAtlasStore((state) => state.settings.theme);
  const arrival = useAtlasStore((state) => state.unsortedArrival);
  const [openTopicId, setOpenTopicId] = useState<string | null>('topic-meetings');
  const [followedStamp, setFollowedStamp] = useState<number | null>(null);
  const [sort, setSort] = useState<NoteSort>('date');
  if (arrival?.animate && followedStamp !== arrival.startedAt) {
    setFollowedStamp(arrival.startedAt);
    const inbox = topics.find((topic) => topic.isInbox);
    if (inbox) {
      setOpenTopicId(inbox.id);
    }
  }
  const topicById = new Map(topics.map((topic) => [topic.id, topic]));
  const assignmentByNote = useMemo(
    () => new Map(assignments.map((assignment) => [assignment.noteId, assignment])),
    [assignments],
  );

  function arriving(noteId: string): {
    index?: number;
    className: string;
    style?: { animationDelay: string; animationDuration: string };
  } {
    if (!arrival) {
      return { className: '' };
    }
    const index = arrival.ids.indexOf(noteId);
    if (index < 0) {
      return { className: '' };
    }
    const style = arrival.animate ? noteArrivalStyle(index, arrival.ids.length, 0) : undefined;
    return { index, className: style ? 'note-arrive' : '', style };
  }

  const sortBar = (
    <div className="flex h-11 shrink-0 items-center justify-end border-b border-border px-3 lg:h-8">
      <SortControl sort={sort} onSort={setSort} />
    </div>
  );

  if (view === 'list') {
    const rows = sortNotes(
      notes
        .filter((note) => matches(note, query, sources))
        .map((note) => ({
          note,
          assignment: assignmentByNote.get(note.id),
          topicId: assignmentByNote.get(note.id)?.topicId,
        })),
      sort,
    );

    return (
      <div className="flex min-h-0 min-w-0 flex-1 flex-col" data-collection-view="list">
        {sortBar}
        <div className="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto">
          <div className="sticky top-0 hidden h-8 items-center gap-3 border-b border-border bg-background px-4 text-[12px] text-muted lg:flex">
            <span className="min-w-0 flex-1">Name</span>
            <span className="w-40 shrink-0">Topic</span>
            <span className="w-28 shrink-0">Updated</span>
          </div>
          <ul>
            {rows.map(({ note, topicId }) => {
              const topic = topicId ? topicById.get(topicId) : undefined;
              const swatch = topic ? topicSwatch(topic.color, theme) : undefined;
              const selected = selectedId === note.id;
              const motion = arriving(note.id);
              return (
                <li key={note.id}>
                  <button
                    type="button"
                    onClick={() => onSelect(note.id)}
                    data-arrival-index={motion.index}
                    style={motion.style}
                    className={`flex min-h-12 w-full min-w-0 flex-col items-stretch gap-0.5 px-4 py-2 text-left text-[14px] hover:bg-hover lg:h-9 lg:min-h-0 lg:flex-row lg:items-center lg:gap-3 lg:py-0 ${
                      selected ? 'bg-hover' : ''
                    } ${motion.className}`}
                  >
                    <span className="min-w-0 truncate lg:flex-1">
                      <span className="mr-2" aria-hidden>
                        {note.icon ?? '📄'}
                      </span>
                      {note.title}
                    </span>
                    <span className="flex min-w-0 items-center gap-2 lg:shrink-0 lg:gap-3">
                      <span className="flex min-w-0 flex-1 items-center gap-1.5 truncate text-[12px] text-muted lg:w-40 lg:flex-none lg:text-[13px]">
                        {swatch ? (
                          <span className="size-2 shrink-0 rounded-full" style={{ background: swatch.node }} />
                        ) : null}
                        {topic?.name ?? 'Unsorted'}
                      </span>
                      <span className="shrink-0 text-[12px] text-muted lg:w-28 lg:text-[13px]">{formatNoteDate(note.updatedAt)}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    );
  }

  const tree = buildTopicTree(topics);
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col" data-collection-view="folder">
      {sortBar}
      <div className="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto px-3 py-2">
        <ul>
          {tree.map(({ topic, depth }) => {
            const open = openTopicId === topic.id;
            const rows = sortNotes(
              notesForTopic(notes, assignments, topic.id).filter(({ note }) =>
                matches(note, query, sources),
              ),
              sort,
            );
            return (
              <li key={topic.id}>
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={() => setOpenTopicId(open ? null : topic.id)}
                  className="flex h-auto min-h-11 w-full min-w-0 items-center gap-1.5 rounded-md pr-2 text-left text-[14px] hover:bg-hover lg:h-8 lg:min-h-0"
                  style={{ paddingLeft: 8 + depth * 16 }}
                >
                  <ChevronRight
                    size={14}
                    className={`shrink-0 text-muted transition-transform ${open ? 'rotate-90' : ''}`}
                  />
                  <span aria-hidden>{TOPIC_EMOJI[topic.id] ?? '📁'}</span>
                  <span className="min-w-0 flex-1 truncate">{topic.name}</span>
                  <span className="text-[12px] text-muted tabular-nums">{rows.length}</span>
                </button>
                {open ? (
                  <ul className="mb-1">
                    {rows.map(({ note }) => {
                      const motion = arriving(note.id);
                      return (
                        <li key={note.id}>
                          <button
                            type="button"
                            onClick={() => onSelect(note.id)}
                            data-arrival-index={motion.index}
                            className={`flex h-auto min-h-11 w-full min-w-0 items-center gap-2 rounded-md pr-2 text-left text-[14px] hover:bg-hover lg:h-8 lg:min-h-0 ${
                              selectedId === note.id ? 'bg-hover' : ''
                            } ${motion.className}`}
                            style={{ paddingLeft: 36 + depth * 16, ...motion.style }}
                          >
                            <span aria-hidden>{note.icon ?? '📄'}</span>
                            <span className="min-w-0 flex-1 truncate">{note.title}</span>
                            <span className="max-w-[42%] shrink-0 truncate text-[12px] text-muted lg:max-w-none">{SOURCE_LABELS[note.source]}</span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                ) : null}
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
