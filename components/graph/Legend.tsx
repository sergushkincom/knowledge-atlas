'use client';

import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { RollingCount } from '@/components/graph/RollingCount';
import { clusterCountCopy } from '@/lib/graph/clusterFocus';
import { buildTopicTree, countNotesByTopic } from '@/lib/selectors';
import { topicSwatch } from '@/lib/theme/palette';
import { useAtlasStore } from '@/lib/store';

function LineSample({ dash, color }: { dash?: string; color: string }) {
  return (
    <svg width="28" height="10" viewBox="0 0 28 10" aria-hidden className="shrink-0">
      <line
        x1="1"
        y1="5"
        x2="27"
        y2="5"
        stroke={color}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeDasharray={dash}
      />
    </svg>
  );
}

function topicIdFrom(target: EventTarget | null): string | null {
  if (!(target instanceof Element)) {
    return null;
  }
  return target.closest<HTMLElement>('[data-topic-id]')?.dataset.topicId ?? null;
}

export function Legend({
  activeTopicId,
  onHoverTopic,
  onFocusTopic,
  onOpenCluster,
  placement = 'overlay',
  visibleNoteIds = null,
}: {
  activeTopicId: string | null;
  onHoverTopic: (id: string | null) => void;
  onFocusTopic: (id: string | null) => void;
  /** Enter or click opens the cluster. The same control on a phone sheet. */
  onOpenCluster: (id: string) => void;
  /** Overlay sits on the desktop graph. Sheet fills the phone legend panel. */
  placement?: 'overlay' | 'sheet';
  /** Notes the timeline has revealed. Null means the full map. */
  visibleNoteIds?: ReadonlySet<string> | null;
}) {
  const notes = useAtlasStore((state) => state.notes);
  const topics = useAtlasStore((state) => state.topics);
  const assignments = useAtlasStore((state) => state.assignments);
  const theme = useAtlasStore((state) => state.settings.theme);
  const listRef = useRef<HTMLUListElement>(null);
  const liveRef = useRef<HTMLDivElement>(null);
  const announced = useRef<string | null>(null);
  const [tabId, setTabId] = useState<string | null>(null);
  const rows = buildTopicTree(topics);
  const visibleAssignments = visibleNoteIds
    ? assignments.filter((assignment) => visibleNoteIds.has(assignment.noteId))
    : assignments;
  const counts = countNotesByTopic(visibleAssignments);
  const active = activeTopicId ? topics.find((topic) => topic.id === activeTopicId) : undefined;
  const count = active
    ? (counts.get(active.id) ?? 0)
    : visibleNoteIds
      ? visibleNoteIds.size
      : notes.length;
  const copy = clusterCountCopy(count, active?.name ?? null);
  const tabStop = tabId ?? rows[0]?.topic.id;
  const hintId = placement === 'sheet' ? 'cluster-key-hint-sheet' : 'cluster-key-hint';
  const ink = theme === 'dark' ? '#E6E6E6' : '#191919';
  const faint = theme === 'dark' ? 'rgba(180, 180, 180, 0.9)' : 'rgba(70, 70, 70, 0.9)';
  const link = 'rgba(140, 170, 210, 0.95)';

  useEffect(() => {
    const live = liveRef.current;
    if (!live) {
      return;
    }
    if (announced.current === null) {
      announced.current = copy.full;
      return;
    }
    if (announced.current === copy.full) {
      return;
    }
    announced.current = copy.full;
    const focused = document.activeElement;
    const focusedId = focused instanceof HTMLElement ? (focused.dataset.topicId ?? null) : null;
    // The focused cluster button already says its count. A second live
    // announcement would speak it twice. Pointer changes still get spoken.
    live.textContent = focusedId && focusedId === activeTopicId ? '' : copy.full;
  }, [activeTopicId, copy.full]);

  function onListKeyDown(event: KeyboardEvent<HTMLUListElement>) {
    const key = event.key;
    if (key !== 'ArrowDown' && key !== 'ArrowUp' && key !== 'Home' && key !== 'End') {
      return;
    }
    const buttons = [...(listRef.current?.querySelectorAll<HTMLButtonElement>('[data-topic-id]') ?? [])];
    const index = buttons.findIndex((button) => button === document.activeElement);
    if (index < 0 || buttons.length === 0) {
      return;
    }
    event.preventDefault();
    const next =
      key === 'Home'
        ? 0
        : key === 'End'
          ? buttons.length - 1
          : key === 'ArrowDown'
            ? (index + 1) % buttons.length
            : (index - 1 + buttons.length) % buttons.length;
    onHoverTopic(null);
    buttons[next]?.focus();
  }

  const frame =
    placement === 'sheet'
      ? 'w-full rounded-lg border border-border bg-surface px-3 py-2 text-[13px] text-muted'
      : 'pointer-events-auto absolute bottom-3 left-3 z-10 w-[200px] rounded-lg border border-border bg-surface px-2.5 py-2 text-[12px] text-muted';

  return (
    <div className={frame}>
      <p
        className="flex h-5 items-center gap-1 text-foreground"
        data-testid="cluster-note-count"
        data-count={count}
        data-topic={active?.id ?? ''}
      >
        <span className="sr-only">{copy.full}</span>
        <span aria-hidden className="flex min-w-0 items-center gap-1">
          <RollingCount value={count} />
          <span className="truncate text-muted">{copy.rest}</span>
        </span>
      </p>
      <div ref={liveRef} className="sr-only" aria-live="polite" aria-atomic="true" />
      <p id={hintId} className="sr-only">
        Press Enter to focus a cluster. Escape returns to all notes.
      </p>
      <ul
        ref={listRef}
        aria-label="Clusters"
        aria-describedby={hintId}
        className="mt-1 flex flex-col gap-0.5"
        onPointerMove={(event) => {
          const id = topicIdFrom(event.target);
          if (id) {
            onHoverTopic(id);
          }
        }}
        onPointerLeave={() => onHoverTopic(null)}
        onFocus={(event) => {
          const id = topicIdFrom(event.target);
          if (id) {
            setTabId(id);
            onFocusTopic(id);
          }
        }}
        onBlur={(event) => {
          const next = event.relatedTarget;
          if (next instanceof Node && event.currentTarget.contains(next)) {
            return;
          }
          onFocusTopic(null);
        }}
        onKeyDown={onListKeyDown}
      >
        {rows.map(({ topic }) => {
          const swatch = topicSwatch(topic.color, theme);
          const current = topic.id === activeTopicId;
          const noteCount = counts.get(topic.id) ?? 0;
          const notesWord = noteCount === 1 ? 'note' : 'notes';
          return (
            <li key={topic.id}>
              <button
                type="button"
                data-topic-id={topic.id}
                tabIndex={topic.id === tabStop ? 0 : -1}
                aria-current={current ? 'true' : undefined}
                aria-controls="atlas-graph"
                aria-label={`${topic.name}, ${noteCount} ${notesWord}`}
                onClick={() => onOpenCluster(topic.id)}
                className={`flex w-full min-w-0 items-center gap-2 rounded-sm px-1 text-left transition-colors duration-200 ${
                  placement === 'sheet' ? 'min-h-11 text-[14px]' : 'h-6'
                } ${current ? 'bg-hover text-foreground' : 'text-foreground'}`}
              >
                <span
                  className={`size-2 shrink-0 rounded-full transition-transform duration-200 ${
                    current ? 'scale-125' : ''
                  }`}
                  style={{ background: swatch.node }}
                  aria-hidden
                />
                <span className="truncate">{topic.name}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <div className="my-1.5 h-px bg-border" />
      <ul className="flex flex-col gap-1">
        <li className="flex h-[18px] items-center gap-2">
          <LineSample color={link} />
          Link
        </li>
        <li className="flex h-[18px] items-center gap-2">
          <LineSample color={faint} dash="4 3" />
          Similarity
        </li>
        <li className="flex h-[18px] items-center gap-2">
          <LineSample color={faint} dash="1 2.4" />
          Tag or person
        </li>
        <li className="flex h-[18px] items-center gap-2">
          <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden className="shrink-0">
            <circle cx="7" cy="7" r="2.1" fill={ink} />
            <circle
              cx="7"
              cy="7"
              r="5.2"
              fill="none"
              stroke={ink}
              strokeWidth="1"
              strokeDasharray="2.1 1.5"
            />
          </svg>
          Low confidence
        </li>
      </ul>
    </div>
  );
}
