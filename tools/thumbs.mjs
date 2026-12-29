// Renders one still per scene for the remote (thumbs/) with a software GPU.
import { mkdirSync } from 'node:fs';
import { start } from '../server.mjs';
import { launch, need } from './browser.mjs';
const sharp = need('sharp');
const J = {
  colossus: { t: 18, genes: { 0: 0.05, 2: 0.55 }, scheme: 'fireice' }, dancers: { t: 31, seed: 0.77, genes: { 0: 0.2, 1: 0.1, 2: 0.5 }, scheme: 'bloodmoon' },
  visage: { t: 28.2, genes: { 0: 0.1 }, scheme: 'gold' }, hunt: { t: 8.1, genes: { 0: 0.05, 2: 0.6, 3: 0.1 }, scheme: 'gold' }, leviathan: { t: 9, genes: { 0: 0.1 }, scheme: 'acid' },
  medusa: { t: 18, scheme: 'glacier' }, ricochet: { t: 8.1, pre: 7, seed: 0.35, genes: { 0: 0.2, 1: 0.5, 2: 0.5 }, scheme: 'fireice' }, collapse: { t: 29.85, frames: 3, genes: { 0: 0.5 }, scheme: 'fireice' }, kinetic: { t: 8.05, genes: { 1: 0.5, 2: 0.6 }, scheme: 'ultraviolet' },
  cathedral: { t: 18, scheme: 'glacier' }, tunnel: { t: 31, scheme: 'ultraviolet' }, swarm: { t: 12, frames: 45, trail: 0.6, genes: { 0: 0.05 }, scheme: 'fireice' }, fluid: { t: 12, frames: 110, genes: { 0: 0.1 }, scheme: 'fireice' },
  ferro: { t: 8.1, scheme: 'ember' }, coral: { t: 14, frames: 90, genes: { 0: 0.2 }, scheme: 'aurora' }, storm: { t: 28.1, genes: { 0: 0.2 }, scheme: 'ultraviolet' }, singularity: { t: 18, scheme: 'fireice' },
  fractal: { t: 8.1, seed: 0.7, genes: { 0: 0.3 }, scheme: 'bloodmoon' }, lasers: { t: 8.02, genes: { 0: 0.1 }, scheme: 'fireice' }, optic: { t: 8.1, genes: { 0: 0.8 }, scheme: 'chrome' }, signal: { t: 8.1, genes: { 0: 0.8 }, scheme: 'aurora' },
  ridges: { t: 8.1, frames: 40, genes: { 0: 0.8 }, scheme: 'glacier' }, hyperbolic: { t: 8.1, genes: { 1: 0.2 }, scheme: 'triad' },
};
mkdirSync('thumbs', { recursive: true });
const srv = await start(0, '127.0.0.1');
const br = await launch();
const pg = await br.newPage(); await pg.goto(`http://127.0.0.1:${srv.port}/tests/harness.html`); await pg.waitForFunction('window.ready', null, { timeout: 60000 });
await pg.evaluate(() => window.room(960, 540));
const only = process.argv.slice(2);
for (const [scene, j] of Object.entries(J)) {
  if (only.length && !only.includes(scene)) continue;
  const r = await pg.evaluate((q) => window.shot(q), { scene, ...j }); if (r.error) { console.log(scene, r.error); continue; }
  await sharp(Buffer.from(r.jpg.split(',')[1], 'base64')).resize(480, 270).jpeg({ quality: 80, mozjpeg: true }).toFile(`thumbs/${scene}.jpg`);
  console.log(scene, r.mean.toFixed(0), `${(r.lit * 100).toFixed(0)}%`);
}
await br.close(); await srv.close(); process.exit(0);
