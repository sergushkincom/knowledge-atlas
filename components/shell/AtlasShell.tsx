'use client';

import dynamic from 'next/dynamic';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type DragEvent } from 'react';
import { Folder, Info, List, MoreHorizontal, Network, Redo2, RefreshCw, Search, SlidersHorizontal, Star, Undo2 } from 'lucide-react';
import { toast, Toaster } from 'sonner';
import { CommandPalette } from '@/components/command/CommandPalette';
import { ClusterBreadcrumb } from '@/components/graph/ClusterBreadcrumb';
import { Legend } from '@/components/graph/Legend';
import { TimelineScrubber } from '@/components/graph/TimelineScrubber';
import type { GraphCanvasHandle } from '@/components/graph/GraphCanvas';
import { Inspector } from '@/components/inspector/Inspector';
import { MapSheet } from '@/components/shell/MapSheet';
import { SiteFooter } from '@/components/shell/SiteFooter';
import { ThemeSync } from '@/components/theme/ThemeSync';
import { CollectionViews } from '@/components/views/CollectionViews';
import { findNoteByParam, readNoteParam, replaceNoteParam } from '@/lib/noteLink';
import type { SearchHit } from '@/lib/search';
import { SOURCE_LABELS } from '@/lib/selectors';
import { FileSource, NotesFileError } from '@/lib/sources/notesSource';
import { redoAtlas, undoAtlas, useAtlasStore } from '@/lib/store';
import { buildTimeline, progressForCount, snapshotAt } from '@/lib/timeline';
import { topicSwatch } from '@/lib/theme/palette';
import type { LayerVisibility, NoteSource } from '@/lib/types';
import { clearViewParams, readSharedView, viewShareHref } from '@/lib/viewLink';

const GraphCanvas = dynamic(
  () => import('@/components/graph/GraphCanvas').then((mod) => mod.GraphCanvas),
  {
    ssr: false,
    loading: () => (
      <div className="grid h-full place-items-center text-[14px] text-muted">Arranging notes…</div>
    ),
  },
);

const LAYERS: { key: keyof LayerVisibility; label: string }[] = [
  { key: 'topics', label: 'Topics' },
  { key: 'links', label: 'Links' },
  { key: 'similarity', label: 'Similarity' },
  { key: 'tags', label: 'Tags' },
  { key: 'people', label: 'People' },
];

const VIEWS = [
  { id: 'graph', label: 'Graph', icon: Network },
  { id: 'list', label: 'List', icon: List },
  { id: 'folder', label: 'Folder', icon: Folder },
] as const;

type AtlasView = (typeof VIEWS)[number]['id'];

const SOURCES = Object.keys(SOURCE_LABELS) as NoteSource[];

function subscribeHydration(onChange: () => void): () => void {
  if (useAtlasStore.persist.hasHydrated()) {
    return () => undefined;
  }
  return useAtlasStore.persist.onFinishHydration(() => {
    onChange();
  });
}

function useAtlasHydrated(): boolean {
  return useSyncExternalStore(
    subscribeHydration,
    () => useAtlasStore.persist.hasHydrated(),
    () => false,
  );
}

export function AtlasShell() {
  const notes = useAtlasStore((state) => state.notes);
  const topics = useAtlasStore((state) => state.topics);
  const assignments = useAtlasStore((state) => state.assignments);
  const layers = useAtlasStore((state) => state.settings.layers);
  const theme = useAtlasStore((state) => state.settings.theme);
  const toggleLayer = useAtlasStore((state) => state.toggleLayer);
  const setLayers = useAtlasStore((state) => state.setLayers);
  const favorite = useAtlasStore((state) => Boolean(state.settings.favorite));
  const toggleFavorite = useAtlasStore((state) => state.toggleFavorite);
  const moveNotes = useAtlasStore((state) => state.moveNotes);
  const mergeTopics = useAtlasStore((state) => state.mergeTopics);
  const pinNode = useAtlasStore((state) => state.pinNode);
  const unpinNode = useAtlasStore((state) => state.unpinNode);
  const resetDemo = useAtlasStore((state) => state.resetDemo);
  const loadNotes = useAtlasStore((state) => state.loadNotes);
  const usingOwnNotes = useAtlasStore((state) => state.customNotes !== null);
  const recluster = useAtlasStore((state) => state.recluster);

  const graphRef = useRef<GraphCanvasHandle>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const selectedRef = useRef<string | null>(null);
  const focusedTopicRef = useRef<string | null>(null);
  const overlayRef = useRef(false);
  const leaveClusterRef = useRef<() => void>(() => undefined);
  const fitGraphRef = useRef<() => void>(() => undefined);
  const hydrated = useAtlasHydrated();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [followUrl, setFollowUrl] = useState(true);
  const [seenUrl, setSeenUrl] = useState<{ param: string | null; notes: typeof notes } | null>(null);
  const [query, setQuery] = useState('');
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [sources, setSources] = useState<NoteSource[] | null>(null);
  const [live, setLive] = useState('');
  const [view, setView] = useState<AtlasView>('graph');
  const [menuOpen, setMenuOpen] = useState(false);
  const [legendOpen, setLegendOpen] = useState(false);
  const [layersOpen, setLayersOpen] = useState(false);
  const [fileOver, setFileOver] = useState(false);
  overlayRef.current = paletteOpen || menuOpen || legendOpen || layersOpen;
  const [legendHoverId, setLegendHoverId] = useState<string | null>(null);
  const [legendFocusId, setLegendFocusId] = useState<string | null>(null);
  const [graphTopicId, setGraphTopicId] = useState<string | null>(null);
  const [focusedTopicId, setFocusedTopicId] = useState<string | null>(null);
  const [timelineProgress, setTimelineProgress] = useState(1);
  const [timelinePlaying, setTimelinePlaying] = useState(false);
  const timelineModel = useMemo(() => buildTimeline(notes, assignments), [notes, assignments]);
  const timelineSnap = useMemo(
    () => snapshotAt(timelineModel, timelineProgress),
    [timelineModel, timelineProgress],
  );
  const timelineVisibleIds = timelineProgress >= 1 ? null : timelineSnap.visibleIds;
  const notesStamp = notes;
  const [seenNotes, setSeenNotes] = useState(notes);
  if (seenNotes !== notesStamp) {
    setSeenNotes(notesStamp);
    setTimelineProgress(1);
    setTimelinePlaying(false);
  }
  // A shared link sets the view once, after the saved notes are in.
  const [sharedApplied, setSharedApplied] = useState(false);
  if (hydrated && !sharedApplied) {
    setSharedApplied(true);
    const shared = readSharedView(window.location.search);
    if (shared?.view) {
      setView(shared.view);
    }
    if (shared?.topicId && topics.some((topic) => topic.id === shared.topicId)) {
      setFocusedTopicId(shared.topicId);
    }
    if (shared && shared.shown !== null) {
      setTimelineProgress(progressForCount(shared.shown, notes.length));
    }
  }
  focusedTopicRef.current = focusedTopicId;
  if (focusedTopicId && !topics.some((topic) => topic.id === focusedTopicId)) {
    setFocusedTopicId(null);
  }
  const focusedTopic = focusedTopicId ? topics.find((topic) => topic.id === focusedTopicId) : undefined;
  const focusedSwatch = focusedTopic ? topicSwatch(focusedTopic.color, theme) : null;
  const legendTopicId = legendHoverId ?? legendFocusId;
  const activeTopicId = legendHoverId ?? graphTopicId ?? legendFocusId ?? focusedTopicId;

  const select = useCallback((id: string | null) => {
    setFollowUrl(false);
    if (id) {
      setLegendOpen(false);
      setLayersOpen(false);
    }
    const note = useAtlasStore.getState().notes.find((item) => item.id === id);
    const previous = selectedRef.current;
    if (note) {
      replaceNoteParam(note.id);
    } else if (previous !== null || id !== null) {
      replaceNoteParam(null);
    }
    selectedRef.current = id;
    setSelectedId(id);
  }, []);

  const noteParam = hydrated ? readNoteParam(window.location.search) : null;
  if (hydrated && followUrl && (seenUrl?.notes !== notes || seenUrl.param !== noteParam)) {
    setSeenUrl({ param: noteParam, notes });
    const noteFromUrl = noteParam ? findNoteByParam(notes, noteParam) : null;
    if (noteFromUrl && selectedId !== noteFromUrl.id) {
      setSelectedId(noteFromUrl.id);
    }
  }
  const urlReady =
    hydrated && (!followUrl || (seenUrl?.notes === notes && seenUrl.param === noteParam));

  useEffect(() => {
    if (!sharedApplied) {
      return;
    }
    const shared = readSharedView(window.location.search);
    if (shared?.layers) {
      setLayers(shared.layers);
    }
    clearViewParams();
  }, [sharedApplied, setLayers]);

  useEffect(() => {
    selectedRef.current = selectedId;
  }, [selectedId]);

  useEffect(() => {
    const clearDrag = () => setFileOver(false);
    window.addEventListener('dragend', clearDrag);
    return () => window.removeEventListener('dragend', clearDrag);
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target;
      const typing =
        target instanceof HTMLElement &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA');
      const meta = event.metaKey || event.ctrlKey;
      if (meta && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPaletteOpen(true);
        return;
      }
      if (meta && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        if (event.shiftKey) {
          redoAtlas();
          setLive('Redid the last change');
        } else {
          undoAtlas();
          setLive('Undid the last change');
        }
        return;
      }
      if (event.key === 'Escape') {
        const overlay = overlayRef.current;
        const hadNote = selectedRef.current !== null;
        setPaletteOpen(false);
        setMenuOpen(false);
        setLegendOpen(false);
        setLayersOpen(false);
        if (hadNote) {
          select(null);
        }
        if (!overlay && !hadNote) {
          leaveClusterRef.current();
        }
      }
      if (!typing && event.key === '0') {
        fitGraphRef.current();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [select]);

  async function shareView() {
    const href = viewShareHref(window.location.href, {
      view,
      layers,
      topicId: view === 'graph' ? focusedTopicId : null,
      shown: view === 'graph' && timelineProgress < 1 ? timelineSnap.visibleCount : null,
    });
    try {
      await navigator.clipboard.writeText(href);
    } catch {
      toast.error('Could not copy the link');
      return;
    }
    toast('Link copied', {
      description: usingOwnNotes
        ? 'It opens this view with the demo notes. Your own notes stay in this browser.'
        : 'It opens this view. Notes you moved stay in this browser.',
    });
  }

  function announceMove(noteId: string, topicId: string) {
    const title = notes.find((note) => note.id === noteId)?.title ?? 'Note';
    const topicName = topics.find((topic) => topic.id === topicId)?.name ?? 'topic';
    const message = `Moved ‘${title}’ to ${topicName}`;
    setLive(message);
    toast(message, { action: { label: 'Undo', onClick: () => undoAtlas() } });
  }

  function handleMoved(noteId: string, topicId: string) {
    moveNotes([noteId], topicId);
    announceMove(noteId, topicId);
    select(noteId);
  }

  function handleRecluster() {
    recluster();
    const message = 'Re-sorted. Your corrections stayed put.';
    setLive(message);
    toast(message, { action: { label: 'Undo', onClick: () => undoAtlas() } });
  }

  function handleMerged(sourceId: string, targetId: string) {
    const sourceName = topics.find((topic) => topic.id === sourceId)?.name ?? 'Topic';
    const targetName = topics.find((topic) => topic.id === targetId)?.name ?? 'topic';
    mergeTopics(sourceId, targetId);
    const message = `Merged ‘${sourceName}’ into ${targetName}`;
    setLive(message);
    toast(message, { action: { label: 'Undo', onClick: () => undoAtlas() } });
    select(targetId);
  }

  function choose(hit: SearchHit) {
    setPaletteOpen(false);
    select(hit.id);
    if (hit.kind === 'person' || hit.kind === 'tag') {
      setQuery(hit.label);
    } else {
      setQuery('');
    }
    showOnMap(hit.id);
  }

  function leaveCluster() {
    if (!focusedTopicRef.current) {
      return;
    }
    setFocusedTopicId(null);
    setLive('All notes');
  }

  function openCluster(id: string) {
    if (focusedTopicRef.current === id) {
      return;
    }
    setFocusedTopicId(id);
    setLegendOpen(false);
    setLayersOpen(false);
    const name = useAtlasStore.getState().topics.find((topic) => topic.id === id)?.name ?? 'Cluster';
    setLive(`${name}. Escape returns to all notes.`);
  }

  function fitGraph() {
    const leaving = focusedTopicRef.current !== null;
    graphRef.current?.fit();
    if (leaving) {
      setFocusedTopicId(null);
      setLive('All notes');
    }
  }

  function showOnMap(id: string) {
    graphRef.current?.focus(id);
    if (focusedTopicRef.current) {
      setFocusedTopicId(null);
    }
  }
  leaveClusterRef.current = leaveCluster;
  fitGraphRef.current = fitGraph;

  function toggleSource(source: NoteSource) {
    setSources((current) => {
      const all: NoteSource[] = ['meeting-notes', 'docs', 'journal', 'wiki', 'tasks'];
      const active = current ?? all;
      const next = active.includes(source)
        ? active.filter((item) => item !== source)
        : [...active, source];
      return next.length === all.length ? null : next;
    });
  }


  const handleNotesFile = async (file: File | undefined) => {
    if (!file) {
      return;
    }
    try {
      const loaded = await new FileSource(file).load();
      loadNotes(loaded);
      select(null);
      setFocusedTopicId(null);
      setSources(null);
      const count = loaded.notes.length;
      const message = `Loaded ${count} ${count === 1 ? 'note' : 'notes'} from ${file.name}`;
      toast(message, {
        description: loaded.assignments
          ? 'Topics and assignments come from the file.'
          : 'They wait in Unsorted. Drag them onto topics.',
      });
      setLive(message);
    } catch (error) {
      const reason =
        error instanceof NotesFileError ? error.message : 'The file could not be read.';
      toast.error('Notes not loaded', { description: reason });
      setLive(`Notes not loaded. ${reason}`);
    }
  };

  function dragHasFiles(event: DragEvent): boolean {
    const types = event.dataTransfer?.types;
    return Boolean(types && Array.from(types).includes('Files'));
  }

  function onFileDragEnter(event: DragEvent<HTMLDivElement>) {
    if (!dragHasFiles(event)) {
      return;
    }
    event.preventDefault();
    setFileOver(true);
    setMenuOpen(false);
  }

  function onFileDragOver(event: DragEvent<HTMLDivElement>) {
    if (!dragHasFiles(event)) {
      return;
    }
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
  }

  function onFileDragLeave(event: DragEvent<HTMLDivElement>) {
    const next = event.relatedTarget;
    if (next instanceof Node && event.currentTarget.contains(next)) {
      return;
    }
    setFileOver(false);
  }

  function onFileDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setFileOver(false);
    void handleNotesFile(event.dataTransfer.files?.[0]);
  }

  return (
    <div
      className="relative flex h-dvh overflow-hidden bg-background text-foreground"
      data-atlas-root
      data-note-url={urlReady ? 'ready' : 'pending'}
      onDragEnter={onFileDragEnter}
      onDragOver={onFileDragOver}
      onDragLeave={onFileDragLeave}
      onDrop={onFileDrop}
    >
      <ThemeSync />
      <Toaster
        theme={theme}
        position="bottom-center"
        offset={48}
        mobileOffset={{
          bottom: selectedId ? 'calc(min(62dvh, 560px) + 12px)' : 44,
        }}
        toastOptions={{
          style: {
            background: 'var(--elevated)',
            color: 'var(--foreground)',
            border: '1px solid var(--border)',
            fontSize: '14px',
          },
          classNames: {
            actionButton: 'min-h-11 px-3 sm:min-h-0',
          },
        }}
      />
      <div className="sr-only" aria-live="polite">{live}</div>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="relative flex h-12 shrink-0 items-center gap-1 px-2 text-[14px] lg:h-11 lg:gap-2 lg:px-3">
          {focusedTopic && focusedSwatch && view === 'graph' ? (
            <span
              aria-hidden
              className="atlas-crumb absolute inset-x-0 bottom-0 h-px"
              style={{ background: focusedSwatch.node }}
            />
          ) : null}
          <div className="flex min-w-0 items-center gap-1.5">
            {focusedTopic && focusedSwatch && view === 'graph' ? (
              <ClusterBreadcrumb
                name={focusedTopic.name}
                dot={focusedSwatch.node}
                label={focusedSwatch.label}
                onBack={leaveCluster}
              />
            ) : (
              <>
                <span className="truncate text-muted">Knowledge</span>
                <span className="shrink-0 text-muted">/</span>
                <span className="shrink-0">📄</span>
                <h1 className="truncate">Notes</h1>
              </>
            )}
          </div>
          <div className="ml-auto flex shrink-0 items-center gap-0.5 lg:gap-1">
            <span className="mr-2 hidden text-[13px] text-muted sm:inline">Edited just now</span>
            <button
              type="button"
              onClick={() => void shareView()}
              className="mr-1 h-11 rounded-md bg-accent-strong px-3 text-[14px] font-medium text-white lg:h-7"
            >
              Share
            </button>
            <button
              type="button"
              aria-label="Favorite"
              aria-pressed={favorite}
              title={favorite ? 'Remove from favorites' : 'Add to favorites'}
              onClick={toggleFavorite}
              className={`hidden size-11 place-items-center rounded-md hover:bg-hover sm:grid lg:size-7 ${
                favorite ? 'text-favorite' : 'text-muted hover:text-foreground'
              }`}
            >
              <Star size={15} fill={favorite ? 'currentColor' : 'none'} />
            </button>
            <button type="button" aria-label="Undo" onClick={() => undoAtlas()} className="grid size-11 place-items-center rounded-md text-muted hover:bg-hover hover:text-foreground lg:size-7">
              <Undo2 size={15} />
            </button>
            <button type="button" aria-label="Redo" onClick={() => redoAtlas()} className="grid size-11 place-items-center rounded-md text-muted hover:bg-hover hover:text-foreground lg:size-7">
              <Redo2 size={15} />
            </button>
            <button
              type="button"
              aria-label="Page actions"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((open) => !open)}
              className="grid size-11 place-items-center rounded-md text-muted hover:bg-hover hover:text-foreground lg:size-7"
            >
              <MoreHorizontal size={16} />
            </button>
          </div>
          {menuOpen ? (
            <>
              <button
                type="button"
                aria-label="Close menu"
                className="fixed inset-0 z-20 cursor-default"
                onClick={() => setMenuOpen(false)}
              />
              <div className="absolute top-10 right-3 z-30 w-56 rounded-md border border-border bg-elevated py-1 text-[14px] shadow-sm">
                <p className="px-3 pt-1.5 pb-1 text-[12px] text-muted">Sources</p>
                {SOURCES.map((source) => {
                  const on = sources === null || sources.includes(source);
                  return (
                    <button
                      key={source}
                      type="button"
                      aria-pressed={on}
                      onClick={() => toggleSource(source)}
                      className="flex h-8 w-full items-center gap-2 px-3 text-left hover:bg-hover"
                    >
                      <span
                        className={`size-3.5 rounded-sm border ${on ? 'border-accent bg-accent' : 'border-muted'}`}
                      />
                      {SOURCE_LABELS[source]}
                    </button>
                  );
                })}
                <div className="my-1 h-px bg-border" />
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    fileInputRef.current?.click();
                  }}
                  className="flex h-8 w-full items-center px-3 text-left hover:bg-hover"
                >
                  Load notes from file…
                </button>
                <a
                  href="/sample-notes.json"
                  download
                  onClick={() => setMenuOpen(false)}
                  className="flex h-8 w-full items-center px-3 text-left text-muted hover:bg-hover hover:text-foreground"
                >
                  Download a sample file
                </a>
                <button
                  type="button"
                  onClick={() => {
                    resetDemo();
                    setMenuOpen(false);
                    setFocusedTopicId(null);
                    setLive('Demo reset');
                  }}
                  className="flex h-8 w-full items-center px-3 text-left text-muted hover:bg-hover hover:text-foreground"
                >
                  {usingOwnNotes ? 'Back to the demo notes' : 'Reset demo'}
                </button>
              </div>
            </>
          ) : null}
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            aria-label="Notes file"
            className="hidden"
            onChange={(event) => {
              const input = event.currentTarget;
              void handleNotesFile(input.files?.[0]).finally(() => {
                input.value = '';
              });
            }}
          />
        </header>
        <main className="flex min-h-0 flex-1">
          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            <div className="flex shrink-0 flex-nowrap items-center gap-0.5 border-b border-border px-1.5 py-1 lg:flex-wrap lg:gap-2 lg:px-3 lg:py-2">
              <div className="flex items-center gap-0.5" role="tablist" aria-label="View">
                {VIEWS.map((item) => {
                  const Icon = item.icon;
                  const selected = view === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      onClick={() => {
                        setView(item.id);
                        if (item.id !== 'graph') {
                          setLegendOpen(false);
                          setLayersOpen(false);
                          setFocusedTopicId(null);
                        }
                      }}
                      className={`flex h-11 w-11 items-center justify-center gap-1.5 rounded-md text-[14px] sm:w-auto sm:px-2 lg:h-7 ${
                        selected ? 'bg-hover text-foreground' : 'text-muted hover:bg-hover hover:text-foreground'
                      }`}
                    >
                      <Icon size={14} />
                      <span className="max-sm:sr-only">{item.label}</span>
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={handleRecluster}
                aria-label="Re-sort"
                className="grid size-11 place-items-center rounded-md text-muted hover:bg-hover hover:text-foreground sm:hidden"
              >
                <RefreshCw size={15} />
              </button>
              <button
                type="button"
                onClick={handleRecluster}
                className="hidden h-7 items-center rounded-md px-2 text-[13px] text-muted hover:bg-hover hover:text-foreground sm:inline-flex lg:h-7"
              >
                Re-sort
              </button>
              <label className="ml-auto hidden h-11 min-w-0 flex-1 items-center gap-2 rounded-md px-2 hover:bg-hover sm:flex lg:h-7 lg:min-w-52 lg:max-w-sm">
                <Search size={13} className="shrink-0 text-muted" />
                <input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      setPaletteOpen(true);
                    }
                  }}
                  placeholder="Find a page, database, or property"
                  aria-label="Search notes"
                  className="w-full min-w-0 bg-transparent text-[13px] outline-none placeholder:text-muted"
                />
              </label>
              <button
                type="button"
                aria-label="Search notes"
                onClick={() => setPaletteOpen(true)}
                className="ml-auto grid size-11 place-items-center rounded-md text-muted hover:bg-hover hover:text-foreground sm:hidden"
              >
                <Search size={16} />
              </button>
              {view === 'graph' ? (
                <div className="flex items-center gap-0.5 lg:hidden">
                  <button
                    type="button"
                    aria-expanded={layersOpen}
                    aria-controls="atlas-layers-sheet"
                    onClick={() => {
                      setLegendOpen(false);
                      setLayersOpen((open) => !open);
                    }}
                    className="flex h-11 w-11 items-center justify-center gap-1.5 rounded-md text-[13px] text-muted hover:bg-hover hover:text-foreground sm:w-auto sm:px-2"
                  >
                    <SlidersHorizontal size={16} />
                    <span className="max-sm:sr-only">Layers</span>
                  </button>
                  <button
                    type="button"
                    aria-expanded={legendOpen}
                    aria-controls="atlas-legend-sheet"
                    onClick={() => {
                      setLayersOpen(false);
                      setLegendOpen((open) => !open);
                      if (!legendOpen) {
                        select(null);
                      }
                    }}
                    className={`flex h-11 w-11 items-center justify-center gap-1.5 rounded-md text-[13px] hover:bg-hover sm:w-auto sm:px-2 ${
                      legendOpen ? 'bg-hover text-foreground' : 'text-muted hover:text-foreground'
                    }`}
                  >
                    <Info size={16} />
                    <span className="max-sm:sr-only">Legend</span>
                  </button>
                  <button
                    type="button"
                    onClick={fitGraph}
                    className="flex h-11 w-11 items-center justify-center rounded-md text-[13px] text-muted hover:bg-hover hover:text-foreground sm:w-auto sm:px-2"
                  >
                    Fit
                  </button>
                </div>
              ) : null}
              {view === 'graph' ? (
                <div className="hidden lg:contents">
                  {LAYERS.map((layer) => {
                    const on = layers[layer.key];
                    return (
                      <button
                        key={layer.key}
                        type="button"
                        role="switch"
                        aria-checked={on}
                        onClick={() => toggleLayer(layer.key)}
                        className="flex h-7 items-center gap-1.5 rounded-md px-1.5 text-[13px] text-foreground hover:bg-hover"
                      >
                        <span
                          className={`relative h-3.5 w-6 shrink-0 rounded-full ${on ? 'bg-accent' : 'bg-border'}`}
                        >
                          <span
                            className={`absolute top-0.5 size-2.5 rounded-full bg-white ${on ? 'left-3' : 'left-0.5'}`}
                          />
                        </span>
                        {layer.label}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={fitGraph}
                    className="h-7 rounded-md px-2 text-[13px] text-muted hover:bg-hover hover:text-foreground"
                  >
                    Fit
                  </button>
                </div>
              ) : null}
            </div>
            <div className={view === 'graph' ? 'flex min-h-0 min-w-0 flex-1 flex-col' : 'hidden'}>
              <div className="relative min-h-0 flex-1">
                <GraphCanvas
                  ref={graphRef}
                  selectedId={selectedId}
                  query={query}
                  sources={sources}
                  onSelect={select}
                  onMoved={handleMoved}
                  onMerged={handleMerged}
                  onPinned={(id, x, y) => pinNode(id, x, y)}
                  onUnpinned={(id) => unpinNode(id)}
                  legendTopicId={legendTopicId}
                  activeTopicId={activeTopicId}
                  onGraphTopic={setGraphTopicId}
                  focusedTopicId={focusedTopicId}
                  onEnterCluster={openCluster}
                  timelineVisibleIds={timelineVisibleIds}
                />
                <div className="hidden lg:contents">
                  <Legend
                    activeTopicId={activeTopicId}
                    onHoverTopic={setLegendHoverId}
                    onFocusTopic={setLegendFocusId}
                    onOpenCluster={openCluster}
                    visibleNoteIds={timelineVisibleIds}
                  />
                </div>
                <p className="pointer-events-none absolute right-3 bottom-3 z-10 hidden max-w-[220px] text-right text-[12px] leading-4 text-muted lg:block">
                  Double-click a cluster to enter it. Click a note for details. Drag to move, scroll to zoom, click empty space to reset.
                </p>
              </div>
              <TimelineScrubber
                notes={notes}
                assignments={assignments}
                topics={topics}
                theme={theme}
                progress={timelineProgress}
                playing={timelinePlaying}
                onProgress={setTimelineProgress}
                onPlaying={setTimelinePlaying}
              />
              <p className="shrink-0 px-3 py-1.5 text-center text-[12px] leading-4 text-muted lg:hidden">
                Double-tap a cluster to open it. Tap a note, or drag it onto another topic.
              </p>
            </div>
            {view === 'graph' ? null : (
              <CollectionViews
                view={view}
                query={query}
                sources={sources}
                selectedId={selectedId}
                onSelect={(id) => {
                  select(id);
                  showOnMap(id);
                }}
              />
            )}
          </div>
          <Inspector
            selectedId={selectedId}
            onSelect={(id) => {
              select(id);
              showOnMap(id);
            }}
            onClose={() => select(null)}
          />
        </main>
        <SiteFooter />
      </div>
      <MapSheet open={layersOpen && view === 'graph'} label="Layers" onClose={() => setLayersOpen(false)}>
        <ul className="flex flex-col">
          {LAYERS.map((layer) => {
            const on = layers[layer.key];
            return (
              <li key={layer.key}>
                <button
                  type="button"
                  role="switch"
                  aria-checked={on}
                  onClick={() => toggleLayer(layer.key)}
                  className="flex min-h-11 w-full items-center gap-3 rounded-md px-1 text-left text-[14px] hover:bg-hover"
                >
                  <span className={`relative h-5 w-9 shrink-0 rounded-full ${on ? 'bg-accent' : 'bg-border'}`}>
                    <span className={`absolute top-0.5 size-4 rounded-full bg-white ${on ? 'left-4' : 'left-0.5'}`} />
                  </span>
                  {layer.label}
                </button>
              </li>
            );
          })}
        </ul>
        <button
          type="button"
          onClick={fitGraph}
          className="mt-2 flex min-h-11 w-full items-center rounded-md px-1 text-left text-[14px] text-muted hover:bg-hover hover:text-foreground"
        >
          Fit the graph
        </button>
      </MapSheet>
      <MapSheet open={legendOpen && view === 'graph'} label="Legend" onClose={() => setLegendOpen(false)}>
        <Legend
          placement="sheet"
          activeTopicId={activeTopicId}
          onHoverTopic={setLegendHoverId}
          onFocusTopic={setLegendFocusId}
          onOpenCluster={openCluster}
          visibleNoteIds={timelineVisibleIds}
        />
      </MapSheet>
      <CommandPalette
        open={paletteOpen}
        query={query}
        onQuery={setQuery}
        onClose={() => setPaletteOpen(false)}
        onChoose={choose}
      />
      {fileOver ? (
        <div className="pointer-events-none absolute inset-3 z-50 flex items-center justify-center rounded-lg border-2 border-dashed border-accent bg-background/80">
          <p className="text-[16px] font-medium text-foreground">Drop your notes</p>
        </div>
      ) : null}
    </div>
  );
}
