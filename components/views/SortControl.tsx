'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { ArrowUpDown } from 'lucide-react';
import { NOTE_SORT_LABELS, NOTE_SORTS, type NoteSort } from '@/lib/noteSort';

export function SortControl({
  sort,
  onSort,
}: {
  sort: NoteSort;
  onSort: (sort: NoteSort) => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) {
      return;
    }
    const onPointer = (event: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointer);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('pointerdown', onPointer);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-label="Sort notes"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((current) => !current)}
        className="flex h-11 items-center gap-1.5 rounded-md px-2 text-[13px] text-muted hover:bg-hover hover:text-foreground lg:h-7"
      >
        <ArrowUpDown size={14} className="shrink-0" />
        <span>Sort</span>
        <span className="text-foreground">{NOTE_SORT_LABELS[sort]}</span>
      </button>
      {open ? (
        <div
          id={menuId}
          role="menu"
          aria-label="Sort notes"
          className="absolute top-full right-0 z-20 mt-1 w-44 rounded-md border border-border bg-elevated py-1 text-[14px] shadow-sm"
        >
          {NOTE_SORTS.map((option) => {
            const selected = option === sort;
            return (
              <button
                key={option}
                type="button"
                role="menuitemradio"
                aria-checked={selected}
                onClick={() => {
                  onSort(option);
                  setOpen(false);
                }}
                className={`flex h-11 w-full items-center px-3 text-left hover:bg-hover lg:h-8 ${
                  selected ? 'bg-hover text-foreground' : ''
                }`}
              >
                {NOTE_SORT_LABELS[option]}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
