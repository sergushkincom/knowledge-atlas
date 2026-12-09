'use client';

export function ClusterBreadcrumb({
  name,
  dot,
  label,
  onBack,
}: {
  name: string;
  dot: string;
  label: string;
  onBack: () => void;
}) {
  return (
    <nav
      aria-label="Cluster"
      className="atlas-crumb flex h-11 min-w-0 items-center rounded-full border border-border bg-surface pr-2.5 lg:h-8"
    >
      <button
        type="button"
        onClick={onBack}
        title="Back to all notes"
        aria-keyshortcuts="Escape"
        className="h-full shrink-0 rounded-full px-2.5 text-muted hover:bg-hover hover:text-foreground"
      >
        All notes
      </button>
      <span aria-hidden className="shrink-0 px-0.5 text-muted">
        →
      </span>
      <span aria-current="page" className="flex min-w-0 items-center gap-1.5">
        <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: dot }} />
        <span className="truncate font-medium" style={{ color: label }}>
          {name}
        </span>
      </span>
    </nav>
  );
}
