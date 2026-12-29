// Renders a cut film from a cue sheet, on the beat of the demo track.
//   node tools/film.mjs outDir cues.json [width] [height] [quality] [fps]
// Add "wav": "path/in/repo.wav" to play a recording and let it be heard for real, and "show": { "auto": true } to let it run itself.
// cues.json: { "from": 20, "to": 60, "cues": [{ "t": 20, "scene": "kathak", "scheme": "gold", "room": {…} }] }
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { start } from '../server.mjs';
import { launch } from './browser.mjs';
const [, , dir, file, W = '1280', H = '720', q = '1', F = '24'] = process.argv, FPS = +F, S = JSON.parse(readFileSync(file)); mkdirSync(dir, { recursive: true });
const srv = await start(0, '127.0.0.1'), br = await launch(), pg = await br.newPage(); pg.on('pageerror', (e) => console.log(e.message)); pg.on('console', (m) => m.type() === 'error' && !/404/.test(m.text()) && console.log(m.text().slice(0, 300)));
await pg.goto(`http://127.0.0.1:${srv.port}/tests/harness.html`); await pg.waitForFunction('window.ready');
if (S.wav) console.log('tape', await pg.evaluate((u) => window.record(u), `/${S.wav}`));
const room = (r) => pg.evaluate(([w, h, r]) => { window.room(w, h, r?.surfaces, r?.opts); }, [+W, +H, r || null]);
await room(S.cues[0].room); await pg.evaluate(async (ids) => { for (const id of ids) await window.people(window.eng(), id); }, S.show?.auto ? await pg.evaluate(() => window.ids) : [...new Set(S.cues.map((c) => c.scene).filter(Boolean))]);
console.log(await pg.evaluate((o) => window.begin(o), { seed: S.seed || 3, fps: FPS, q: +q, from: S.from, show: { outline: 0, auto: false, ...(S.show || {}) } }));
const cues = [...S.cues]; let f = Math.round(S.from * FPS); const end = Math.round(S.to * FPS);
for (; f < end; f++) {
  while (cues.length && f / FPS >= cues[0].t - 1e-6) { const c = cues.shift(); if (c.room !== undefined) await room(c.room); await pg.evaluate((c) => window.cue(c), c); }
  const out = `${dir}/${String(f - Math.round(S.from * FPS)).padStart(5, '0')}.jpg`, x = await pg.evaluate(() => window.advance(1, true)); writeFileSync(out, Buffer.from(x.frames[0].split(',')[1], 'base64')); if (f % FPS === 0) console.log(x.t.toFixed(1), x.scene, x.state, x.style || '', existsSync(out));
}
await br.close(); await srv.close(); process.exit(0);
