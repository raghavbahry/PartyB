// The remote. Holds no truth of its own: it mirrors the stage, sends requests, and
// stays out of the way of the finger that is currently dragging something.

import { RemoteLink, validCode } from './core/link.js';
import { applyH, clamp, m3, quadHomography } from './core/math.js';
import { MAX_CUTS, MAX_SURFACES, SHAPES, levelFromWalls, makeCut, makeSurface, snapCorner } from './map/geometry.js';
import { SCENES, GROUPS, KNOBS, byId } from './scenes/index.js';
import { SCHEMES, makePalette, toCss } from './show/palette.js';
import { KIND, TASTES } from './show/sense.js';
import { defaults, patch, sanitise } from './show/state.js';
import { qrSvg } from './ui/qr.js';
import { roomView } from './ui/room-view.js';
import { openScan } from './ui/scan-ui.js';

const $ = (id) => document.getElementById(id);
const h = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) { if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k in e && k !== 'list') e[k] = v; else e.setAttribute(k, v); }
  e.append(...kids.filter((k) => k !== null && k !== undefined)); return e;
};
let show = defaults(), info = {}, now = {}, link, tab = 'live', frameSrc = '';
const touched = new Map(); // path -> time, so an echo never fights a moving finger

// ---- connection -------------------------------------------------------------------------
const params = new URLSearchParams(location.hash.slice(1));
let code = params.get('r'); try { code ||= localStorage.getItem('umbra.last'); } catch { /* private mode */ }
const via = params.get('via') || '';
$('code-form').addEventListener('submit', (e) => { e.preventDefault(); const c = $('code').value.trim().toLowerCase(); if (!validCode(c)) { $('connect-msg').textContent = 'That code does not look right. It is ten letters and numbers.'; return; } location.hash = `r=${c}`; location.reload(); });
if (validCode(code)) connect(); else { $('connect-msg').textContent = 'Your show, in your hand.'; $('code-form').hidden = false; }

function connect() {
  try { localStorage.setItem('umbra.last', code); } catch { /* private mode */ }
  link = new RemoteLink(code, via);
  link.on('message', receive);
  link.on('up', (up) => { document.body.classList.toggle('lost', !up); if (up) { $('connect').hidden = true; $('app').hidden = false; if (tab === 'walls') edit(true); } else toast('Lost the stage. Reconnecting.', 60000); if (up) toast(''); });
  link.start();
  setTimeout(() => { if (!link.up) { $('connect-msg').textContent = 'Still looking. Check that Umbra is open on the stage screen.'; $('code-form').hidden = false; } }, 7000);
}
const cmd = (name, v) => link?.send({ t: 'cmd', name, v });
const queue = new Map(); let flushing = false;
/** Optimistic, throttled write. The stage validates and echoes. */
function set(path, value) {
  show = patch(show, path, value); touched.set(path.split('.')[0], performance.now());
  queue.set(path, value);
  if (!flushing) { flushing = true; setTimeout(() => { flushing = false; for (const [p, v] of queue) link?.send({ t: 'set', path: p, value: v }); queue.clear(); }, 33); }
}

function receive(m) {
  if (m.t === 'state') {
    const next = sanitise(m.show);
    for (const [k, t] of touched) { if (performance.now() - t < 700) next[k] = show[k]; else touched.delete(k); }
    show = next; refresh();
  } else if (m.t === 'tick') { now = m; tick(); } else if (m.t === 'frame') { if (typeof m.src === 'string' && m.src.startsWith('data:image/jpeg')) { frameSrc = m.src; $('frame').src = frameSrc; editor.frame(); } } else if (m.t === 'info') { info = m; renderSound(); renderSetup(); } else if (m.t === 'toast') toast(m.text);
  else if (m.t === 'taps') $('tap').textContent = m.n >= 4 ? 'Locked, keep tapping' : `Tap ${4 - m.n} more`;
  else if (m.t === 'scanned') scanReply?.(m.i);
}
let scanReply = null;
function toast(text, ms = 4200) { const t = $('toast'); t.textContent = text || ''; t.hidden = !text; clearTimeout(toast.t); if (text) toast.t = setTimeout(() => { t.hidden = true; }, ms); }
const buzz = (n = 8) => navigator.vibrate?.(n);

// ---- live readout --------------------------------------------------------------------------
$('phrase').append(...Array.from({ length: 32 }, () => h('i')));
let palKey = '', lastScene = '', lastNext = '', beatAt = 0;
function tick() {
  const b = $('bpm'); b.textContent = now.bpm ? Math.round(now.bpm) : '000'; b.classList.toggle('unsure', !(now.conf > 0.4 && now.bpm));
  $('note').textContent = now.note;
  $('now').textContent = [byId[now.scene]?.name, now.next && byId[now.next] ? `then ${byId[now.next].name}` : ''].filter(Boolean).join(', ');
  const p = Math.floor(now.phrase); const ph = $('phrase'); ph.classList.toggle('build', now.state === 'build');
  if (ph.dataset.p !== String(p)) { ph.dataset.p = p; [...ph.children].forEach((c, i) => c.classList.toggle('on', i <= p && now.state !== 'silence')); }
  const k = now.pal.join(); if (k !== palKey) { palKey = k; const s = document.documentElement.style; s.setProperty('--key', legible(now.pal[0])); s.setProperty('--accent', legible(now.pal[1])); }
  beatAt = performance.now();
  for (const el of document.querySelectorAll('[data-hold]')) el.classList.toggle('on', !!now.hold[el.dataset.hold]);
  $('metro').checked = !!now.hold.metronome;
  if (tab === 'sound') { [...$('meters').children].forEach((m, i) => { m.style.transform = `scaleY(${Math.max(0.03, now.bands[i] || 0)})`; }); hearing(); }
  if (tab === 'scenes' && (now.scene !== lastScene || now.next !== lastNext)) { lastScene = now.scene; lastNext = now.next; markScenes(); renderShape(); } else if (tab === 'scenes') syncShape();
}
/** Black text sits on these colours, so very dark ones are lifted. */
function legible(css) { const c = css.match(/\d+/g).map(Number), l = 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2]; const f = l < 120 ? (120 - l) / 255 : 0; return `rgb(${c.map((v) => Math.round(v + (255 - v) * f)).join(' ')})`; }
(function pump() { // the tempo number breathes with the kick, on the phone's own clock
  requestAnimationFrame(pump);
  if (!now.bpm || document.hidden) return;
  const beat = now.beat + ((performance.now() - beatAt) / 60000) * now.bpm; $('bpm').style.setProperty('--beat', (Math.exp(-(beat % 1) * 5) * (now.conf > 0.4 ? 1 : 0)).toFixed(3));
})();

// ---- building blocks ----------------------------------------------------------------------------
function slider({ label, path, min = 0, max = 1, step = 0.01, show: fmt = (v) => `${Math.round(v * 100)}%`, get, set: put }) {
  const read = get || (() => path.split('.').reduce((o, k) => o[k], show));
  const out = h('output'), input = h('input', { type: 'range', min, max, step, 'aria-label': label });
  const paint = () => { out.textContent = fmt(+input.value); input.style.setProperty('--v', `${((input.value - min) / (max - min)) * 100}%`); };
  input.addEventListener('input', () => { paint(); input.dataset.t = performance.now(); (put || ((v) => set(path, v)))(+input.value); });
  const el = h('label', { className: 'slider' }, h('span', {}, label), out, input);
  el.sync = () => { if (performance.now() - (input.dataset.t || 0) < 700) return; const v = read(); if (v !== undefined && +input.value !== v) input.value = v; paint(); };
  el.sync(); return el;
}
const synced = []; const add = (host, ...els) => { host.append(...els); synced.push(...els); };
function choice(host, options, value, onpick) { host.replaceChildren(...options.map(([id, label, extra]) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(id === value), onclick: () => { buzz(); onpick(id); } }, extra || '', label))); }

add($('live-sliders'),
  slider({ label: 'Trip', path: 'trip', show: (v) => (v < 0.05 ? 'Sober' : v < 0.4 ? 'Coming on' : v < 0.75 ? 'Tripping' : v < 0.95 ? 'Deep' : 'Gone') }), slider({ label: 'Intensity', path: 'intensity' }), slider({ label: 'Speed', path: 'speed', min: 0.2, max: 2.5, show: (v) => `${v.toFixed(2)}×` }), slider({ label: 'Trails', path: 'trails' }),
  slider({ label: 'Glow', path: 'glow' }), slider({ label: 'Light along the walls', path: 'outline' }), slider({ label: 'Brightness', path: 'master' }));
add($('sync'), slider({ label: 'Delay', path: 'audio.latency', min: 0, max: 800, step: 5, show: (v) => `${v} ms` }));
add($('sound-sliders'), slider({ label: 'Beat sensitivity', path: 'audio.sensitivity', min: 0.4, max: 2.5, show: (v) => `${v.toFixed(2)}×` }));
document.querySelectorAll('[data-cmd]').forEach((b) => b.addEventListener('click', () => { buzz(b.dataset.cmd === 'drop' ? 30 : 10); cmd(b.dataset.cmd); }));
document.querySelectorAll('[data-hold]').forEach((b) => {
  const name = b.dataset.hold; let last = 0;
  const off = () => { if (!b.classList.contains('locked')) { b.classList.remove('on'); cmd(name, false); } };
  b.addEventListener('pointerdown', (e) => {
    b.setPointerCapture(e.pointerId); buzz(15);
    if (b.classList.contains('locked')) { b.classList.remove('locked', 'on'); cmd(name, false); last = 0; return; }
    if (e.timeStamp - last < 350) b.classList.add('locked'); last = e.timeStamp; b.classList.add('on'); cmd(name, true);
  });
  b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off);
  b.addEventListener('keydown', (e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); const on = b.classList.toggle('locked'); b.classList.toggle('on', on); cmd(name, on); } });
});
$('metro').addEventListener('change', (e) => cmd('metronome', e.target.checked));
$('tap').addEventListener('pointerdown', () => { buzz(); cmd('tap'); clearTimeout(tapT); tapT = setTimeout(() => { $('tap').textContent = 'Tap tempo'; }, 2500); }); let tapT;
document.querySelector('[data-bind=auto]').addEventListener('change', (e) => set('auto', e.target.checked));

function renderSchemes() {
  $('schemes').replaceChildren(...[{ id: 'auto', name: 'Follow the music' }, ...SCHEMES].map((s) => {
    const p = s.id === 'auto' ? null : makePalette(s.id, { seed: 0.5 }).map(toCss);
    return h('button', { className: 'chip', type: 'button', role: 'radio', 'aria-checked': String(show.scheme === s.id), onclick: () => { buzz(); set('scheme', s.id); renderSchemes(); } }, p ? h('i', { style: `background:linear-gradient(90deg,${p[3]},${p[0]} 35%,${p[1]} 65%,${p[4]})` }) : '', s.name);
  }));
}

// ---- scenes --------------------------------------------------------------------------------------
let picking = false; // false: a tap plays the reel. true: a tap puts it in or takes it out of the automatic mix
const LEAST = 3, everyone = SCENES.map((s) => s.id), indian = GROUPS[0].ids, erotic = [...GROUPS[1].ids, ...GROUPS[2].ids], dancers = [...indian, ...erotic, 'crew'], worlds = everyone.filter((id) => !dancers.includes(id));
/** Who may come out tonight. Each is a switch of its own. */
const cast = [['Indian dancers', indian], ['Erotic dancers', erotic], ['Creatures and worlds', worlds]];
function bring(ids) {
  const off = show.off, on = ids.some((id) => !off.includes(id)); let next = on ? [...off, ...ids] : off.filter((id) => !ids.includes(id));
  if (ids !== worlds) next = [...indian, ...erotic].some((id) => !next.includes(id)) ? (on ? next : next.filter((id) => id !== 'crew')) : [...next, 'crew']; // the street crew goes home with the last of them
  leaveOut(next);
}
/** Change who is in the mix. Never fewer than three, so the show always has somewhere to go. */
function leaveOut(ids) {
  const off = [...new Set(ids)]; if (everyone.length - off.length < LEAST) { toast(`Keep at least ${LEAST}, so the show has somewhere to go.`); return; }
  buzz(); set('off', off); renderScenes();
}
const mixSets = [['Everything', []], ['No dancers', dancers]];
function renderScenes() {
  const off = show.off, inside = everyone.length - off.length;
  choice($('scene-mode'), [[false, 'Play a reel now'], [true, 'Choose the mix']], picking, (v) => { picking = v; renderScenes(); });
  $('taste').replaceChildren(...TASTES.map(([id, label]) => h('button', { className: 'chip plain', type: 'button', role: 'radio', 'aria-checked': String(show.taste === id), onclick: () => { buzz(); set('taste', id); renderScenes(); } }, label)));
  $('cast').replaceChildren(...cast.map(([label, ids]) => { const n = ids.filter((id) => !off.includes(id)).length; return h('button', { className: 'chip plain cast', type: 'button', role: 'switch', 'aria-checked': String(n > 0), onclick: () => bring(ids) }, h('i', { className: 'lamp' }), h('b', {}, label), h('small', {}, n === 0 ? 'Out' : n === ids.length ? 'In' : `${n} of ${ids.length}`)); }));
  $('mix').hidden = !picking; $('shape').hidden = picking;
  $('mix-count').replaceChildren(h('b', {}, String(inside)), ` of ${everyone.length} in the automatic mix`);
  $('mix-sets').replaceChildren(...mixSets.map(([label, out]) => h('button', { className: 'chip plain', type: 'button', 'aria-pressed': String(out.length === off.length && out.every((id) => off.includes(id))), onclick: () => leaveOut(out) }, label)));
  $('scene-list').replaceChildren(...GROUPS.flatMap((g) => {
    const n = g.ids.filter((id) => !off.includes(id)).length;
    const head = h('div', { className: 'group-head' }, h('h2', {}, g.name), picking ? h('span', {}, `${n} of ${g.ids.length}`) : null, picking ? h('button', { type: 'button', onclick: () => leaveOut(n ? [...off, ...g.ids] : off.filter((id) => !g.ids.includes(id))) }, n ? 'Take all out' : 'Put all in') : null);
    return [head, h('div', { className: `scenes${picking ? ' picking' : ''}` }, ...g.ids.map((id) => {
      const s = byId[id], love = show.love.includes(id), out = off.includes(id), img = h('img', { src: `thumbs/${id}.jpg`, alt: '', loading: 'lazy', width: 320, height: 180 });
      if (!picking) return h('div', { className: `scene${out ? ' off' : ''}`, 'data-id': id }, h('button', { className: 'play', type: 'button', onclick: () => { buzz(); cmd('scene', { id }); toast(`${s.name} on the next beat`, 1500); } }, img, h('b', {}, s.name), h('small', {}, out ? 'Not in the automatic mix' : s.about)));
      return h('div', { className: `scene${out ? ' off' : ''}`, 'data-id': id },
        h('button', { className: 'play', type: 'button', role: 'switch', 'aria-checked': String(!out), 'aria-label': `${s.name} in the automatic mix`, onclick: () => leaveOut(out ? off.filter((x) => x !== id) : [...off, id]) }, img, h('i', { className: 'tick' }), h('b', {}, s.name)),
        h('button', { className: 'more', type: 'button', disabled: out, 'aria-pressed': String(love && !out), onclick: () => { buzz(); set('love', love ? show.love.filter((x) => x !== id) : [...show.love, id]); renderScenes(); } }, love ? 'Shows up more' : 'Show it more'));
    }))];
  }));
  markScenes();
}
function markScenes() { for (const e of document.querySelectorAll('.scene')) { e.classList.toggle('now', e.dataset.id === now.scene); e.classList.toggle('next', e.dataset.id === now.next && now.next !== now.scene); } }
let shapeSliders = [];
function renderShape() {
  const s = byId[now.scene]; if (!s) return;
  shapeSliders = (KNOBS[s.id] || []).map(([i, label]) => slider({ label, step: 0.005, show: () => '', get: () => now.genes?.[i], set: (v) => cmd('gene', { i, v }) }));
  $('shape').replaceChildren(h('h2', {}, `Shape ${s.name}`), ...shapeSliders);
}
const syncShape = () => shapeSliders.forEach((x) => x.sync());

const room3d = roomView($('room'));

// ---- walls ----------------------------------------------------------------------------------------
const NS = 'http://www.w3.org/2000/svg';
const svg = (tag, props = {}, ...kids) => { const e = document.createElementNS(NS, tag); for (const k in props) e.setAttribute(k, props[k]); e.append(...kids); return e; };
const editor = {
  sel: null, corner: -1, grid: false, cut: null, // `cut` is the blacked-out part being edited
  aspect() { return info.out ? info.out[0] / info.out[1] : 16 / 9; },
  surface() { return show.surfaces.find((s) => s.id === this.sel) || show.surfaces[0]; },
  build() {
    this.W = 1600; this.H = 1600 / this.aspect();
    this.img = svg('image', { width: this.W, height: this.H, opacity: 0.85 }); this.layer = svg('g');
    this.root = svg('svg', { viewBox: `-40 -40 ${this.W + 80} ${this.H + 80}`, role: 'application', 'aria-label': 'Drag the corners to match your walls' }, svg('rect', { width: this.W, height: this.H, fill: '#000', stroke: 'rgb(255 255 255 / .25)', 'stroke-width': 2 }), this.img, this.layer);
    this.loupe = h('div', { className: 'loupe r', hidden: true }); this.lsvg = svg('svg', {}); this.loupe.append(this.lsvg);
    $('editor').replaceChildren(this.root, this.loupe); this.bind(); this.frame(); this.draw();
  },
  frame() { if (this.img && frameSrc) this.img.setAttribute('href', frameSrc); },
  draw() {
    if (!this.layer) return; room3d.update(show.surfaces, roomOptions(), this.sel, show.routing); const cur = this.surface(); this.sel = cur?.id; const px = (c) => [c[0] * this.W, c[1] * this.H];
    this.layer.replaceChildren(...show.surfaces.flatMap((s) => {
      const on = s.id === this.sel, out = [svg('polygon', { points: s.corners.map((c) => px(c).join()).join(' '), fill: on ? 'rgb(255 255 255 / .05)' : 'none', stroke: on ? '#fff' : 'rgb(255 255 255 / .5)', 'stroke-width': on ? 5 : 3, 'stroke-dasharray': s.on ? 'none' : '14 12' })];
      const H = s.cuts?.length ? quadHomography(s.corners) : null;
      if (H) for (const c of s.cuts) { // drawn in the wall's own perspective, as it will fall on the real one
        const at = (u, v) => px(applyH(H, [u, v])), live = on && c.id === this.cut, ring = c.round ? Array.from({ length: 28 }, (_, i) => at(c.x + c.w * (0.5 + 0.5 * Math.cos((i / 28) * 6.2832)), c.y + c.h * (0.5 + 0.5 * Math.sin((i / 28) * 6.2832)))) : [at(c.x, c.y), at(c.x + c.w, c.y), at(c.x + c.w, c.y + c.h), at(c.x, c.y + c.h)];
        out.push(svg('polygon', { points: ring.map((p) => p.join()).join(' '), fill: '#000', stroke: live ? '#fff' : 'rgb(255 255 255 / .6)', 'stroke-width': live ? 6 : 3 }));
        if (live) [[0, 0], [1, 0], [1, 1], [0, 1]].forEach(([u, v]) => { const [x, y] = at(c.x + u * c.w, c.y + v * c.h); out.push(svg('rect', { x: x - 20, y: y - 20, width: 40, height: 40, fill: '#fff', stroke: '#000', 'stroke-width': 4 })); });
      }
      if (on && !this.cut) s.corners.forEach((c, i) => { const [x, y] = px(c); out.push(svg('circle', { cx: x, cy: y, r: i === this.corner ? 34 : 24, fill: i === this.corner ? '#fff' : '#000', stroke: '#fff', 'stroke-width': 6 })); });
      return out;
    }));
  },
  zoom(c) {
    if (!c) { this.loupe.hidden = true; return; } this.loupe.hidden = false; this.loupe.className = `loupe ${c[0] > 0.5 ? 'l' : 'r'}`;
    const x = c[0] * this.W, y = c[1] * this.H, r = 70; this.lsvg.setAttribute('viewBox', `${x - r} ${y - r} ${2 * r} ${2 * r}`);
    this.lsvg.replaceChildren(svg('image', { href: frameSrc, width: this.W, height: this.H }), ...show.surfaces.map((s) => svg('polygon', { points: s.corners.map((p) => `${p[0] * this.W},${p[1] * this.H}`).join(' '), fill: 'none', stroke: '#fff', 'stroke-width': 1.5 })), svg('path', { d: `M${x - r} ${y}H${x + r}M${x} ${y - r}V${y + r}`, stroke: 'rgb(255 255 255 / .5)', 'stroke-width': 0.7 }));
  },
  theCut() { return this.surface()?.cuts?.find((c) => c.id === this.cut) || null; },
  putCut(o) { set('surfaces', show.surfaces.map((s) => (s.id === this.sel ? { ...s, cuts: s.cuts.map((c) => (c.id === this.cut ? { ...c, ...o } : c)) } : s))); this.draw(); },
  put(corners) { const list = show.surfaces.map((s) => (s.id === this.sel ? { ...s, corners } : s)); set('surfaces', list); this.draw(); },
  bind() {
    let drag = null; const at = (e) => { const r = this.root.getBoundingClientRect(), k = (this.W + 80) / r.width; return [((e.clientX - r.left) * k - 40) / this.W, ((e.clientY - r.top) * k - 40) / this.H]; };
    this.root.addEventListener('pointerdown', (e) => {
      if (drag) return; const p = at(e), s = this.surface(); let best = -1, bd = 0.09; const H = s && quadHomography(s.corners), inv = H && m3.inv(H), uv = inv && applyH(inv, p), c0 = this.theCut();
      if (c0 && uv) { // corners first, then the middle; anywhere else lets go of it
        const far = (a, b) => Math.hypot(a[0] - b[0], (a[1] - b[1]) / this.aspect()), tl = applyH(H, [c0.x, c0.y]), across = far(tl, applyH(H, [c0.x + c0.w, c0.y])), down = far(tl, applyH(H, [c0.x, c0.y + c0.h])); // small ones get small corners, so the middle can always be caught
        let g = -1, gd = Math.min(0.07, Math.max(0.022, 0.36 * Math.min(across, down))); [[0, 0], [1, 0], [1, 1], [0, 1]].forEach(([u, v], i) => { const q = applyH(H, [c0.x + u * c0.w, c0.y + v * c0.h]), d = Math.hypot(q[0] - p[0], (q[1] - p[1]) / this.aspect()); if (d < gd) { gd = d; g = i; } });
        if (g >= 0 || (uv[0] > c0.x && uv[0] < c0.x + c0.w && uv[1] > c0.y && uv[1] < c0.y + c0.h)) { this.root.setPointerCapture(e.pointerId); drag = { cut: { ...c0 }, uv, g, inv }; buzz(); return; }
        this.cut = null; renderWall(); return;
      }
      const hitCut = uv && s.cuts?.find((c) => uv[0] > c.x && uv[0] < c.x + c.w && uv[1] > c.y && uv[1] < c.y + c.h); if (hitCut) { this.cut = hitCut.id; this.corner = -1; buzz(); renderWall(); edit(true); return; }
      s?.corners.forEach((c, i) => { const d = Math.hypot(c[0] - p[0], (c[1] - p[1]) / this.aspect()); if (d < bd) { bd = d; best = i; } });
      if (best < 0) { const hit = show.surfaces.find((q) => inside(p, q.corners)); if (hit) { this.sel = hit.id; this.cut = null; renderWall(); } else { this.corner = -1; this.draw(); edit(true); return; } }
      this.corner = best; this.root.setPointerCapture(e.pointerId); drag = { p, start: this.surface().corners.map((c) => [...c]), i: best }; buzz(); this.draw(); edit(true);
    });
    this.root.addEventListener('pointermove', (e) => {
      if (drag?.cut) {
        const q = applyH(drag.inv, at(e)), du = q[0] - drag.uv[0], dv = q[1] - drag.uv[1], o = drag.cut, least = 0.03; let { x, y, w, h: hh } = o;
        if (drag.g < 0) { x = clamp(o.x + du, 0, 1 - w); y = clamp(o.y + dv, 0, 1 - hh); } else { const L = drag.g === 0 || drag.g === 3, T = drag.g < 2, x1 = o.x + o.w, y1 = o.y + o.h; if (L) { x = clamp(o.x + du, 0, x1 - least); w = x1 - x; } else w = clamp(o.w + du, least, 1 - o.x); if (T) { y = clamp(o.y + dv, 0, y1 - least); hh = y1 - y; } else hh = clamp(o.h + dv, least, 1 - o.y); }
        this.putCut({ x, y, w, h: hh }); return;
      }
      if (!drag) return; const p = at(e), dx = p[0] - drag.p[0], dy = p[1] - drag.p[1]; // relative, so the finger never covers its target
      const c = drag.start.map((q, i) => (drag.i < 0 || i === drag.i ? [clamp(q[0] + dx, -0.3, 1.3), clamp(q[1] + dy, -0.3, 1.3)] : q));
      if (drag.i >= 0) { const sn = snapCorner(c[drag.i], show.surfaces, this.sel); if (sn.snapped && !drag.snapped) buzz(12); drag.snapped = sn.snapped; c[drag.i] = sn.p; this.zoom(c[drag.i]); }
      this.put(c);
    });
    const end = () => { if (drag) { drag = null; this.zoom(null); edit(true); } }; this.root.addEventListener('pointerup', end); this.root.addEventListener('pointercancel', end);
  },
};
function inside(p, q) { let c = false; for (let i = 0, j = q.length - 1; i < q.length; j = i++) if ((q[i][1] > p[1]) !== (q[j][1] > p[1]) && p[0] < ((q[j][0] - q[i][0]) * (p[1] - q[i][1])) / (q[j][1] - q[i][1]) + q[i][0]) c = !c; return c; }
function edit(on) { link?.send({ t: 'edit', on, grid: editor.grid, sel: editor.corner >= 0 ? { id: editor.sel, corner: editor.corner } : null }); }
setInterval(() => { if (tab === 'walls' && link?.up && !document.hidden) edit(true); }, 4000);

function renderWall() {
  editor.draw(); const s = editor.surface();
  $('wall-row').replaceChildren(
    h('button', { className: 'btn small primary', type: 'button', onclick: startScan }, 'Scan the room'),
    h('button', { className: 'btn small', type: 'button', disabled: show.surfaces.length >= MAX_SURFACES, onclick: () => { const n = show.surfaces.length, o = 0.08 + 0.05 * n; const w = makeSurface([[o + 0.2, o + 0.15], [o + 0.5, o + 0.15], [o + 0.5, o + 0.6], [o + 0.2, o + 0.6]], { name: `Wall ${n + 1}` }); editor.sel = w.id; set('surfaces', [...show.surfaces, w]); renderWall(); } }, 'Add a wall'),
    ...['floor', 'ceiling'].filter((k) => !room3d.room?.frames.some((q) => q.kind === k)).map((k) => h('button', { className: 'btn small', type: 'button', disabled: show.surfaces.length >= MAX_SURFACES, onclick: () => addLevel(k) }, k === 'floor' ? 'Add the floor' : 'Add the ceiling')),
    h('button', { className: 'btn small', type: 'button', 'aria-pressed': String(editor.grid), onclick: () => { editor.grid = !editor.grid; edit(true); renderWall(); } }, editor.grid ? 'Show the picture' : 'Test grid'));
  if (!s) return; if (editor.cut && !editor.theCut()) editor.cut = null;
  const upd = (o) => { set('surfaces', show.surfaces.map((q) => (q.id === s.id ? { ...q, ...o } : q))); };
  const cur = () => editor.surface();
  const nudge = (label, dx, dy) => { let t; const go = () => { const k = editor.theCut(); if (k) { editor.putCut({ x: clamp(k.x + dx * 0.002, 0, 1 - k.w), y: clamp(k.y + dy * 0.002, 0, 1 - k.h) }); return; } const c = cur().corners.map((q, i) => (editor.corner < 0 || i === editor.corner ? [q[0] + dx / (info.out?.[0] || 1920), q[1] + dy / (info.out?.[1] || 1080)] : q)); editor.put(c); edit(true); }; return h('button', { type: 'button', onclick: (e) => { if (e.detail === 0) go(); }, onpointerdown: () => { go(); t = setTimeout(() => { t = setInterval(go, 50); }, 350); }, onpointerup: () => { clearTimeout(t); clearInterval(t); }, onpointerleave: () => { clearTimeout(t); clearInterval(t); }, onpointercancel: () => { clearTimeout(t); clearInterval(t); } }, label); };
  const shapes = h('div', { className: 'seg', role: 'radiogroup', 'aria-label': 'Shape' }), route = h('div', { className: 'seg', role: 'radiogroup', 'aria-label': 'How walls share the picture' });
  choice(shapes, Object.keys(SHAPES).map((k) => [k, { quad: 'Rectangle', triangle: 'Triangle', hexagon: 'Hexagon', diamond: 'Diamond', arch: 'Arch', ellipse: 'Circle' }[k]]), s.shape, (k) => { upd({ shape: k, points: null }); renderWall(); });
  choice(route, [['world', 'One world'], ['mirror', 'Mirrored'], ['solo', 'Each its own']], show.routing, (k) => { set('routing', k); renderWall(); });
  const kinds = h('div', { className: 'seg', role: 'radiogroup', 'aria-label': 'What it is' });
  choice(kinds, [['auto', 'Work it out'], ['wall', 'Wall'], ['floor', 'Floor or table'], ['ceiling', 'Ceiling']], s.kind, (k) => { upd({ kind: k }); renderWall(); });
  const curved = !!s.warp, hole = editor.theCut();
  const dark = [ // windows, doors, a television, a painting: whatever should get no light
    h('h2', {}, 'Leave parts dark'), h('p', { className: 'fine' }, hole ? 'Drag it into place, pull its corners to size it. Tap outside it when you are done.' : 'Black out a window, a door, a TV or a painting. No light lands there, and things bounce off it.'),
    h('div', { className: 'row wrap', style: 'margin:10px 0 12px' }, ...(s.cuts || []).map((c, i) => h('button', { className: 'btn small', type: 'button', 'aria-pressed': String(c.id === editor.cut), onclick: () => { editor.cut = c.id === editor.cut ? null : c.id; editor.corner = -1; renderWall(); } }, `Dark part ${i + 1}`)),
      h('button', { className: 'btn small', type: 'button', disabled: (s.cuts?.length || 0) >= MAX_CUTS, onclick: () => { const n = s.cuts?.length || 0, c = makeCut({ x: 0.2 + 0.12 * (n % 4), y: 0.25 + 0.08 * (n % 3), w: 0.28, h: 0.32 }); editor.cut = c.id; editor.corner = -1; upd({ cuts: [...(s.cuts || []), c] }); renderWall(); $('editor').scrollIntoView({ block: 'start', behavior: 'smooth' }); } }, 'Black out a part'))];
  if (hole) {
    const form = h('div', { className: 'seg', role: 'radiogroup', 'aria-label': 'Shape of the dark part' }), acts = h('div', { className: 'seg', role: 'radiogroup', 'aria-label': 'What things do when they reach it' });
    choice(form, [['0', 'Rectangle'], ['1', 'Round']], hole.round ? '1' : '0', (k) => { editor.putCut({ round: k === '1' }); renderWall(); });
    choice(acts, [['1', 'Things bounce off it'], ['0', 'Things pass behind it']], hole.solid ? '1' : '0', (k) => { editor.putCut({ solid: k === '1' }); renderWall(); });
    $('wall-panel').replaceChildren(h('div', { className: 'nudge' }, nudge('Left', -1, 0), nudge('Up', 0, -1), nudge('Down', 0, 1), nudge('Right', 1, 0)), ...dark, form, h('div', { style: 'height:10px' }), acts,
      h('div', { className: 'row wrap', style: 'margin-top:14px' }, h('button', { className: 'btn small primary', type: 'button', onclick: () => { editor.cut = null; renderWall(); } }, 'Done'), h('button', { className: 'btn small', type: 'button', onclick: () => { const id = editor.cut; editor.cut = null; upd({ cuts: s.cuts.filter((c) => c.id !== id) }); renderWall(); } }, 'Light it again')));
    return;
  }
  $('wall-panel').replaceChildren(
    h('div', { className: 'nudge' }, nudge('Left', -1, 0), nudge('Up', 0, -1), nudge('Down', 0, 1), nudge('Right', 1, 0)),
    h('p', { className: 'fine' }, editor.corner >= 0 ? 'Nudging one corner, one pixel at a time.' : 'Tap a corner to fine-tune it, or nudge the whole wall.'),
    ...dark,
    h('h2', {}, `${s.name} is a`), kinds, h('p', { className: 'fine' }, 'Things fall toward floors and tables, bounce off walls at their real angle, and jump between them.'),
    h('h2', {}, 'Shape'), shapes,
    h('div', { className: 'group' },
      slider({ label: 'Brightness on this wall', min: 0.1, max: 3, get: () => cur()?.gain, set: (v) => upd({ gain: v }) }),
      slider({ label: 'Soft edge', min: 0, max: 0.2, step: 0.002, show: (v) => (v < 0.003 ? 'Off' : `${Math.round(v * 500)}%`), get: () => cur()?.feather, set: (v) => upd({ feather: v }) }),
      slider({ label: 'Curve sideways', min: -1, max: 1, show: (v) => v.toFixed(2), get: () => (curved ? s.warp[1][1] / 0.09 : 0), set: (v) => bend(upd, cur(), 'x', v) }),
      slider({ label: 'Curve up and down', min: -1, max: 1, show: (v) => v.toFixed(2), get: () => (curved ? s.warp[4][0] / 0.09 : 0), set: (v) => bend(upd, cur(), 'y', v) }),
      slider({ label: 'Real width, if you know it', min: 0, max: 1000, step: 5, show: (v) => (v ? `${(v / 100).toFixed(2)} m` : 'Not set'), get: () => cur()?.widthCm, set: (v) => upd({ widthCm: v }) })),
    h('div', { className: 'row wrap', style: 'margin-top:12px' },
      h('button', { className: 'btn small', type: 'button', onclick: () => editor.put([[0.02, 0.02], [0.98, 0.02], [0.98, 0.98], [0.02, 0.98]]) }, 'Fill the picture'),
      h('button', { className: 'btn small', type: 'button', disabled: show.surfaces.length < 2, onclick: () => { set('surfaces', show.surfaces.filter((q) => q.id !== s.id)); editor.sel = null; editor.corner = -1; renderWall(); } }, 'Remove this wall')),
    h('h2', {}, 'Across the walls'), route);
}
/** Bow a wall for columns and curved plaster: a bicubic sheet with moved middle rows. */
function bend(upd, s, axis, v) {
  const old = s.warp, bx = axis === 'x' ? v * 0.09 : old ? old[1][1] : 0, by = axis === 'y' ? v * 0.09 : old ? old[4][0] : 0;
  const mid = (i) => i === 1 || i === 2;
  upd({ warp: Math.abs(bx) + Math.abs(by) < 0.002 ? null : Array.from({ length: 16 }, (_, k) => { const x = k % 4, y = k >> 2; return [mid(y) ? by : 0, mid(x) ? bx : 0]; }) });
}
/** The floor is worked out from the walls, so it arrives in the right perspective. */
function addLevel(kind) {
  const got = levelFromWalls(show.surfaces, roomOptions(), kind), name = kind === 'floor' ? 'Floor' : 'Ceiling';
  const y = kind === 'floor' ? [0.8, 0.98] : [0.02, 0.2];
  const w = makeSurface(got ? got.corners : [[0.25, y[0]], [0.75, y[0]], [0.92, y[1]], [0.08, y[1]]], { name, kind });
  editor.sel = w.id; editor.corner = -1; set('surfaces', [...show.surfaces, w]); renderWall();
  toast(got ? `${name} placed from your walls. Drag its front corners to fit the light.` : `Your picture may not reach the ${kind}. Tilt the projector, or drag the corners onto it.`, 6000);
}
const roomOptions = () => ({ ...show.output, aspect: editor.aspect() });
function startScan() {
  edit(false);
  openScan({
    host: $('scan'), toast, step: (i) => new Promise((ok, no) => { const t = setTimeout(() => no(new Error('timeout')), 4000); scanReply = (j) => { if (j === i) { clearTimeout(t); ok(); } }; link.send({ t: 'scan', step: i }); }),
    stop: () => link.send({ t: 'scan', step: -1 }), out: info.out || [1920, 1080], room: roomOptions(),
    use: (found) => { set('surfaces', found.map((f, i) => makeSurface(f.corners, { name: f.kind === 'wall' ? `Wall ${i + 1}` : f.kind === 'floor' ? 'Floor' : 'Ceiling', kind: f.kind }))); editor.sel = null; editor.corner = -1; renderWall(); toast(found.length > 1 ? `${found.length} surfaces mapped and joined` : 'Wall mapped'); },
    done: () => { if (tab === 'walls') edit(true); },
  });
}

// ---- sound -------------------------------------------------------------------------------------------
$('meters').append(...Array.from({ length: 5 }, () => h('i')));
function renderSound() {
  if ($('source').contains(document.activeElement) && document.activeElement.matches('select')) return;
  choice($('source'), [['mic', 'Microphone'], ...(info.canTab ? [['tab', 'Browser tab']] : []), ['file', 'Audio file'], ['demo', 'Demo track'], ['none', 'Off']], info.sound ? show.audio.source : 'none', (v) => link.send({ t: 'source', v }));
  const d = info.devices || [];
  $('device-row').replaceChildren(...(show.audio.source === 'mic' && d.length > 1 ? [h('label', { className: 'field' }, h('span', {}, 'Input'), h('select', { onchange: (e) => link.send({ t: 'source', v: 'mic', device: e.target.value }) }, ...d.map((x) => h('option', { value: x.id, selected: x.id === show.audio.device }, x.label))))] : []));
}
function hearing() {
  $('hear').textContent = !info.sound ? 'Nothing connected yet.' : now.quiet ? 'Connected, but hearing silence. Is the music playing, and is the right input picked?' : now.conf > 0.55 ? `Locked at ${now.bpm} BPM${now.key ? `, ${now.key}` : ''}.${KIND[now.style] ? ` Sounds like ${KIND[now.style]}.` : ''}` : 'Hearing music, finding the beat.';
}

// ---- setup --------------------------------------------------------------------------------------------
let setupSliders = [];
function renderSetup() {
  if (tab !== 'setup') return;
  const pad = h('div', { className: 'sweet', role: 'application', 'aria-label': 'Where the audience stands' }), dot = h('i'); pad.append(dot);
  const place = () => { dot.style.left = `${50 + show.output.sweet[0] * 46}%`; dot.style.top = `${50 - show.output.sweet[1] * 40}%`; }; place();
  const move = (e) => { const r = pad.getBoundingClientRect(); set('output', { ...show.output, sweet: [clamp(((e.clientX - r.left) / r.width - 0.5) / 0.46, -1, 1), clamp((0.5 - (e.clientY - r.top) / r.height) / 0.4, -1, 1), show.output.sweet[2]] }); place(); };
  pad.addEventListener('pointerdown', (e) => { pad.setPointerCapture(e.pointerId); move(e); pad.onpointermove = move; }); pad.addEventListener('pointerup', () => { pad.onpointermove = null; });
  setupSliders = [
    slider({ label: 'Distance to the wall', min: 0.4, max: 3, show: (v) => `${v.toFixed(1)}×`, get: () => show.output.sweet[2], set: (v) => set('output', { ...show.output, sweet: [show.output.sweet[0], show.output.sweet[1], v] }) }),
    slider({ label: 'Throw ratio', path: 'output.throwRatio', min: 0.2, max: 3, show: (v) => `${v.toFixed(2)} : 1` }),
    slider({ label: 'Gamma', path: 'output.gamma', min: 1.4, max: 3, show: (v) => v.toFixed(2) }),
    slider({ label: 'Largest picture size', path: 'output.maxScale', min: 0.4, max: 1 })];
  const safe = h('input', { type: 'checkbox', checked: show.safe, onchange: (e) => set('safe', e.target.checked) });
  $('setup').replaceChildren(
    h('h2', {}, 'More phones'), (() => { const b = h('div', { className: 'pairbox' }); const q = h('div'); q.innerHTML = info.url ? qrSvg(info.url) : ''; b.append(q, h('div', {}, h('p', {}, 'Anyone who scans this can run the show.'), h('p', { className: 'fine' }, `Code ${info.code || ''}`))); return b; })(),
    h('label', { className: 'switch' }, h('span', {}, h('strong', {}, 'Guest-safe flashing'), h('small', {}, 'Never more than three flashes a second. Leave this on unless you know your crowd.')), safe),
    h('h2', {}, 'Where the crowd stands'), h('p', { className: 'fine' }, 'The 3D illusion is drawn for one viewpoint. Put it where most people are.'), pad, setupSliders[0],
    h('h2', {}, 'Projector'), h('p', { className: 'fine' }, 'Throw ratio is on the spec sheet: distance divided by picture width. It makes the 3D geometry exact.'), ...setupSliders.slice(1),
    h('h2', {}, 'This show'), h('div', { className: 'row wrap' },
      h('button', { className: 'btn small', type: 'button', onclick: () => { const a = h('a', { href: URL.createObjectURL(new Blob([JSON.stringify(show, null, 1)], { type: 'application/json' })), download: 'umbra-show.json' }); a.click(); } }, 'Save to a file'),
      h('button', { className: 'btn small', type: 'button', onclick: () => $('load-file').click() }, 'Load a file'),
      h('button', { className: 'btn small', type: 'button', onclick: (e) => { if (e.target.dataset.sure) { link.send({ t: 'load', show: defaults() }); e.target.textContent = 'Start over'; delete e.target.dataset.sure; } else { e.target.dataset.sure = 1; e.target.textContent = 'Tap again to erase'; setTimeout(() => { e.target.textContent = 'Start over'; delete e.target.dataset.sure; }, 3000); } } }, 'Start over')),
    h('h2', {}, 'Health'), h('dl', { className: 'facts' }, h('dt', {}, 'Speed'), h('dd', { id: 'f-fps' }, ''), h('dt', {}, 'Output'), h('dd', {}, info.out ? info.out.join(' × ') : ''), h('dt', {}, 'Graphics'), h('dd', {}, info.gpu || '')));
}
setInterval(() => { const f = $('f-fps'); if (f && now.fps) f.textContent = `${now.fps} frames a second, detail ${Math.round(now.q * 100)}%`; }, 500);
$('load-file').addEventListener('change', async (e) => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { const j = JSON.parse(await f.text()); if (!j || !Array.isArray(j.surfaces)) throw 0; link.send({ t: 'load', show: j }); toast('Show loaded'); } catch { toast('That is not an Umbra show file.'); } });

// ---- tabs ------------------------------------------------------------------------------------------------
function go(t) {
  if (tab === 'walls' && t !== 'walls') { editor.grid = false; edit(false); }
  tab = t; for (const b of document.querySelectorAll('[data-tab]')) b.setAttribute('aria-selected', String(b.dataset.tab === t));
  for (const s of document.querySelectorAll('#tabs > section')) s.hidden = s.id !== `t-${t}`; $('tabs').scrollTop = 0;
  if (t === 'walls') { editor.build(); renderWall(); edit(true); } if (t === 'setup') renderSetup(); if (t === 'sound') renderSound(); if (t === 'scenes') { renderScenes(); renderShape(); }
}
document.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => { buzz(4); go(b.dataset.tab); }));
let sig0 = '';
function refresh() {
  synced.forEach((s) => s.sync()); document.querySelector('[data-bind=auto]').checked = show.auto;
  const sig1 = JSON.stringify([show.scheme, show.love, show.off, show.taste]); if (sig1 !== sig0) { sig0 = sig1; renderSchemes(); if (tab === 'scenes') renderScenes(); }
  if (tab === 'walls') editor.draw(); if (tab === 'setup') setupSliders.forEach((s) => s.sync());
}
renderSchemes(); void SCENES;
globalThis.remote = { get show() { return show; }, get now() { return now; }, get info() { return info; }, go };
