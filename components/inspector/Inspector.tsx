'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { ExternalLink, Link2, Lock, LockOpen, X } from 'lucide-react';
import { toast } from 'sonner';
import { confidenceBand, confidenceBandLabel } from '@/lib/confidence';
import { noteShareHref } from '@/lib/noteLink';
import { formatNoteDate, notesForTopic, SOURCE_LABELS } from '@/lib/selectors';
import { topicSwatch } from '@/lib/theme/palette';
import { undoAtlas, useAtlasStore } from '@/lib/store';
import type { ThemeName, Topic } from '@/lib/types';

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

function CopyLinkButton({ noteId }: { noteId: string }) {
  const [copied, setCopied] = useState(0);

  useEffect(() => {
    if (copied === 0) {
      return;
    }
    const timer = window.setTimeout(() => setCopied(0), 1600);
    return () => window.clearTimeout(timer);
  }, [copied]);

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(noteShareHref(window.location.href, noteId));
    } catch {
      toast.error('Could not copy the link');
      return;
    }
    setCopied((count) => count + 1);
  }

  const label = copied > 0 ? 'Copied' : 'Copy link';

  return (
    <button
      type="button"
      onClick={() => void copyLink()}
      className={`inline-flex min-h-11 items-center gap-1 rounded-md px-2 py-1 text-[13px] hover:bg-hover lg:min-h-0 ${
        copied > 0 ? 'text-foreground' : 'text-muted hover:text-foreground'
      }`}
    >
      <Link2 size={13} aria-hidden />
      <span aria-live="polite">{label}</span>
    </button>
  );
}

function Property({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-h-8 items-start gap-2 py-1 text-[14px] max-sm:flex-col max-sm:gap-1">
      <div className="w-[120px] shrink-0 pt-0.5 text-muted max-sm:w-auto max-sm:pt-0">{label}</div>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

function ConfidenceBadge({
  confidence,
  theme,
}: {
  confidence: number;
  theme: ThemeName;
}) {
  const band = confidenceBand(confidence);
  const label = confidenceBandLabel(band);
  const percent = Math.round(confidence * 100);
  const swatch = topicSwatch(band === 'uncertain' ? 'yellow' : 'green', theme);

  return (
    <span
      className="inline-flex items-center rounded-full px-2 py-0.5 text-[12px] font-medium"
      style={{ background: swatch.hullStroke, color: swatch.label }}
      aria-label={`AI confidence: ${label}, ${percent}%`}
    >
      {label}
    </span>
  );
}

function ClusterChips({
  topics,
  currentTopicId,
  secondaryTopicIds,
  theme,
  onMove,
}: {
  topics: Topic[];
  currentTopicId: string;
  secondaryTopicIds: readonly string[];
  theme: ThemeName;
  onMove: (topic: Topic) => void;
}) {
  const others = topics.filter((topic) => topic.id !== currentTopicId);
  if (others.length === 0) {
    return null;
  }

  return (
    <div className="mt-2">
      <p className="mb-1.5 text-[12px] text-muted">Move to</p>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Move to another cluster">
        {others.map((topic) => {
          const swatch = topicSwatch(topic.color, theme);
          const plausible = secondaryTopicIds.includes(topic.id);
          return (
            <button
              key={topic.id}
              type="button"
              aria-label={`Move to ${topic.name}`}
              onClick={() => onMove(topic)}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-border bg-elevated px-2.5 py-1 text-[13px] hover:bg-hover lg:min-h-7"
              style={plausible ? { borderColor: swatch.node } : undefined}
            >
              <span className="size-2 shrink-0 rounded-full" style={{ background: swatch.node }} />
              {topic.name}
            </button>
          );
        })}
      </div>
    </div>
  );
}

const peekFrame =
  'fixed inset-x-0 bottom-0 z-40 flex max-h-[min(62dvh,560px)] w-full flex-col rounded-t-2xl border-t border-border bg-background shadow-[0_-16px_40px_rgba(0,0,0,0.28)] sm:top-12 sm:right-0 sm:bottom-8 sm:left-auto sm:h-auto sm:max-h-none sm:w-[min(420px,100%)] sm:rounded-none sm:border-t-0 sm:border-l sm:shadow-[-12px_0_40px_rgba(0,0,0,0.28)] lg:static lg:top-auto lg:bottom-auto lg:z-auto lg:h-full lg:w-[420px] lg:shrink-0 lg:shadow-none';

function PeekGrabber() {
  return <div className="mx-auto mt-2 h-1 w-9 shrink-0 rounded-full bg-border sm:hidden" aria-hidden />;
}

export function Inspector({
  selectedId,
  onSelect,
  onClose,
}: {
  selectedId: string | null;
  onSelect: (id: string) => void;
  onClose: () => void;
}) {
  const notes = useAtlasStore((state) => state.notes);
  const topics = useAtlasStore((state) => state.topics);
  const assignments = useAtlasStore((state) => state.assignments);
  const theme = useAtlasStore((state) => state.settings.theme);
  const moveNotes = useAtlasStore((state) => state.moveNotes);
  const lockAssignment = useAtlasStore((state) => state.lockAssignment);
  const unlockAssignment = useAtlasStore((state) => state.unlockAssignment);
  const [moving, setMoving] = useState(false);

  const note = notes.find((item) => item.id === selectedId);
  const topic = topics.find((item) => item.id === selectedId);
  const assignment = note ? assignments.find((item) => item.noteId === note.id) : undefined;

  if (!note && !topic) {
    return null;
  }

  if (topic) {
    const rows = notesForTopic(notes, assignments, topic.id);
    return (
      <aside className={peekFrame}>
        <PeekGrabber />
        <div className="flex min-h-12 items-center justify-end px-2 lg:h-11 lg:min-h-0">
          <button type="button" aria-label="Close" onClick={onClose} className="grid size-11 place-items-center rounded-md text-muted hover:bg-hover hover:text-foreground lg:size-7">
            <X size={16} />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-8 sm:px-8 lg:px-12 lg:pb-10">
          <div className="text-[56px] leading-none">{TOPIC_EMOJI[topic.id] ?? '📄'}</div>
          <h2 className="mt-3 text-[32px] leading-tight font-bold tracking-tight break-words">{topic.name}</h2>
          <p className="mt-2 text-[15px] leading-6 text-muted">{topic.description}</p>
          <p className="mt-4 text-[14px] text-muted">{rows.length} notes</p>
          <ul className="mt-2">
            {rows.map(({ note: row }) => (
              <li key={row.id}>
                <button
                  type="button"
                  onClick={() => onSelect(row.id)}
                  className="flex min-h-11 w-full items-center gap-2 rounded-md px-1 py-2 text-left text-[14px] hover:bg-hover lg:min-h-0 lg:py-1"
                >
                  <span aria-hidden>{row.icon ?? '📄'}</span>
                  <span className="min-w-0 flex-1 truncate">{row.title}</span>
                  <span className="shrink-0 text-[12px] text-muted">{formatNoteDate(row.updatedAt)}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </aside>
    );
  }

  if (!note || !assignment) {
    return null;
  }

  const primary = topics.find((item) => item.id === assignment.topicId);
  const swatch = primary ? topicSwatch(primary.color, theme) : topicSwatch('gray', theme);
  const percent = Math.round(assignment.confidence * 100);
  const band = confidenceBand(assignment.confidence);

  function moveTo(next: Topic) {
    if (!note) {
      return;
    }
    moveNotes([note.id], next.id);
    setMoving(false);
    toast(`Moved ‘${note.title}’ to ${next.name}`, {
      action: { label: 'Undo', onClick: () => undoAtlas() },
    });
  }

  return (
    <aside className={peekFrame}>
      <PeekGrabber />
      <div className="flex min-h-12 items-center justify-between gap-2 px-2 lg:h-11 lg:min-h-0 lg:px-3">
        <div className="flex min-w-0 flex-wrap items-center gap-1">
          <a href={note.notionUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1 rounded-md px-2 py-1 text-[13px] text-muted hover:bg-hover hover:text-foreground lg:min-h-0">
            <ExternalLink size={13} /> Open in Notion
          </a>
          <CopyLinkButton key={note.id} noteId={note.id} />
        </div>
        <button type="button" aria-label="Close" onClick={onClose} className="grid size-11 shrink-0 place-items-center rounded-md text-muted hover:bg-hover hover:text-foreground lg:size-7">
          <X size={16} />
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-8 sm:px-8 lg:px-12 lg:pb-12">
        <div className="text-[56px] leading-none">{note.icon ?? '📄'}</div>
        <h2 className="mt-3 text-[32px] leading-tight font-bold tracking-tight break-words">{note.title}</h2>
        <div className="mt-2">
          <ConfidenceBadge confidence={assignment.confidence} theme={theme} />
        </div>

        <div className="mt-6">
          <Property label="Source">{SOURCE_LABELS[note.source]}</Property>
          <Property label="Topic">
            <button
              type="button"
              onClick={() => setMoving((open) => !open)}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-md px-1.5 py-1 hover:bg-hover lg:min-h-0 lg:py-0.5"
            >
              <span className="size-2 rounded-full" style={{ background: swatch.node }} />
              {primary?.name ?? 'Unsorted'}
            </button>
            {moving ? (
              <ul className="mt-1 max-h-44 overflow-y-auto rounded-md border border-border bg-elevated py-1">
                {topics.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => moveTo(item)}
                      className="flex min-h-11 w-full items-center gap-2 px-2 py-2 text-left text-[14px] hover:bg-hover lg:min-h-0 lg:py-1"
                    >
                      <span aria-hidden>{TOPIC_EMOJI[item.id] ?? '📄'}</span>
                      {item.name}
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
            <ClusterChips
              topics={topics}
              currentTopicId={assignment.topicId}
              secondaryTopicIds={assignment.secondaryTopicIds}
              theme={theme}
              onMove={moveTo}
            />
          </Property>
          <Property label="Confidence">
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <div className="h-1.5 w-28 overflow-hidden rounded-full bg-elevated">
                <div className="h-full rounded-full bg-accent" style={{ width: `${percent}%` }} />
              </div>
              <span className={band === 'uncertain' ? 'text-foreground' : 'text-muted'}>
                {percent}%
              </span>
            </div>
            <p className="mt-1 text-[14px] leading-5 text-foreground">{assignment.reason}</p>
          </Property>
          <Property label="Lock">
            <button
              type="button"
              onClick={() => (assignment.locked ? unlockAssignment(note.id) : lockAssignment(note.id))}
              className="inline-flex min-h-11 items-center gap-1 rounded-md px-1.5 py-1 hover:bg-hover lg:min-h-0 lg:py-0.5"
            >
              {assignment.locked ? <Lock size={13} /> : <LockOpen size={13} />}
              {assignment.locked ? 'Locked by you' : 'Unlocked'}
            </button>
          </Property>
          <Property label="People">{note.people.length > 0 ? note.people.join(', ') : 'Empty'}</Property>
          <Property label="Tags">{note.tags.length > 0 ? note.tags.join(', ') : 'Empty'}</Property>
          <Property label="Updated">{formatNoteDate(note.updatedAt)}</Property>
        </div>

        <div className="mt-8 flex flex-col gap-2 text-[16px] leading-7">
          {note.content.split('\n').map((line, index) => (
            <p key={`${note.id}-${index}`}>{line}</p>
          ))}
        </div>
      </div>
    </aside>
  );
}
