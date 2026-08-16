/* Room Layout Designer
 * All geometry is stored in inches. x/y are the item's CENTER, measured from
 * the room's inner top-left corner. rot is degrees clockwise.
 */

const $ = (sel, root = document) => root.querySelector(sel);
const STORE_KEY = 'room-layout-v1';
const MIN_SIZE = 4;      // inches
const WALL_SNAP = 3;     // inches — distance at which an item grabs a wall
const GRID_IN = 12;      // inches per grid square

/* ---------------------------------------------------------------- presets */

const PRESETS = [
  { group: 'Seating', items: [
    ['Sofa', 84, 36], ['Loveseat', 60, 36], ['Sectional', 102, 78],
    ['Armchair', 34, 34], ['Recliner', 38, 40], ['Ottoman', 30, 20],
    ['Bench', 48, 16],
  ]},
  { group: 'Tables', items: [
    ['Coffee table', 48, 24], ['Side table', 22, 22], ['Console table', 54, 16],
    ['Dining table', 72, 40], ['Round dining table', 48, 48], ['Desk', 60, 30],
    ['Nightstand', 24, 18],
  ]},
  { group: 'Bedroom', items: [
    ['Twin bed', 38, 75], ['Full bed', 54, 75], ['Queen bed', 60, 80],
    ['King bed', 76, 80], ['Dresser', 60, 20], ['Wardrobe', 48, 24],
  ]},
  { group: 'Storage & other', items: [
    ['Bookshelf', 36, 12], ['Media console', 60, 18], ['Cabinet', 36, 18],
    ['Piano (upright)', 58, 25], ['Dining chair', 18, 18], ['Floor lamp', 14, 14],
  ]},
  { group: 'Rugs', items: [
    ['Rug 5×8', 60, 96], ['Rug 6×9', 72, 108], ['Rug 8×10', 96, 120],
    ['Rug 9×12', 108, 144], ['Runner 2.5×8', 30, 96],
  ]},
];

const FURN_COLORS = ['#c9a227', '#9a7b4f', '#7e9aa6', '#a4886d', '#8d9b6a', '#b4746a', '#7f7f98'];
const RUG_COLORS  = ['#c3d0d8', '#d8c9b8', '#cbd5c0', '#dcc7cd', '#c9c5da'];

/* ---------------------------------------------------------------- state */

const state = {
  room: { w: 144, d: 168 },
  items: [],
  selected: null,
  zoom: 1,
  grid: true,
  snap: true,
};

let scale = 1;      // px per inch, = fitScale * zoom
let fitScale = 1;
let seq = 1;

const els = new Map();  // item id -> DOM element

/* ---------------------------------------------------------------- units */

/** Parse a length into inches. Accepts: 150, 150in, 12', 12'6", 12.5ft, 12 6 */
function parseLen(raw) {
  if (raw == null) return NaN;
  const s = String(raw).trim().toLowerCase().replace(/[”″]/g, '"').replace(/[’′]/g, "'");
  if (!s) return NaN;

  // 12'6"  |  12' 6  |  12 ft 6 in
  let m = s.match(/^(-?[\d.]+)\s*(?:'|ft|feet|f)\s*(?:([\d.]+)\s*(?:"|in|inch|inches)?)?$/);
  if (m) return (parseFloat(m[1]) || 0) * 12 + (parseFloat(m[2]) || 0);

  // bare number, optionally with an inch mark
  m = s.match(/^(-?[\d.]+)\s*(?:"|in|inch|inches)?$/);
  if (m) return parseFloat(m[1]);

  // "12 6" -> 12'6"
  m = s.match(/^(-?[\d.]+)\s+([\d.]+)$/);
  if (m) return parseFloat(m[1]) * 12 + parseFloat(m[2]);

  return NaN;
}

/** Format inches as 12' 6" (or 8" when under a foot). */
function fmtLen(inches) {
  const neg = inches < 0;
  const total = Math.round(Math.abs(inches) * 10) / 10;
  const ft = Math.floor(total / 12);
  let inch = Math.round((total - ft * 12) * 10) / 10;
  let feet = ft;
  if (inch >= 12) { feet += 1; inch -= 12; }
  const inchStr = (Number.isInteger(inch) ? inch : inch.toFixed(1)) + '"';
  const out = feet > 0 ? `${feet}' ${inchStr}` : inchStr;
  return (neg ? '-' : '') + out;
}

const fmtShort = (n) => `${Math.round(n * 10) / 10}"`;

/* ---------------------------------------------------------------- geometry */

/** Half-extents of an item's axis-aligned bounding box, accounting for rotation. */
function halfExtents(item) {
  const r = item.rot * Math.PI / 180;
  const c = Math.abs(Math.cos(r)), s = Math.abs(Math.sin(r));
  return {
    x: (item.w / 2) * c + (item.d / 2) * s,
    y: (item.w / 2) * s + (item.d / 2) * c,
  };
}

/** Rotate a local-space point by the item's rotation. */
function rotatePt(x, y, deg) {
  const r = deg * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
  return { x: x * c - y * s, y: x * s + y * c };
}

/* ---------------------------------------------------------------- items */

function makeItem(name, w, d, type = 'furniture') {
  const pool = type === 'rug' ? RUG_COLORS : FURN_COLORS;
  return {
    id: `i${seq++}`,
    name,
    type,
    w, d,
    x: state.room.w / 2,
    y: state.room.d / 2,
    rot: 0,
    color: pool[seq % pool.length],
  };
}

function addItem(item) {
  // Rugs sit at the bottom of the stack, furniture on top.
  if (item.type === 'rug') {
    const lastRug = state.items.reduce((n, it, i) => (it.type === 'rug' ? i + 1 : n), 0);
    state.items.splice(lastRug, 0, item);
  } else {
    state.items.push(item);
  }
  state.selected = item.id;
  save();
  render();
  return item;
}

const getItem = (id) => state.items.find((i) => i.id === id);
const selectedItem = () => getItem(state.selected);

function deleteItem(id) {
  const i = state.items.findIndex((it) => it.id === id);
  if (i < 0) return;
  state.items.splice(i, 1);
  if (state.selected === id) state.selected = null;
  save();
  render();
}

/** Keep the array ordered rugs-first so rugs never paint over furniture. */
function normalizeOrder() {
  const rugs = state.items.filter((i) => i.type === 'rug');
  const furn = state.items.filter((i) => i.type !== 'rug');
  state.items = [...rugs, ...furn];
}

/* ---------------------------------------------------------------- snapping */

function snapPosition(item, cx, cy, bypass) {
  if (bypass || !state.snap) return { x: cx, y: cy };

  const h = halfExtents(item);
  let x = Math.round(cx), y = Math.round(cy);   // 1" grid

  // Grab walls when close.
  if (Math.abs(x - h.x) < WALL_SNAP) x = h.x;
  if (Math.abs(state.room.w - h.x - x) < WALL_SNAP) x = state.room.w - h.x;
  if (Math.abs(y - h.y) < WALL_SNAP) y = h.y;
  if (Math.abs(state.room.d - h.y - y) < WALL_SNAP) y = state.room.d - h.y;

  return { x, y };
}

function clampToRoom(cx, cy) {
  return {
    x: Math.min(Math.max(cx, 0), state.room.w),
    y: Math.min(Math.max(cy, 0), state.room.d),
  };
}

/* ---------------------------------------------------------------- rendering */

const stageEl = $('#stage');
const roomEl = $('#room');
const stageInner = $('#stage-inner');

/* Room chrome that eats stage space: 48px padding each side, the 26px ruler
 * gutter, 8px of wall border, plus a little slack so fitting never itself
 * summons a scrollbar (which would shrink the stage and re-trigger the fit). */
const CHROME_X = 48 * 2 + 26 + 8 + 16;
const CHROME_Y = 48 * 2 + 26 + 8 + 16;

function computeFit() {
  const availW = Math.max(stageEl.clientWidth - CHROME_X, 120);
  const availH = Math.max(stageEl.clientHeight - CHROME_Y, 120);
  fitScale = Math.min(availW / state.room.w, availH / state.room.d);
  if (!Number.isFinite(fitScale) || fitScale <= 0) fitScale = 1;
}

function render() {
  scale = fitScale * state.zoom;

  roomEl.style.width = state.room.w * scale + 'px';
  roomEl.style.height = state.room.d * scale + 'px';
  roomEl.classList.toggle('grid', state.grid);
  roomEl.style.backgroundSize = `${GRID_IN * scale}px ${GRID_IN * scale}px`;

  $('#dim-top').textContent = fmtLen(state.room.w);
  $('#dim-left').textContent = fmtLen(state.room.d);
  $('#zoom-label').textContent = Math.round(state.zoom * 100) + '%';
  $('#room-area').textContent =
    `${fmtLen(state.room.w)} × ${fmtLen(state.room.d)} · ` +
    `${Math.round(state.room.w * state.room.d / 144)} sq ft`;

  renderItems();
  renderList();
  renderProps();
}

function renderItems() {
  const live = new Set();

  state.items.forEach((item, index) => {
    live.add(item.id);
    let el = els.get(item.id);

    if (!el) {
      el = document.createElement('div');
      el.className = 'item';
      el.dataset.id = item.id;
      el.innerHTML =
        '<div class="label"></div>' +
        '<div class="front"></div>' +
        '<div class="handle rotate"></div>' +
        '<div class="handle resize"></div>';
      roomEl.appendChild(el);
      els.set(item.id, el);
    }

    const w = item.w * scale, d = item.d * scale;
    el.style.width = w + 'px';
    el.style.height = d + 'px';
    el.style.left = (item.x * scale - w / 2) + 'px';
    el.style.top = (item.y * scale - d / 2) + 'px';
    el.style.transform = `rotate(${item.rot}deg)`;
    el.style.background = item.color;
    el.style.zIndex = String(10 + index);
    el.classList.toggle('rug', item.type === 'rug');
    el.classList.toggle('sel', item.id === state.selected);
    el.querySelector('.label').innerHTML =
      `${escapeHtml(item.name)}<span class="dims">${fmtShort(item.w)} × ${fmtShort(item.d)}</span>`;
  });

  // Drop elements for items that no longer exist.
  for (const [id, el] of els) {
    if (!live.has(id)) { el.remove(); els.delete(id); }
  }
}

function renderList() {
  const ul = $('#item-list');
  ul.innerHTML = '';
  $('#item-count').textContent = state.items.length;

  if (!state.items.length) {
    ul.innerHTML = '<li class="empty">Nothing placed yet</li>';
    return;
  }

  // Show furniture first in the list — it reads more naturally than paint order.
  [...state.items].reverse().forEach((item) => {
    const li = document.createElement('li');
    li.className = item.id === state.selected ? 'sel' : '';
    li.innerHTML =
      `<span class="swatch" style="background:${item.color}"></span>` +
      `<span class="nm">${escapeHtml(item.name)}${item.type === 'rug' ? ' <span class="sz">(rug)</span>' : ''}</span>` +
      `<span class="sz">${fmtShort(item.w)}×${fmtShort(item.d)}</span>` +
      `<button class="rm" title="Delete">×</button>`;

    li.addEventListener('click', (e) => {
      if (e.target.classList.contains('rm')) { deleteItem(item.id); return; }
      state.selected = item.id;
      render();
    });
    ul.appendChild(li);
  });
}

function renderProps() {
  const item = selectedItem();
  const panel = $('#props-panel');
  panel.hidden = !item;
  if (!item) return;

  $('#props-kind').textContent = item.type === 'rug' ? 'rug' : 'furniture';
  setVal('#p-name', item.name);
  setVal('#p-w', fmtShort(item.w));
  setVal('#p-d', fmtShort(item.d));
  setVal('#p-x', fmtShort(item.x));
  setVal('#p-y', fmtShort(item.y));
  setVal('#p-rot', Math.round(item.rot));
  $('#p-color').value = item.color;
  $('#p-type').value = item.type;
}

/** Write a value into an input unless the user is typing in it. */
function setVal(sel, v) {
  const el = $(sel);
  if (document.activeElement !== el) el.value = v;
}

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ---------------------------------------------------------------- readout */

let readoutEl = null;

function showReadout(text, e) {
  if (!readoutEl) {
    readoutEl = document.createElement('div');
    readoutEl.className = 'readout';
    document.body.appendChild(readoutEl);
  }
  readoutEl.textContent = text;
  readoutEl.style.left = e.clientX + 14 + 'px';
  readoutEl.style.top = e.clientY + 16 + 'px';
}

function hideReadout() {
  if (readoutEl) { readoutEl.remove(); readoutEl = null; }
}

/* ---------------------------------------------------------------- interaction */

function clientToRoom(e) {
  const r = roomEl.getBoundingClientRect();
  return { x: (e.clientX - r.left) / scale, y: (e.clientY - r.top) / scale };
}

let drag = null;

roomEl.addEventListener('pointerdown', (e) => {
  const el = e.target.closest('.item');
  if (!el) { state.selected = null; render(); return; }

  const item = getItem(el.dataset.id);
  if (!item) return;

  state.selected = item.id;
  render();

  const p = clientToRoom(e);
  const mode = e.target.classList.contains('handle')
    ? (e.target.classList.contains('rotate') ? 'rotate' : 'resize')
    : 'move';

  drag = {
    mode,
    id: item.id,
    start: p,
    ox: p.x - item.x,
    oy: p.y - item.y,
    startRot: item.rot,
    startW: item.w,
    startD: item.d,
    // Fixed anchor for resizing: the corner opposite the handle, in room space.
    anchor: (() => {
      const v = rotatePt(-item.w / 2, -item.d / 2, item.rot);
      return { x: item.x + v.x, y: item.y + v.y };
    })(),
    // Angle from item center to pointer at grab time, for rotation deltas.
    grabAngle: Math.atan2(p.y - item.y, p.x - item.x) * 180 / Math.PI,
  };

  el.setPointerCapture(e.pointerId);
  e.preventDefault();
});

roomEl.addEventListener('pointermove', (e) => {
  if (!drag) return;
  const item = getItem(drag.id);
  if (!item) return;

  const p = clientToRoom(e);
  const bypass = e.altKey;

  if (drag.mode === 'move') {
    const raw = clampToRoom(p.x - drag.ox, p.y - drag.oy);
    const snapped = snapPosition(item, raw.x, raw.y, bypass);
    item.x = snapped.x;
    item.y = snapped.y;
    showReadout(`${fmtLen(item.x)}, ${fmtLen(item.y)}`, e);

  } else if (drag.mode === 'rotate') {
    const ang = Math.atan2(p.y - item.y, p.x - item.x) * 180 / Math.PI;
    let rot = drag.startRot + (ang - drag.grabAngle);
    if (state.snap && !bypass) rot = Math.round(rot / 15) * 15;
    item.rot = ((rot % 360) + 360) % 360;
    showReadout(`${Math.round(item.rot)}°`, e);

  } else {
    // Resize from the grabbed corner, holding the opposite corner fixed.
    const dx = p.x - drag.anchor.x, dy = p.y - drag.anchor.y;
    const local = rotatePt(dx, dy, -item.rot);
    let w = Math.max(local.x, MIN_SIZE);
    let d = Math.max(local.y, MIN_SIZE);
    if (state.snap && !bypass) { w = Math.round(w); d = Math.round(d); }
    item.w = w;
    item.d = d;
    const c = rotatePt(w / 2, d / 2, item.rot);
    item.x = drag.anchor.x + c.x;
    item.y = drag.anchor.y + c.y;
    showReadout(`${fmtLen(item.w)} × ${fmtLen(item.d)}`, e);
  }

  renderItems();
  renderProps();
});

function endDrag(e) {
  if (!drag) return;
  drag = null;
  hideReadout();
  save();
  render();
  if (e && e.pointerId != null) {
    const el = els.get(state.selected);
    if (el && el.hasPointerCapture?.(e.pointerId)) el.releasePointerCapture(e.pointerId);
  }
}

roomEl.addEventListener('pointerup', endDrag);
roomEl.addEventListener('pointercancel', endDrag);

/* ---------------------------------------------------------------- keyboard */

document.addEventListener('keydown', (e) => {
  const tag = document.activeElement?.tagName;
  if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;

  const item = selectedItem();

  if (e.key === 'Escape') { state.selected = null; render(); return; }
  if (!item) return;

  const step = e.shiftKey ? 6 : 1;
  let handled = true;

  switch (e.key) {
    case 'ArrowLeft':  item.x -= step; break;
    case 'ArrowRight': item.x += step; break;
    case 'ArrowUp':    item.y -= step; break;
    case 'ArrowDown':  item.y += step; break;
    case 'r': case 'R':
      item.rot = ((item.rot + (e.shiftKey ? -15 : 15)) % 360 + 360) % 360;
      break;
    case 'Delete': case 'Backspace':
      deleteItem(item.id);
      e.preventDefault();
      return;
    case 'd': case 'D':
      if (e.ctrlKey || e.metaKey) { duplicate(); e.preventDefault(); return; }
      handled = false;
      break;
    default:
      handled = false;
  }

  if (!handled) return;
  const c = clampToRoom(item.x, item.y);
  item.x = c.x; item.y = c.y;
  e.preventDefault();
  save();
  render();
});

/* ---------------------------------------------------------------- actions */

function duplicate() {
  const item = selectedItem();
  if (!item) return;
  const copy = { ...item, id: `i${seq++}`, x: item.x + 12, y: item.y + 12 };
  const c = clampToRoom(copy.x, copy.y);
  copy.x = c.x; copy.y = c.y;
  addItem(copy);
}

function setRoomFromInputs() {
  const w = parseLen($('#room-w').value);
  const d = parseLen($('#room-d').value);
  if (Number.isFinite(w) && w > 12) state.room.w = w;
  if (Number.isFinite(d) && d > 12) state.room.d = d;
  $('#room-w').value = fmtLen(state.room.w);
  $('#room-d').value = fmtLen(state.room.d);
  state.items.forEach((it) => {
    const c = clampToRoom(it.x, it.y);
    it.x = c.x; it.y = c.y;
  });
  computeFit();
  save();
  render();
}

/* ---------------------------------------------------------------- wiring */

function buildPresetMenu() {
  const sel = $('#preset');
  sel.innerHTML = '<option value="">Custom…</option>';
  PRESETS.forEach((g) => {
    const og = document.createElement('optgroup');
    og.label = g.group;
    g.items.forEach(([name, w, d]) => {
      const o = document.createElement('option');
      o.value = `${name}|${w}|${d}`;
      o.textContent = `${name} — ${fmtShort(w)} × ${fmtShort(d)}`;
      og.appendChild(o);
    });
    sel.appendChild(og);
  });

  sel.addEventListener('change', () => {
    if (!sel.value) return;
    const [name, w, d] = sel.value.split('|');
    $('#add-name').value = name;
    $('#add-w').value = w;
    $('#add-d').value = d;
  });
}

function addFromInputs(type) {
  const name = $('#add-name').value.trim() || (type === 'rug' ? 'Rug' : 'Furniture');
  const w = parseLen($('#add-w').value);
  const d = parseLen($('#add-d').value);
  if (!Number.isFinite(w) || !Number.isFinite(d) || w < MIN_SIZE || d < MIN_SIZE) {
    alert(`Enter a width and depth of at least ${MIN_SIZE}".`);
    return;
  }
  addItem(makeItem(name, w, d, type));
}

$('#btn-add').addEventListener('click', () => addFromInputs('furniture'));
$('#btn-add-rug').addEventListener('click', () => addFromInputs('rug'));

$('#room-w').addEventListener('change', setRoomFromInputs);
$('#room-d').addEventListener('change', setRoomFromInputs);

// Property panel — length fields accept the same formats as the room fields.
const bindLen = (sel, key) => {
  $(sel).addEventListener('change', () => {
    const item = selectedItem();
    if (!item) return;
    const v = parseLen($(sel).value);
    if (Number.isFinite(v)) {
      item[key] = (key === 'w' || key === 'd') ? Math.max(v, MIN_SIZE) : v;
      if (key === 'x' || key === 'y') {
        const c = clampToRoom(item.x, item.y);
        item.x = c.x; item.y = c.y;
      }
    }
    save();
    render();
  });
};

['w', 'd', 'x', 'y'].forEach((k) => bindLen(`#p-${k}`, k));

$('#p-name').addEventListener('input', () => {
  const item = selectedItem();
  if (!item) return;
  item.name = $('#p-name').value;
  save();
  renderItems();
  renderList();
});

$('#p-rot').addEventListener('change', () => {
  const item = selectedItem();
  if (!item) return;
  const v = parseFloat($('#p-rot').value);
  if (Number.isFinite(v)) item.rot = ((v % 360) + 360) % 360;
  save();
  render();
});

$('#p-color').addEventListener('input', () => {
  const item = selectedItem();
  if (!item) return;
  item.color = $('#p-color').value;
  save();
  renderItems();
  renderList();
});

$('#p-type').addEventListener('change', () => {
  const item = selectedItem();
  if (!item) return;
  item.type = $('#p-type').value;
  normalizeOrder();
  save();
  render();
});

const rotateBy = (deg) => {
  const item = selectedItem();
  if (!item) return;
  item.rot = ((item.rot + deg) % 360 + 360) % 360;
  save();
  render();
};

$('#btn-rot-l').addEventListener('click', () => rotateBy(-90));
$('#btn-rot-r').addEventListener('click', () => rotateBy(90));
$('#btn-dup').addEventListener('click', duplicate);
$('#btn-del').addEventListener('click', () => state.selected && deleteItem(state.selected));

$('#btn-center').addEventListener('click', () => {
  const item = selectedItem();
  if (!item) return;
  item.x = state.room.w / 2;
  item.y = state.room.d / 2;
  save();
  render();
});

// Front/Back reorder within the item's own layer (rugs stay below furniture).
const reorder = (toFront) => {
  const item = selectedItem();
  if (!item) return;
  const i = state.items.indexOf(item);
  state.items.splice(i, 1);
  const peers = state.items.filter((it) => (it.type === 'rug') === (item.type === 'rug'));
  const at = toFront
    ? (peers.length ? state.items.indexOf(peers[peers.length - 1]) + 1 : state.items.length)
    : (peers.length ? state.items.indexOf(peers[0]) : 0);
  state.items.splice(at, 0, item);
  normalizeOrder();
  save();
  render();
};

$('#btn-front').addEventListener('click', () => reorder(true));
$('#btn-back').addEventListener('click', () => reorder(false));

$('#opt-grid').addEventListener('change', (e) => { state.grid = e.target.checked; save(); render(); });
$('#opt-snap').addEventListener('change', (e) => { state.snap = e.target.checked; save(); });

const setZoom = (z) => {
  state.zoom = Math.min(Math.max(z, 0.25), 4);
  save();
  render();
};

$('#btn-zoom-in').addEventListener('click', () => setZoom(state.zoom * 1.25));
$('#btn-zoom-out').addEventListener('click', () => setZoom(state.zoom / 1.25));
$('#btn-fit').addEventListener('click', () => { computeFit(); setZoom(1); });

/* ---------------------------------------------------------------- persistence */

function save() {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify({
      room: state.room, items: state.items,
      zoom: state.zoom, grid: state.grid, snap: state.snap,
    }));
  } catch { /* storage unavailable — the app still works for this session */ }
}

function load() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return false;
    applyData(JSON.parse(raw));
    return true;
  } catch {
    return false;
  }
}

function applyData(data) {
  if (!data || typeof data !== 'object') return;
  if (data.room && data.room.w > 0 && data.room.d > 0) state.room = data.room;
  if (Array.isArray(data.items)) state.items = data.items;
  if (typeof data.zoom === 'number') state.zoom = data.zoom;
  if (typeof data.grid === 'boolean') state.grid = data.grid;
  if (typeof data.snap === 'boolean') state.snap = data.snap;

  normalizeOrder();
  state.selected = null;
  seq = state.items.reduce((m, it) => Math.max(m, parseInt(String(it.id).slice(1), 10) || 0), 0) + 1;
}

$('#btn-export').addEventListener('click', () => {
  const blob = new Blob(
    [JSON.stringify({ room: state.room, items: state.items }, null, 2)],
    { type: 'application/json' }
  );
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'room-layout.json';
  a.click();
  URL.revokeObjectURL(a.href);
});

$('#btn-import').addEventListener('click', () => $('#file-import').click());

$('#file-import').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    applyData(JSON.parse(await file.text()));
    syncInputs();
    computeFit();
    save();
    render();
  } catch {
    alert('That file could not be read as a layout.');
  }
  e.target.value = '';
});

$('#btn-clear').addEventListener('click', () => {
  if (!state.items.length || confirm('Remove every item from the room?')) {
    state.items = [];
    state.selected = null;
    save();
    render();
  }
});

/* ---------------------------------------------------------------- startup */

function syncInputs() {
  $('#room-w').value = fmtLen(state.room.w);
  $('#room-d').value = fmtLen(state.room.d);
  $('#opt-grid').checked = state.grid;
  $('#opt-snap').checked = state.snap;
}

function seedExample() {
  state.items = [
    Object.assign(makeItem('Rug 8×10', 96, 120, 'rug'), { x: 72, y: 78 }),
    Object.assign(makeItem('Sofa', 84, 36, 'furniture'), { x: 72, y: 26 }),
    Object.assign(makeItem('Coffee table', 48, 24, 'furniture'), { x: 72, y: 78 }),
    Object.assign(makeItem('Armchair', 34, 34, 'furniture'), { x: 24, y: 110, rot: 45 }),
    Object.assign(makeItem('Media console', 60, 18, 'furniture'), { x: 72, y: 156 }),
  ];
  normalizeOrder();
}

buildPresetMenu();
if (!load()) seedExample();
syncInputs();
computeFit();
render();

// Refit on stage resize. Coalesced into a frame and gated on an actual change
// in fit, so a scrollbar appearing can't ping-pong the observer.
let refitQueued = false;
new ResizeObserver(() => {
  if (refitQueued) return;
  refitQueued = true;
  requestAnimationFrame(() => {
    refitQueued = false;
    const before = fitScale;
    computeFit();
    if (Math.abs(fitScale - before) > 0.0005) render();
  });
}).observe(stageEl);
