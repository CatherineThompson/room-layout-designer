# Room Layout Designer

A browser-based tool for planning furniture arrangement in a room. No build step, no
dependencies, no server — open `index.html` in a browser.

```
open index.html
```

## Model

All geometry is stored in **inches**. An item's `x`/`y` is its **center**, measured from
the room's inner top-left corner; `rot` is degrees clockwise. The room is drawn at
`scale` px/inch, derived from a fit-to-viewport factor times the zoom level.

## Using it

**Room** — enter width and depth. The fields accept `12' 6"`, `12.5ft`, or a bare number
of inches. Everything is re-clamped into the new bounds when the room shrinks.

**Adding** — pick a preset (common sofas, beds, tables, rugs) to fill in the name and
size, or type your own. *Add furniture* and *Add rug* place the item at room center.

**Moving** — drag an item. Positions snap to a 1" grid and grab a wall within 3".
Hold **Alt** while dragging to bypass snapping entirely.

**Rotating** — drag the round handle above a selected item, use the ±90° buttons, or
press **R** / **Shift+R** for ±15°. Free rotation snaps to 15° increments.

**Resizing** — drag the square corner handle, or type exact dimensions in the properties
panel. Resizing holds the opposite corner fixed, so the item grows away from that corner
rather than from its center. Minimum size is 4".

**Rugs** — rugs are a separate layer that always paints beneath furniture, so a rug can
never cover a chair no matter what order things were added in. Any item can be switched
between furniture and rug with the *Layer* dropdown. *Front* / *Back* reorder an item
within its own layer.

**Dark mode** — the app follows the system or browser dark mode setting
(`prefers-color-scheme`); there is no in-app toggle. Item colours stay the same in both themes.

## Shortcuts

| Key | Action |
| --- | --- |
| Arrows | Nudge 1" (Shift: 6") |
| R / Shift+R | Rotate ±15° |
| Alt (held) | Bypass snapping while dragging |
| Ctrl/Cmd+D | Duplicate |
| Delete | Delete selected |
| Esc | Deselect |

## Saving

The layout autosaves to `localStorage` on every change and reloads on open. **Export**
writes a `room-layout.json` you can keep or share; **Import** reads one back.

## Files

| File | Contents |
| --- | --- |
| `index.html` | Markup — toolbar, sidebar panels, stage |
| `styles.css` | All styling, including the dark theme |
| `app.js` | State, unit parsing, geometry, drag/rotate/resize, persistence |
