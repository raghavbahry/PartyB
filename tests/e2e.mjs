// The whole product in a real browser: stage, phone, microphone, camera scan, both
// kinds of link. Needs Chrome and Playwright, so it is separate from `npm test`.
//   node tests/e2e.mjs
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { start } from '../server.mjs';
import { launch, need } from '../tools/browser.mjs';

const { PeerServer } = need('peer');
const wav = join(tmpdir(), 'umbra-room.wav');
execFileSync('node', ['tools/make-wav.mjs', wav, '130', 'mic']);

const srv = await start(0, '127.0.0.1'), base = `http://127.0.0.1:${srv.port}`;
const br = await launch(['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${wav}`, '--disable-features=WebRtcHideLocalIpsWithMdns']);
const problems = [];
const watch = (p, who) => { p.on('pageerror', (e) => problems.push(`${who}: ${e.message}`)); p.on('console', (m) => { if (m.type() === 'error' && !/404|ERR_|WebSocket/.test(m.text())) problems.push(`${who}: ${m.text().slice(0, 300)}`); }); return p; };
const until = async (p, fn, arg, ms = 25000) => { await p.waitForFunction(fn, arg, { timeout: ms, polling: 100 }); };
let n = 0; const step = async (name, fn) => { const t = Date.now(); await fn(); console.log(`ok ${++n} - ${name} (${((Date.now() - t) / 1000).toFixed(1)}s)`); };

const phoneCtx = (extra = {}) => br.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, permissions: ['camera', 'microphone'], ...extra });
let stage, phone, stageCtx;
try {
  await step('stage opens, draws and shows a pairing code', async () => {
    stageCtx = await br.newContext({ viewport: { width: 640, height: 360 }, permissions: ['microphone'] });
    stage = watch(await stageCtx.newPage(), 'stage'); await stage.goto(`${base}/`);
    await until(stage, () => umbra.engine.frame > 5 && document.querySelector('#qr svg'));
  });
  await step('a phone joins over Wi-Fi', async () => {
    const url = (await stage.evaluate(() => umbra.link.url())).replace(/\/\/[^:/]+:/, '//127.0.0.1:'); assert.match(url, /#r=[a-z2-9]{10}&via=lan/);
    phone = watch(await (await phoneCtx()).newPage(), 'phone'); await phone.goto(url);
    await until(phone, () => !document.getElementById('app').hidden && remote.now.pal); await until(stage, () => umbra.link.remotes === 1);
  });
  await step('the microphone locks onto the beat', async () => {
    await stage.click('[data-source=mic]'); await until(stage, () => document.body.classList.contains('live'));
    await until(stage, () => Math.abs(umbra.brain.bpm - 130) < 0.6 && umbra.brain.conf > 0.6, null, 40000);
    await until(phone, () => Math.abs(remote.now.bpm - 130) < 1);
  });
  await step('live picture reaches the phone', async () => { await until(phone, () => document.getElementById('frame').src.length > 1500 && document.getElementById('frame').naturalWidth >= 320); });
  await step('phone controls the show', async () => {
    const box = await phone.locator('[data-hold=blackout]').boundingBox(); await phone.mouse.move(box.x + 20, box.y + 20); await phone.mouse.down();
    await until(stage, () => umbra.director.hold.blackout); await phone.mouse.up(); await until(stage, () => !umbra.director.hold.blackout);
    await phone.locator('[data-tab=scenes]').click(); await phone.locator('[data-id=tunnel] .play').click(); await until(stage, () => umbra.director.layer.scene === 'tunnel', null, 60000);
    await until(phone, () => document.querySelector('.scene.now')?.dataset.id === 'tunnel');
    await phone.locator('[data-tab=live]').click();
    await phone.getByRole('slider', { name: 'Intensity' }).evaluate((e) => { e.value = 0.3; e.dispatchEvent(new Event('input', { bubbles: true })); }); await until(stage, () => umbra.show.intensity === 0.3);
    await phone.locator('.chip', { hasText: 'Gold leaf' }).click(); await until(stage, () => umbra.show.scheme === 'gold');
    await phone.locator('[data-cmd=drop]').click(); await until(stage, () => umbra.sig.dropAge < 4);
    await phone.getByRole('slider', { name: 'Trip', exact: true }).evaluate((e) => { e.value = 1; e.dispatchEvent(new Event('input', { bubbles: true })); }); await until(stage, () => umbra.show.trip === 1);
  });
  await step('Indian and erotic dancers have a switch each', async () => {
    const has = (id) => stage.evaluate((x) => !umbra.show.off.includes(x), id), sw = (name) => phone.getByRole('switch', { name: new RegExp(`^${name}`) }); await phone.locator('[data-tab=scenes]').click();
    await sw('Indian dancers').click(); await until(stage, () => umbra.show.off.includes('kathak')); assert.ok(await has('chrome') && await has('dragon') && await has('crew'));
    await sw('Erotic dancers').click(); await until(stage, () => umbra.show.off.includes('chrome') && umbra.show.off.includes('silk')); assert.ok(await has('dragon') && !(await has('crew')), 'no dancers left at all');
    await sw('Indian dancers').click(); await until(stage, () => !umbra.show.off.includes('kathak')); assert.ok(!(await has('chrome'))); await sw('Erotic dancers').click(); await until(stage, () => umbra.show.off.length === 0); await phone.locator('[data-tab=live]').click();
  });
  await step('dragging a corner on the phone moves the wall, and it is remembered', async () => {
    await phone.locator('[data-tab=walls]').click(); const ed = phone.locator('#editor > svg'); await ed.waitFor(); const b = await ed.boundingBox();
    const k = b.width / 1680, x = b.x + (40 + 0.06 * 1600) * k, y = b.y + (40 + 0.06 * 900) * k;
    await phone.mouse.move(x, y); await phone.mouse.down(); await phone.mouse.move(x + 30, y + 20, { steps: 5 }); await phone.mouse.up();
    await until(stage, () => umbra.show.surfaces[0].corners[0][0] > 0.12); await phone.getByRole('button', { name: 'Add a wall' }).click(); await until(stage, () => umbra.engine.views.length === 2);
    await phone.getByRole('radio', { name: 'Mirrored' }).click(); await until(stage, () => umbra.engine.routing === 'mirror'); await phone.getByRole('radio', { name: 'One world' }).click();
    await phone.getByRole('radio', { name: 'Hexagon' }).click(); await until(stage, () => umbra.show.surfaces.some((s) => s.shape === 'hexagon'));
    await stage.waitForTimeout(700); assert.equal((await stage.evaluate(() => JSON.parse(localStorage.getItem('umbra.show')))).surfaces.length, 2);
  });
  await step('blacking out a part of the wall from the phone', async () => {
    await phone.getByRole('button', { name: 'Black out a part' }).click(); await until(stage, () => umbra.show.surfaces.some((s) => s.cuts.length === 1)); await phone.waitForTimeout(500);
    const box = await phone.evaluate(() => { const q = document.querySelectorAll('#editor polygon'); const p = [...q].find((e) => e.getAttribute('fill') === '#000'); const r = p.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; }), before = await stage.evaluate(() => umbra.show.surfaces.find((s) => s.cuts.length).cuts[0]);
    await phone.mouse.move(box[0] + box[2] / 2, box[1] + box[3] / 2); await phone.mouse.down(); await phone.mouse.move(box[0] + box[2] / 2 + 12, box[1] + box[3] / 2 + 8, { steps: 5 }); await phone.mouse.up(); await phone.waitForTimeout(400);
    const moved = await stage.evaluate(() => umbra.show.surfaces.find((s) => s.cuts.length).cuts[0]); assert.ok(moved.x > before.x && moved.y > before.y && Math.abs(moved.w - before.w) < 1e-6, JSON.stringify([before, moved]));
    await phone.mouse.move(box[0] + box[2] + 12, box[1] + box[3] + 8); await phone.mouse.down(); await phone.mouse.move(box[0] + box[2] + 24, box[1] + box[3] + 20, { steps: 5 }); await phone.mouse.up(); await phone.waitForTimeout(400);
    const grown = await stage.evaluate(() => umbra.show.surfaces.find((s) => s.cuts.length).cuts[0]); assert.ok(grown.w > moved.w && grown.h > moved.h, 'corner did not resize it');
    await phone.getByRole('radio', { name: 'Round' }).click(); await until(stage, () => umbra.show.surfaces.find((s) => s.cuts.length).cuts[0].round === true); if (process.env.SHOTS) await phone.screenshot({ path: `${process.env.SHOTS}/dark.png` });
    const lum = await stage.evaluate(async () => { const e = umbra.engine, v = e.views.find((q) => q.cutN), c = v.surface.cuts[0], { applyH } = await import('/js/core/math.js'); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); const p = applyH(v.H, [c.x + c.w / 2, c.y + c.h / 2]), k = document.createElement('canvas'); k.width = 8; k.height = 8; return new Promise((done) => requestAnimationFrame(() => { k.getContext('2d').drawImage(e.canvas, p[0] * e.canvas.width - 4, p[1] * e.canvas.height - 4, 8, 8, 0, 0, 8, 8); done(Math.max(...k.getContext('2d').getImageData(0, 0, 8, 8).data.filter((_, i) => i % 4 < 3))); })); }); assert.ok(lum < 3, `light leaked into the dark part: ${lum}`);
    await phone.getByRole('button', { name: 'Light it again' }).click(); await until(stage, () => umbra.show.surfaces.every((s) => s.cuts.length === 0));
  });
  await step('adding a floor builds a room things can bounce in', async () => {
    await phone.evaluate(() => { const r = window.remote; void r; }); await phone.getByRole('button', { name: 'Remove this wall' }).click(); await until(stage, () => umbra.show.surfaces.length === 1);
    await stage.evaluate(() => {}); await phone.getByRole('button', { name: 'Add the floor' }).click(); await until(stage, () => umbra.show.surfaces.length === 2 && umbra.engine.room.floor && umbra.director.room.floor);
    assert.match(await phone.locator('#room p').innerText(), /1 wall, 1 floor/); assert.ok(await phone.locator('#room text.angle').count() === 1);
    await stage.evaluate(() => umbra.director.command('scene', { id: 'ricochet', now: true })); await until(stage, () => { const e = umbra.engine, s = [...e.stores.values()].find((q) => q.scene === 'ricochet'); return umbra.director.layer.scene === 'ricochet' && s?.store.px?.count > 3; }, null, 60000);
    await stage.keyboard.press('v'); await stage.waitForTimeout(400); assert.equal(await stage.evaluate(() => umbra.engine.gpu.gl.getError()), 0); await stage.keyboard.press('v');
    await phone.getByRole('radio', { name: 'Wall', exact: true }).click(); await until(stage, () => !umbra.engine.room.floor); await phone.getByRole('radio', { name: 'Floor or table' }).click(); await until(stage, () => !!umbra.engine.room.floor);
  });
  await step('camera scan maps the wall by itself', async () => {
    // A stand-in camera: sees the projector's stripes from a crooked angle, half a beat late.
    const cam = watch(await (await phoneCtx()).newPage(), 'scan phone');
    await cam.exposeFunction('scanStep', () => stage.evaluate(() => umbra.scanning));
    await cam.addInitScript(() => {
      navigator.mediaDevices.getUserMedia = async () => {
        const { patternAt } = await import('/js/map/scan.js'), { homography4, applyH } = await import('/js/core/math.js');
        const c = document.createElement('canvas'); c.width = 640; c.height = 360; const g = c.getContext('2d'), im = g.createImageData(640, 360);
        const H = homography4([[90, 60], [560, 95], [600, 330], [60, 300]], [[0, 0], [1, 0], [1, 1], [0, 1]]);
        const uv = Array.from({ length: 640 * 360 }, (_, i) => applyH(H, [i % 640, (i / 640) | 0])); const st = c.captureStream(20); let shown = '';
        const draw = async () => { const s = await window.scanStep(); setTimeout(() => { const key = JSON.stringify(s?.step || 0); if (key !== shown) { shown = key; for (let i = 0; i < uv.length; i++) { const [u, v] = uv[i]; const on = s && u >= 0 && u < 1 && v >= 0 && v < 1 ? patternAt(s.plan, s.step, u, v) : 0; const q = 12 + on * 170 + Math.random() * 6; im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = q; im.data[i * 4 + 3] = 255; } } g.putImageData(im, 0, 0); draw(); }, 40); };
        draw(); return st;
      };
    });
    await cam.goto(`${base}/remote.html#r=${await stage.evaluate(() => umbra.link.code)}&via=lan`); await until(cam, () => !document.getElementById('app').hidden && remote.info.out);
    await cam.locator('[data-tab=walls]').click(); await cam.getByRole('button', { name: 'Scan the room' }).click(); await cam.getByRole('button', { name: 'Start the scan' }).click();
    await cam.getByRole('button', { name: 'Use this' }).click({ timeout: 90000 }).catch(async (e) => { throw new Error(`scan said: ${await cam.locator('#scan .sheet').innerText()} (${e.message.slice(0, 60)})`); });
    await until(stage, () => umbra.show.surfaces.length === 1).catch(async () => { throw new Error(`surfaces: ${await stage.evaluate(() => JSON.stringify(umbra.show.surfaces.map((s) => s.corners)))} phone ${await cam.evaluate(() => JSON.stringify(remote.show.surfaces.map((s) => s.corners)))}`); });
    const c = await stage.evaluate(() => umbra.show.surfaces[0].corners);
    c.flat().forEach((v) => assert.ok(v > -0.02 && v < 1.02)); assert.equal(await stage.evaluate(() => umbra.scanning), null, 'show resumes'); await cam.context().close();
  });
  await step('nonsense from the network is ignored', async () => {
    await phone.evaluate(async () => { const { RemoteLink } = await import('/js/core/link.js'); const l = new RemoteLink(new URLSearchParams(location.hash.slice(1)).get('r'), 'lan'); l.start(); await new Promise((r) => setTimeout(r, 800)); for (const m of [null, 5, { t: 'set', path: '__proto__.x', value: 1 }, { t: 'set', path: 'surfaces', value: 'boom' }, { t: 'cmd', name: 'constructor' }, { t: 'load', show: { surfaces: [{ corners: [[NaN]] }] } }, { t: 'scan', step: 1e9 }, { t: 'edit', on: true, sel: { id: 'zz', corner: 99 } }, { t: 'edit', on: false }]) l.send(m); });
    await stage.waitForTimeout(900); const f = await stage.evaluate(() => umbra.engine.frame); await until(stage, (f) => umbra.engine.frame > f + 3, f); assert.ok(await stage.evaluate(() => umbra.show.surfaces.length >= 1 && ({}).x === undefined));
  });
  await step('phone reconnects by itself after the stage reloads', async () => {
    await phone.locator('[data-tab=live]').click(); await phone.locator('.chip', { hasText: 'Aurora' }).click(); await until(stage, () => umbra.show.scheme === 'aurora'); await stage.waitForTimeout(700);
    await stage.reload(); await until(stage, () => umbra.engine.frame > 2); await until(phone, () => !document.body.classList.contains('lost') && remote.now.scene, null, 30000); await until(stage, () => umbra.link.remotes >= 1, null, 20000);
    assert.equal(await stage.evaluate(() => umbra.show.scheme), 'aurora', 'show restored');
  });
  await step('survives losing the graphics chip', async () => {
    await stage.evaluate(async () => { const x = umbra.engine.gpu.gl.getExtension('WEBGL_lose_context'); x.loseContext(); await new Promise((r) => setTimeout(r, 500)); x.restoreContext(); });
    await until(stage, () => !umbra.engine.lost); const f = await stage.evaluate(() => umbra.engine.frame); await until(stage, (f) => umbra.engine.frame > f + 5, f, 60000); assert.equal(await stage.evaluate(() => umbra.engine.gpu.gl.getError()), 0);
  });
  await step('built-in drawer drives the same screen', async () => {
    await stage.click('[data-source=demo]'); await until(stage, () => document.body.classList.contains('live'), null, 60000); await stage.keyboard.press('c');
    const fr = stage.frameLocator('#drawer'); await fr.locator('#app').waitFor({ state: 'visible', timeout: 20000 }); await fr.locator('[data-cmd=mutate]').click(); await stage.click('#out', { position: { x: 20, y: 20 } });
  });
  await stage.context().close(); await phone.context().close();

  await step('phone joins over the internet route (WebRTC, local broker)', async () => {
    const port = 9471, ps = PeerServer({ port, host: '127.0.0.1', path: '/' });
    const inject = (p) => p.addInitScript((port) => { globalThis.UMBRA_PEER = { host: '127.0.0.1', port, path: '/', secure: false, debug: 0, config: { iceServers: [] } }; }, port);
    const sc = await br.newContext({ viewport: { width: 480, height: 270 } }), s = watch(await sc.newPage(), 'stage/rtc'); await inject(s);
    await s.route('**/api/info', (r) => r.fulfill({ status: 404, body: '' })); await s.goto(`${base}/`); await until(s, () => umbra.link.peer?.open);
    const pc = await phoneCtx(), p = watch(await pc.newPage(), 'phone/rtc'); await inject(p); await p.goto(`${base}/remote.html#r=${await s.evaluate(() => umbra.link.code)}`);
    await until(p, () => !document.getElementById('app').hidden && remote.now.pal, null, 30000); await p.locator('[data-cmd=next]').click(); await until(p, () => document.getElementById('frame').src.length > 1000);
    await p.getByRole('slider', { name: 'Glow' }).evaluate((e) => { e.value = 0.11; e.dispatchEvent(new Event('input', { bubbles: true })); }); await until(s, () => umbra.show.glow === 0.11);
    await sc.close(); await pc.close(); ps.close?.();
  });
  await step('no errors anywhere', async () => assert.deepEqual(problems, []));
  console.log(`\nall ${n} passed`);
} catch (e) { console.error('\nFAILED', e.message, '\n', problems.join('\n')); process.exitCode = 1; }
await br.close(); await srv.close(); process.exit();
