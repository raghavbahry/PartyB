// Developer tool: renders stills of scenes with a software GPU and tiles them.
//   node tools/shoot.mjs out.jpg '[{"scene":"dancers","t":20}, ...]' [width] [height] [cols]
import { execSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { start } from '../server.mjs';
import { launch, need } from './browser.mjs';
const sharp = need('sharp');
const [, , out, spec, W = '640', H = '360', cols = '3', roomSpec] = process.argv;
const jobs = JSON.parse(spec), w = +W, h = +H;
const srv = await start(0, '127.0.0.1');
const br = await launch();
const pg = await br.newPage(); pg.on('console', (m) => { if (m.type() === 'error') console.log('[page]', m.text().slice(0, 1500)); }); pg.on('pageerror', (e) => console.log('[pageerror]', e.message));
await pg.goto(`http://127.0.0.1:${srv.port}/tests/harness.html`); await pg.waitForFunction('window.ready', null, { timeout: 60000 });
const room = roomSpec ? JSON.parse(roomSpec) : null;
await pg.evaluate(([w, h, r]) => window.room(w, h, r?.surfaces, r?.opts), [w, h, room]);
const tiles = [];
for (const j of jobs) {
  const r = await pg.evaluate((j) => window.shot(j), j);
  if (r.error) { console.log(j.scene, 'SHADER ERROR\n' + r.error.slice(0, 1800)); continue; }
  console.log(j.scene, `${r.ms.toFixed(0)}ms/frame err=${r.err} ${r.state} beat=${r.beat.toFixed(2)} kick=${r.kick.toFixed(2)} mean=${r.mean.toFixed(1)} lit=${(r.lit * 100).toFixed(0)}%`);
  tiles.push(Buffer.from(r.jpg.split(',')[1], 'base64'));
}
await br.close(); await srv.close();
if (tiles.length === 1) writeFileSync(out, tiles[0]);
else if (tiles.length) { const C = Math.min(+cols, tiles.length), Rn = Math.ceil(tiles.length / C); await sharp({ create: { width: C * w, height: Rn * h, channels: 3, background: '#222' } }).composite(tiles.map((input, i) => ({ input, left: (i % C) * w, top: Math.floor(i / C) * h }))).jpeg({ quality: 88 }).toFile(out); }
process.exit(0);
