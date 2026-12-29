// Endurance: plays the whole track with the director on, checking every half second
// for graphics errors, black screens and leaked GPU memory.   node tools/soak.mjs [seed]
import { start } from '../server.mjs';
import { launch } from './browser.mjs';
const seed = +(process.argv[2] || 1), W = 256, H = 144;
const srv = await start(0, '127.0.0.1');
const br = await launch();
const pg = await br.newPage(); let bad = 0; pg.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('404')) { bad++; console.log('[page]', m.text().slice(0, 300)); } }); pg.on('pageerror', (e) => { bad++; console.log('[error]', e.message); });
await pg.addInitScript(() => { const g = WebGL2RenderingContext.prototype; window.live = { tex: 0, fbo: 0, buf: 0 }; for (const [c, d, k] of [['createTexture', 'deleteTexture', 'tex'], ['createFramebuffer', 'deleteFramebuffer', 'fbo'], ['createBuffer', 'deleteBuffer', 'buf']]) { const a = g[c], b = g[d]; g[c] = function (...x) { window.live[k]++; return a.apply(this, x); }; g[d] = function (...x) { if (x[0]) window.live[k]--; return b.apply(this, x); }; } });
await pg.goto(`http://127.0.0.1:${srv.port}/tests/harness.html`); await pg.waitForFunction('window.ready');
const rooms = [[[[0, 0], [1, 0], [1, 1], [0, 1]]], [[[0.04, 0.2], [0.5, 0.3], [0.5, 0.85], [0.02, 0.95]], [[0.5, 0.3], [0.97, 0.18], [0.99, 0.97], [0.5, 0.85]], [[0.3, 0.02], [0.7, 0.02], [0.68, 0.2], [0.32, 0.2]]], [[[0.13138, 0.18465], [0.36539, 0.19573], [0.38014, 0.60528], [0.18114, 0.69059]], [[0.36539, 0.19573], [0.62532, 0.19494], [0.61135, 0.61147], [0.38014, 0.60528]], [[0.62532, 0.19494], [0.85982, 0.18182], [0.80899, 0.71163], [0.61135, 0.61147]], [[0.24796, 0.60173], [0.75072, 0.61521], [0.90126, 0.86429], [0.07776, 0.82806]]]];
// every other night the walls have windows in them
const cuts = seed % 2 ? [{ x: 0.35, y: 0.3, w: 0.25, h: 0.35, round: false, solid: true }, { x: 0.72, y: 0.2, w: 0.14, h: 0.2, round: true, solid: true }] : [], room = rooms[seed % 3].map((c, i) => (i === (seed % 3 === 2 ? 1 : 0) ? { corners: c, extra: { cuts } } : c));
await pg.evaluate(([w, h, r]) => window.room(w, h, r), [W, H, room]);
await pg.evaluate(async () => { for (const id of window.ids) await window.people(window.eng(), id); }); // everyone is backstage before the doors open
const NIGHTS = [['indian', 0.3], ['club', 0.1], ['soul', 0.85], ['hiphop', 0.2], ['latin', 0.4], ['rock', 0.1], ['jazz', 0.6]], [style, tender] = NIGHTS[seed % NIGHTS.length]; // a different kind of night for every seed
await pg.evaluate(([seed, style, tender]) => window.begin({ seed, fps: 20, q: 0.6, ears: { style, sure: 0.8, feel: { tender }, vigour: 1 - tender } }), [seed, style, tender]);
const seen = new Map(); let dark = 0, worstDark = 0, peak = 0; const T0 = Date.now();
for (;;) {
  const r = await pg.evaluate(() => window.advance(10));
  if (r.err) { bad++; console.log('GL error', r.err, 'in', r.scene, 'at', r.t.toFixed(1)); }
  const s = seen.get(r.scene) || { n: 0, sum: 0, lo: 999 }; s.n++; s.sum += r.mean; s.lo = Math.min(s.lo, r.mean); seen.set(r.scene, s);
  dark = r.mean < 1.5 && r.master > 0.5 ? dark + 1 : 0; worstDark = Math.max(worstDark, dark); if (dark === 6) { bad++; console.log('stuck dark in', r.scene, 'at', r.t.toFixed(1), r.state); }
  const live = await pg.evaluate(() => window.live); peak = Math.max(peak, live.tex);
  if (r.t > 40 && r.t < 41) await pg.evaluate(() => window.route('mirror')); if (r.t > 80 && r.t < 81) await pg.evaluate(() => window.route('solo')); if (r.t > 120 && r.t < 121) await pg.evaluate(() => window.route('world'));
  if (r.t > 100 && r.t < 100.6) await pg.evaluate(() => window.pull()); // the graphics chip dies mid-show
  if (r.t > 155) { console.log(`seed ${seed} (${style}): ${seen.size} scenes, textures now ${live.tex} peak ${peak}, framebuffers ${live.fbo}, buffers ${live.buf}, longest dark ${worstDark / 2}s, ${((Date.now() - T0) / 1000).toFixed(0)}s to run`); break; }
}
for (const [k, s] of seen) console.log(`  ${k.padEnd(12)} brightness ${(s.sum / s.n).toFixed(0)} min ${s.lo.toFixed(0)}`);
await br.close(); await srv.close(); console.log(bad ? `FAILED: ${bad} problems` : 'clean'); process.exit(bad ? 1 : 0);
