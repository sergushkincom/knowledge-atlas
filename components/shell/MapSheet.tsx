'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';

/** Bottom sheet for the legend and layer filters. Hidden from `lg` up. */
export function MapSheet({
  open,
  label,
  onClose,
  children,
}: {
  open: boolean;
  label: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (open) {
      closeRef.current?.focus();
    }
  }, [open]);

  if (!open) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-30 lg:hidden">
      <button
        type="button"
        aria-label={`Dismiss ${label}`}
        tabIndex={-1}
        className="absolute inset-0 cursor-default bg-black/45"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={label}
        id={label === 'Legend' ? 'atlas-legend-sheet' : 'atlas-layers-sheet'}
        className="atlas-sheet absolute inset-x-0 bottom-0 flex max-h-[min(78dvh,560px)] flex-col rounded-t-2xl border border-border bg-background shadow-[0_-16px_40px_rgba(0,0,0,0.35)]"
      >
        <div className="shrink-0 px-3 pt-2">
          <div className="mx-auto h-1 w-9 rounded-full bg-border" aria-hidden />
          <div className="mt-1 flex items-center justify-between">
            <h2 className="text-[14px] font-medium">{label}</h2>
            <button
              ref={closeRef}
              type="button"
              aria-label={`Close ${label}`}
              onClick={onClose}
              className="grid size-11 place-items-center rounded-md text-muted hover:bg-hover hover:text-foreground"
            >
              <X size={16} />
            </button>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-[max(12px,env(safe-area-inset-bottom))]">
          {children}
        </div>
      </div>
    </div>
  );
}
