# Project

Working notes for Knowledge Atlas. The README is the public explanation.

## What it is

A dark page of notes the AI has already sorted. Graph, List and Folder show the same notes. A correction in one shows up in the others. Doubt is drawn on the map: under 60% confidence the note gets a dashed ring. A note you move is locked (`origin: 'user'`, `locked: true`) so a later re-sort has to leave it alone.

## Hosting

Cloudflare Pages at https://atlas.sergushkin.dev. Static export only. Build command is `pnpm run build`, output directory is `out`. No server code allowed.

## Where things live

- `components/shell/AtlasShell.tsx` is the page. Dropping a JSON notes file on it loads those notes the same way as **Load notes from file…**. While the file is over the page, a dashed area reads "Drop your notes". A file that is not valid notes shows the same error as the file picker. Below 1024px the toolbar is one row: layer switches and the legend move into sheets, and the note peek is a bottom sheet under 640px (a side sheet from there up to 1024px). A finger can still drag a note onto another cluster.
- `lib/arrival.ts` fades notes that land in Unsorted, one after another. `prefers-reduced-motion: reduce` shows them at once.
- `components/graph/GraphCanvas.tsx` draws the graph and owns drag, drop, and the paint loop.
- `components/graph/Legend.tsx` lists the clusters. Hover or keyboard focus there, or hover a cluster on the graph, and the two stay in step. The note count rolls. `lib/graph/clusterFocus.ts` eases that fade and picks the cluster under the pointer.
- `components/graph/TimelineScrubber.tsx` sits under the map. Play walks the notes in creation order. `lib/timeline.ts` decides which notes are on the map. A new note merges into its cluster with a short neck (`lib/graph/mergeBubble.ts`). `prefers-reduced-motion: reduce` snaps the notes in and skips the neck.
- `lib/graph/clusterLabel.ts` places a cluster's name tag and works out the camera that fits the whole map.
- `lib/graph/hulls.ts` builds a cluster membrane and paints the soap-bubble outline.
- `lib/graph/motion.ts` flies a moved note and eases those outlines.
- `lib/graph/forces.ts` pulls a note toward its topic hub.
- `lib/actions.ts` and `lib/store.ts` store the move, the lock, undo, and re-sort.
- `components/inspector/Inspector.tsx` is the side peek. Picking a topic there calls the same move as a drag. Cluster chips under the topic move the note in one click, and Undo on the toast puts it back. The peek labels AI confidence High or Uncertain from the stored score, using the same 60% line as the dashed ring (`lib/confidence.ts`). The open note is also kept in the address bar (`lib/noteLink.ts`).

## What is done

Hovering a topic in the legend, or focusing it from the keyboard, brightens that cluster's outline and fades the others. The note count at the top of the legend rolls to how many notes sit in that topic. Hovering the cluster on the graph (the hub, a note in it, or the space inside the outline) lights the same legend row and rolls the same count. `prefers-reduced-motion: reduce` snaps the fade and the count.

Double-click a cluster's membrane, or press Enter on its legend row, and the camera eases into that cluster. The other clusters lose their fill and notes and stay as colored outlines. The top of the page reads All notes → that cluster. All notes, Fit, or Escape (when the peek and menus are closed) eases back to the whole map. On a phone the same thing is a double-tap, or Enter in the legend sheet. `prefers-reduced-motion: reduce` jumps the camera instead of easing it. Search hits outside the open cluster stay visible.

The open note stays in the address, so a reload or a shared link opens that note with the peek open. Choosing a note writes `?note=` and the note id with `history.replaceState`. A slug of the title works in that same place: `?note=hiring-sync` opens Hiring sync. An id that matches nothing is ignored and the peek stays shut. Closing the peek takes the query off the address.

**Copy link** in the note peek copies that address. The label reads Copied, then goes back to Copy link. The link reopens a note the page already has. **Share** in the top bar copies a link to what is on screen: the view, the layers, the open cluster, the point on the timeline, and the open note (`lib/viewLink.ts`). Opening it sets that view once and then drops those parts from the address, so the address never describes a view that has changed. Your own notes and corrections are not in the link, and the message says so. The star beside it marks the page as a favorite and is remembered in this browser.

On a narrow window the graph is the whole canvas. The legend starts closed, behind a Legend control, and the layer switches sit in a Layers sheet, so neither covers the clusters. Under 640px the peek is a bottom sheet: the reason, the topic list, and Undo in the top bar are all reachable with a finger. From 640px to 1024px the peek is a side sheet under the top bar. List and Folder rows stay inside the width. `prefers-reduced-motion: reduce` shows the sheet in place, with no slide. Open in Notion is unchanged.

Cluster names are small tags painted after every node, on the lower rim of the membrane, so no note covers them and they do not cover their own notes. The whole map is in view from the first frame: the camera follows the layout until it settles, or until you touch the map. That fit and the Fit button keep every cluster and its name inside the canvas. On a desktop the map stays clear of the legend on the left and the minimap on the right, on a tablet it starts below the minimap.

## Motion

Changing a note's topic used to update membership immediately. The note was still sitting in the old cluster, so the new membrane spiked across the map to include it and the old one collapsed. Both outlines popped.

Now the note lifts off and travels a curve to a seat on the near side of the new hub. The curve is a quadratic arc, bowed upward. A spring moves it along that arc, so it eases out and settles instead of sliding at one speed. For that flight it belongs to neither membrane: the one it left can close, and the one it is joining does not stretch out to meet it in mid-air. When it lands, it is part of the new cluster and the outline eases open around it.

Membranes ease even when the corner count changes. Each outline is resampled to a fixed ring of points around its center, and those points spring toward the new ring. A shape with a different number of corners can then ease instead of swapping.

`prefers-reduced-motion: reduce` skips the arc and the membrane spring. The note changes cluster at once. The same setting skips the fade-in of notes just loaded into Unsorted.

The note takes the new topic's color when it leaves. The flight is the part that shows where it came from.

Any topic change flies, including undo, merge, and re-sort. Open: whether a merge or a re-sort should fly every note.

## Deliberately not built

Notion sync, real model calls, editing note text, sharing. Same list as the README.
