// The one document that describes a show. The stage owns it, the remote edits it,
// and it is saved on the stage device so a crash or a power cut loses nothing.

import { KINDS, MAX_SURFACES, SHAPES, defaultSurfaces, MAX_CUTS } from '../map/geometry.js';
import { SCHEMES } from './palette.js';
import { byId } from '../scenes/index.js';
import { TASTES } from './sense.js';

export const VERSION = 1;
export const defaults = () => ({
  version: VERSION,
  auto: true,          // the director picks scenes
  intensity: 0.8,      // how far it is allowed to go
  speed: 1,
  trails: 0.5,
  trip: 0.85,          // how far gone the room is
  glow: 0.6,
  scheme: 'auto',
  routing: 'world',    // world | mirror | solo
  outline: 0.5,        // light running along the edges of the walls
  safe: true,          // never flash faster than three times a second
  master: 1,
  off: [],             // scenes taken out of rotation
  love: [],            // scenes to favour
  taste: 'auto',       // what kind of night it is, if the host wants to say
  audio: { source: 'none', device: '', sensitivity: 1, latency: 0 },
  output: { throwRatio: 1.2, lensShift: 0, viewer: 'front', sweet: [0, 0, 1], gamma: 2.2, maxScale: 1 },
  surfaces: defaultSurfaces(),
});

const num = (v, lo, hi, d) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
const pick = (v, list, d) => (list.includes(v) ? v : d);
const ids = (v) => (Array.isArray(v) ? [...new Set(v.filter((x) => typeof x === 'string' && byId[x]))] : []);
const pair = (p, lo, hi) => (Array.isArray(p) && p.length === 2 && p.every((n) => typeof n === 'number' && Number.isFinite(n)) ? [num(p[0], lo, hi, 0), num(p[1], lo, hi, 0)] : null);

function cleanSurface(s, i) {
  if (!s || typeof s !== 'object') return null;
  const corners = Array.isArray(s.corners) && s.corners.length === 4 ? s.corners.map((c) => pair(c, -0.5, 1.5)) : null;
  if (!corners || corners.some((c) => !c)) return null;
  const pts = Array.isArray(s.points) && s.points.length >= 3 && s.points.length <= 14 ? s.points.map((c) => pair(c, 0, 1)) : null;
  const warp = Array.isArray(s.warp) && s.warp.length === 16 ? s.warp.map((c) => pair(c, -0.5, 0.5)) : null;
  return {
    id: typeof s.id === 'string' && s.id ? s.id.slice(0, 40) : `s${i}`,
    name: typeof s.name === 'string' ? s.name.slice(0, 40) : `Wall ${i + 1}`,
    on: s.on !== false, corners, kind: pick(s.kind, KINDS, 'auto'), shape: s.shape in SHAPES ? s.shape : 'quad', points: pts && pts.every(Boolean) ? pts : null,
    feather: num(s.feather, 0, 0.2, 0.004), gain: num(s.gain, 0.1, 3, 1), widthCm: num(s.widthCm, 0, 5000, 0),
    tint: Array.isArray(s.tint) && s.tint.length === 3 ? s.tint.map((v) => num(v, 0, 1.5, 1)) : [1, 1, 1],
    warp: warp && warp.every(Boolean) ? warp : null,
    cuts: (Array.isArray(s.cuts) ? s.cuts : []).slice(0, MAX_CUTS).map(cleanCut).filter(Boolean),
  };
}
function cleanCut(c, i) {
  if (!c || typeof c !== 'object') return null;
  const w = num(c.w, 0.01, 1, 0.3), h = num(c.h, 0.01, 1, 0.3);
  return { id: typeof c.id === 'string' && c.id ? c.id.slice(0, 40) : `c${i}`, x: num(c.x, 0, 1 - w, 0.35), y: num(c.y, 0, 1 - h, 0.3), w, h, round: c.round === true, solid: c.solid !== false };
}

/** Accept anything, return a valid show. Used for saved files and every remote edit. */
export function sanitise(x) {
  const d = defaults();
  if (!x || typeof x !== 'object') return d;
  const seen = new Set();
  const surfaces = (Array.isArray(x.surfaces) ? x.surfaces : []).slice(0, MAX_SURFACES).map(cleanSurface).filter((s) => s && !seen.has(s.id) && seen.add(s.id));
  const a = x.audio || {}, o = x.output || {};
  return {
    version: VERSION,
    auto: x.auto !== false,
    intensity: num(x.intensity, 0, 1, d.intensity), speed: num(x.speed, 0.2, 2.5, 1), trails: num(x.trails, 0, 1, d.trails), trip: num(x.trip, 0, 1, d.trip), glow: num(x.glow, 0, 1, d.glow),
    scheme: pick(x.scheme, ['auto', ...SCHEMES.map((s) => s.id)], 'auto'), routing: pick(x.routing, ['world', 'mirror', 'solo'], 'world'),
    outline: num(x.outline, 0, 1, d.outline), safe: x.safe !== false, master: num(x.master, 0, 1, 1),
    off: ids(x.off), love: ids(x.love), taste: pick(x.taste, TASTES.map((t) => t[0]), 'auto'),
    audio: { source: pick(a.source, ['none', 'mic', 'tab', 'file', 'demo'], 'none'), device: typeof a.device === 'string' ? a.device.slice(0, 200) : '', sensitivity: num(a.sensitivity, 0.4, 2.5, 1), latency: num(a.latency, -100, 1500, 0) },
    output: {
      throwRatio: num(o.throwRatio, 0.15, 8, 1.2), lensShift: num(o.lensShift, -1, 1, 0), viewer: pick(o.viewer, ['front', 'projector'], 'front'),
      sweet: Array.isArray(o.sweet) && o.sweet.length === 3 ? [num(o.sweet[0], -1, 1, 0), num(o.sweet[1], -1, 1, 0), num(o.sweet[2], 0.4, 3, 1)] : [0, 0, 1],
      gamma: num(o.gamma, 1.4, 3, 2.2), maxScale: num(o.maxScale, 0.4, 1, 1),
    },
    surfaces: surfaces.length ? surfaces : d.surfaces,
  };
}

/** Set one value by path, e.g. ['audio', 'latency']. Refuses unknown paths. */
export function patch(show, path, value) {
  const next = structuredClone(show);
  let at = next;
  const keys = Array.isArray(path) ? path : String(path).split('.');
  for (const k of keys.slice(0, -1)) { if (!Object.hasOwn(at, k) || typeof at[k] !== 'object' || !at[k]) return show; at = at[k]; }
  const last = keys[keys.length - 1];
  if (!Object.hasOwn(at, last)) return show;
  at[last] = value;
  return sanitise(next);
}

const KEY = 'umbra.show';
export function load() { try { return sanitise(JSON.parse(localStorage.getItem(KEY))); } catch { return defaults(); } }
export function save(show) { try { localStorage.setItem(KEY, JSON.stringify(show)); } catch { /* private mode: the show still runs */ } }
