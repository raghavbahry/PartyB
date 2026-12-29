// Renders the self-directed show to numbered frames with a software GPU.
//   node tools/reel.mjs outDir seed from to [width] [height] [quality]
import { mkdirSync, writeFileSync } from 'node:fs';
import { start } from '../server.mjs';
import { launch } from './browser.mjs';
const [, , dir, seed, from, to, W = '848', H = '480', q = '0.8', roomSpec] = process.argv, FPS = 30;
mkdirSync(dir, { recursive: true });
const srv = await start(0, '127.0.0.1');
const br = await launch();
const pg = await br.newPage(); pg.on('pageerror', (e) => console.log(e.message));
await pg.goto(`http://127.0.0.1:${srv.port}/tests/harness.html`); await pg.waitForFunction('window.ready');
const r = roomSpec ? JSON.parse(roomSpec) : null;
await pg.evaluate(([w, h, r]) => window.room(w, h, r?.surfaces, r?.opts), [+W, +H, r]);
await pg.evaluate((o) => window.begin(o), { seed: +seed, fps: FPS, q: +q, from: +from, show: { outline: r ? 0.3 : 0.25 } });
for (let f = Math.round(+from * FPS); f < Math.round(+to * FPS); f += 5) {
  const x = await pg.evaluate(() => window.advance(5, true));
  x.frames.forEach((d, k) => writeFileSync(`${dir}/${String(f + k).padStart(5, '0')}.jpg`, Buffer.from(d.split(',')[1], 'base64')));
  if (f % 60 < 5) console.log(x.t.toFixed(1), x.scene, x.state);
}
await br.close(); await srv.close(); process.exit(0);
