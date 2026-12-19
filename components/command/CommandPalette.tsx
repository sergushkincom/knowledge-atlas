'use client';

import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { lowConfidenceHits, searchAtlas, type SearchHit } from '@/lib/search';
import { useAtlasStore } from '@/lib/store';

const LIST_ID = 'command-palette-list';

function optionId(index: number): string {
  return `command-option-${index}`;
}

export function CommandPalette({
  open,
  query,
  onQuery,
  onClose,
  onChoose,
}: {
  open: boolean;
  query: string;
  onQuery: (value: string) => void;
  onClose: () => void;
  onChoose: (hit: SearchHit) => void;
}) {
  const notes = useAtlasStore((state) => state.notes);
  const topics = useAtlasStore((state) => state.topics);
  const assignments = useAtlasStore((state) => state.assignments);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [seenQuery, setSeenQuery] = useState(query);
  const [seenOpen, setSeenOpen] = useState(open);
  if (query !== seenQuery || open !== seenOpen) {
    setSeenQuery(query);
    setSeenOpen(open);
    setActiveIndex(0);
  }

  const reviewing = query.trim() === '';
  const hits = reviewing
    ? lowConfidenceHits(notes, assignments)
    : searchAtlas(query, notes, topics);
  const index = hits.length === 0 ? 0 : Math.min(activeIndex, hits.length - 1);

  useEffect(() => {
    if (open) {
      inputRef.current?.focus();
    }
  }, [open]);

  useEffect(() => {
    if (!open || hits.length === 0) {
      return;
    }
    const row = listRef.current?.querySelector<HTMLElement>(`#${optionId(index)}`);
    row?.scrollIntoView({ block: 'nearest' });
  }, [index, open, hits.length, query]);

  function move(delta: number) {
    if (hits.length === 0) {
      return;
    }
    setActiveIndex((current) => {
      const from = Math.min(current, hits.length - 1);
      return (from + delta + hits.length) % hits.length;
    });
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      move(1);
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      move(-1);
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      const hit = hits[index];
      if (hit) {
        onChoose(hit);
      }
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onClose();
    }
  }

  if (!open) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 px-4 pt-[12vh]" onPointerDown={onClose}>
      <div
        role="dialog"
        aria-label="Search"
        className="w-full max-w-lg overflow-hidden rounded-md border border-border bg-elevated shadow-sm"
        onPointerDown={(event) => event.stopPropagation()}
      >
        <input
          ref={inputRef}
          value={query}
          onChange={(event) => onQuery(event.target.value)}
          onKeyDown={onKeyDown}
          placeholder="Notes, topics, people, tags"
          role="combobox"
          aria-label="Search"
          aria-expanded="true"
          aria-controls={LIST_ID}
          aria-autocomplete="list"
          aria-activedescendant={hits.length > 0 ? optionId(index) : undefined}
          className="h-11 w-full bg-transparent px-3 text-[13px] text-foreground outline-none placeholder:text-muted"
        />
        {reviewing && hits.length > 0 ? (
          <p className="border-t border-border px-3 pt-2 pb-1 text-[11px] text-muted">Needs review</p>
        ) : null}
        <ul
          ref={listRef}
          id={LIST_ID}
          role="listbox"
          aria-label={reviewing ? 'Notes that need review' : 'Search results'}
          className={`max-h-80 overflow-y-auto ${reviewing && hits.length > 0 ? '' : 'border-t border-border'}`}
        >
          {hits.length === 0 ? (
            <li className="px-3 py-3 text-[13px] text-muted">
              {reviewing ? 'No notes need review.' : 'No matches.'}
            </li>
          ) : (
            hits.map((hit, hitIndex) => {
              const active = hitIndex === index;
              return (
                <li
                  key={`${hit.kind}:${hit.id}:${hit.label}`}
                  id={optionId(hitIndex)}
                  role="option"
                  aria-selected={active}
                >
                  <button
                    type="button"
                    tabIndex={-1}
                    onMouseEnter={() => setActiveIndex(hitIndex)}
                    onClick={() => onChoose(hit)}
                    className={`flex w-full items-center justify-between gap-3 px-3 py-2 text-left ${
                      active ? 'bg-hover' : 'hover:bg-surface'
                    }`}
                  >
                    <span className="truncate text-[13px] text-foreground">{hit.label}</span>
                    <span className="shrink-0 text-[11px] text-muted capitalize">{hit.hint}</span>
                  </button>
                </li>
              );
            })
          )}
        </ul>
        <p className="border-t border-border px-3 py-1.5 text-[11px] text-muted">↑↓ · ↵ · Esc</p>
      </div>
    </div>
  );
}
