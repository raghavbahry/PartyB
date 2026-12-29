// The listening room. Runs the two networks away from the picture, so neither can make
// the other stutter. If the device cannot keep up it does with less, and says so.

import { Pulse, Taster, unpack } from './nets.js';

let pulse = null, taster = null, sr = 48000, nets = {}, count = 0, busy = 0, since = 0, due = 0, level = 3;
const get = async (name) => { const r = await fetch(new URL(`../../nets/${name}.bin`, import.meta.url)); if (!r.ok) throw new Error(`${name}: ${r.status}`); return unpack(await r.arrayBuffer()); };
const make = () => { count = 0; pulse = nets.beat && level > 0 ? new Pulse(nets.beat, sr) : null; taster = nets.tags ? new Taster(nets.tags, sr) : null; due = sr * 1.4; };

self.onmessage = async (e) => {
  const m = e.data;
  if (m.sr) { const fresh = m.sr !== sr || !pulse; sr = m.sr; if (fresh && (nets.beat || nets.tags)) make(); return; }
  if (!m.b) return; const t0 = performance.now(), out = []; count += m.b.length;
  // each reading is stamped with the moment it is about, on the clock the sound came in on
  pulse?.push(m.b, (at, beat, down, low) => out.push(m.t - (count - at) / sr, beat, down, low)); if (out.length) self.postMessage({ beats: out });
  if (taster) { taster.push(m.b); if (count > due && taster.ready) { due = count + sr * 2; self.postMessage({ tags: taster.taste() }); } }
  busy += performance.now() - t0; since += (m.b.length / sr) * 1000;
  if (since > 4000) { const load = busy / since; busy = since = 0; if (load > 0.55 && level > 0) { level = level > 1 ? 1 : 0; if (level) { nets.beat.models = [1]; } else nets.tags = null; make(); self.postMessage({ level, load }); } }
};
Promise.allSettled([get('beat').then((n) => (nets.beat = n)), get('tags').then((n) => (nets.tags = n))]).then((r) => { make(); self.postMessage({ ready: r.map((x) => x.status === 'fulfilled'), why: r.map((x) => x.reason?.message).filter(Boolean) }); });
