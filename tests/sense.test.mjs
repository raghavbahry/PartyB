import test from 'node:test';
import assert from 'node:assert/strict';
import { Director } from '../js/show/director.js';
import { SENSE, TASTES, isPeople, lean, shared, suits, way } from '../js/show/sense.js';
import { defaults } from '../js/show/state.js';
import { SCENES } from '../js/scenes/index.js';
import { Cloth, beats } from '../js/people/cloth.js';

const ears = (style, tender, vigour, energy = 0.75) => ({ style, sure: 0.8, feel: { tender }, vigour, energy });
/** An evening of one kind of music: what gets chosen, and what it grew out of. */
function evening(k, show = defaults(), n = 400) {
  const d = new Director({ seed: 7 }), seen = {}; let linked = 0, body = 0, longest = 0, run = 0;
  for (let i = 0; i < n; i++) { d.ears = k; const id = d.choose(['groove', 'peak', 'groove', 'break', 'drop'][i % 5], show), from = d.layer.scene; d.clock += 28; linked += !!shared(from, id); body += isPeople(id); run = isPeople(id) ? run + 1 : 0; longest = Math.max(longest, run); d.cut(d.makeLayer(id)); seen[id] = (seen[id] || 0) + 1; }
  return { seen, linked: linked / n, body: body / n, longest, top: Object.entries(seen).sort((a, b) => b[1] - a[1]).map((x) => x[0]) };
}

test('every scene knows what music it belongs to and what it begins and ends on', () => {
  for (const s of SCENES) { const q = SENSE[s.id]; assert.ok(q, s.id); assert.ok(q.in.length && q.out.length && q.fierce >= 0 && q.fierce <= 1, s.id); }
});
test('Bollywood brings the Indian dancers, a ballad never brings the lasers', () => {
  const indian = evening(ears('indian', 0.3, 0.7)).top.slice(0, 5).filter((id) => ['temple', 'kathak', 'garba', 'bhangra', 'filmi'].includes(id)); assert.ok(indian.length >= 3, indian.join());
  const slow = evening(ears('soul', 0.9, 0.3, 0.35)); const loud = ['lasers', 'collapse', 'tunnel', 'hunt', 'bhangra'].reduce((s, id) => s + (slow.seen[id] || 0), 0) / 400; assert.ok(loud < 0.08, `${(loud * 100).toFixed(0)}% furious scenes in a ballad`);
  assert.ok(suits('tango', ears('latin', 0.6, 0.4, 0.4)) > 3 * suits('collapse', ears('latin', 0.9, 0.3, 0.3)));
});
test('changes have a reason more often than chance, and dancers take turns with everything else', () => {
  for (const k of [ears('club', 0.1, 0.9), ears('indian', 0.4, 0.6), ears('pop', 0.4, 0.6), ears(null, 0.4, 0.5)]) { const e = evening(k); assert.ok(e.linked > 0.3, `linked ${e.linked}`); assert.ok(e.body > 0.3 && e.body < 0.65, `dancers ${e.body}`); assert.ok(e.longest <= 6, `${e.longest} dancers in a row`); }
  for (const a of SCENES) for (const b of SCENES) if (a !== b) { const w = way(a.id, b.id, false); assert.ok(w.type >= 1 && w.type <= 10, `${a.id} to ${b.id}`); }
});
test('a host can say what kind of night it is', () => {
  const heard = ears('jazz', 0.2, 0.7); for (const [id] of TASTES) { const e = lean(heard, id); if (id === 'auto') assert.equal(e, heard); else if (id === 'romance') assert.ok(e.feel.tender > 0.8 && e.style === 'jazz'); else assert.ok(e.style === id && e.sure > 0.8); }
  const five = ['temple', 'kathak', 'garba', 'bhangra', 'filmi'], e = evening(lean(heard, 'indian')), share = five.reduce((s, id) => s + (e.seen[id] || 0), 0) / 400; assert.ok(share > 0.33, `${(share * 100).toFixed(0)}% Indian`);
});
test('a reel that is switched off never comes up, however few are left', () => {
  const show = defaults(); show.off = SCENES.map((s) => s.id).filter((id) => !['filmi', 'tunnel', 'fluid'].includes(id)); const e = evening(ears('rock', 0.2, 0.9), show, 120);
  assert.deepEqual(Object.keys(e.seen).sort(), ['filmi', 'fluid', 'tunnel']); assert.ok(Math.min(...Object.values(e.seen)) > 15, JSON.stringify(e.seen));
});
test('a frame is always cut into whole steps, so nothing that hangs can shudder', () => {
  for (const dt of [1 / 120, 1 / 60, 1 / 59.3, 1 / 48, 1 / 30, 0.05]) { const [n, h] = beats(dt, 1 / 180, 8); assert.ok(Math.abs(n * h - Math.min(dt, 8 / 180)) < 1e-9); }
  const width = 0.4, cols = 5, rows = 10, C = new Cloth({ cols, rows, width: () => width, drop: 0.8, pins: Array.from({ length: cols }, (_, i) => ({ i })) }), at = (t) => (p) => [(p.i / 4 - 0.5) * width + 0.3 * Math.sin(t * 5), 1, 0];
  C.hold(at(0)); C.drape([0, 0, 0]); const x = []; for (let i = 0; i < 400; i++) { C.hold(at(i / 60)); C.step(1 / 60, null, 0); x.push(C.P[(rows - 1) * cols * 3 + 6]); }
  let v = 0, a = 0; for (let i = 100; i < 398; i++) { v += Math.abs(x[i + 1] - x[i]); a += Math.abs(x[i + 2] - 2 * x[i + 1] + x[i]); } assert.ok(v / 298 > 0.004, 'it swings'); assert.ok(a / v < 0.25, `shudder ${(a / v).toFixed(2)}`);
});
