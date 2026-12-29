// The stage: owns the show, the ear, the brain, the director and the picture.
// Everything else (phone, drawer) is a guest that sends requests.

import { Brain, NOTES } from './audio/brain.js';
import { Ear, EarError } from './audio/input.js';
import { StageLink, newCode, validCode } from './core/link.js';
import { clamp } from './core/math.js';
import { Engine } from './render/engine.js';
import { scanPlan } from './map/scan.js';
import { byId } from './scenes/index.js';
import { Director } from './show/director.js';
import { toCss } from './show/palette.js';
import { Signal } from './show/signal.js';
import { load, patch, sanitise, save } from './show/state.js';
import { qrSvg } from './ui/qr.js';

const $ = (id) => document.getElementById(id);
const canvas = $('out'), startPane = $('start');
let show = load();
let engine, brain = new Brain(48000, { sensitivity: show.audio.sensitivity });
const sig = new Signal();
let crowd = false; // V: see the room as the crowd would, on a screen with no projector
let events = [], started = false, editing = null, scan = null, watching = new Map(), errors = 0;
const stats = { fps: 60, scale: 1 };
/** An iPad calls itself a Mac. Its screen has far more pixels than AirPlay or a projector will show, so they go into frame rate instead. */
const pad = navigator.maxTouchPoints > 1 && /Mac|iPad/.test(navigator.platform || '');

function say(text, ms = 5000) {
  const t = $('toast'); t.textContent = text; t.hidden = !text; clearTimeout(say.t); if (text) say.t = setTimeout(() => { t.hidden = true; }, ms);
  link?.send({ t: 'toast', text });
}

// ---- picture ------------------------------------------------------------------------
try { engine = new Engine(canvas, pad ? { quality: 0.8 } : {}); } catch {
  document.body.classList.add('broken'); $('start-msg').textContent = 'This browser has no WebGL 2. Use a current Chrome, Edge or Safari.';
}
const director = new Director({
  ready: (id) => engine?.ready(id),
  broken: (id) => engine?.broken(id),
});

function fit() {
  if (!engine) return;
  const dpr = Math.min(devicePixelRatio || 1, 2);
  let w = Math.round(innerWidth * dpr), h = Math.round(innerHeight * dpr);
  const k = Math.min(1, (pad ? 1920 : 2560) / Math.max(w, h)) * show.output.maxScale; // beyond this the GPU is better spent on detail
  w = Math.max(320, Math.round(w * k)); h = Math.max(180, Math.round(h * k));
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  const room = engine.setRoom(show.surfaces, { ...show.output, routing: show.routing });
  director.room = { floor: show.routing === 'world' && !!room.floor, angled: show.routing === 'world' && room.joints.some((j) => Math.abs(j.angle - 180) > 8), walls: room.frames.length };
}
addEventListener('resize', fit);
if (engine) {
  fit(); engine.program(byId[director.layer.scene]);
  engine.onlost = () => say('The graphics chip reset. Recovering.');
  engine.onrestored = () => { fit(); say('Back.'); };
}

// ---- sound --------------------------------------------------------------------------
/** Two small networks listen along in their own thread. Without them it still hears a kick drum. */
let ears = null;
function wakeEars(rate) {
  if (!ears) {
    try { ears = new Worker(new URL('./audio/listen-worker.js', import.meta.url), { type: 'module' }); } catch (e) { console.warn('no listening thread', e); return; }
    ears.onerror = (e) => { console.warn('listening thread stopped', e.message); ears.terminate(); ears = { postMessage() {} }; };
    ears.onmessage = ({ data: m }) => { if (m.beats) for (let i = 0; i < m.beats.length; i += 4) brain.hear(m.beats[i], m.beats[i + 1], m.beats[i + 2], m.beats[i + 3]); else if (m.tags) brain.taste(m.tags); else if (m.ready) { status.ears = m.ready[0]; if (m.why?.length) console.warn('listening with less:', m.why.join(', ')); } };
  }
  ears.postMessage({ sr: rate });
}
const ear = new Ear({
  onblock: (b, t) => { ears?.postMessage({ b, t }); try { brain.process(b, t); } catch (e) { console.error(e); brain.reset(); } const ev = brain.drain(); if (ev.length) events.push(...ev); if (events.length > 400) events.splice(0, 200); },
  onstatus: (s) => {
    if (s.kind === 'lost') say(s.source === 'mic' ? 'The microphone went away. Looking for it.' : 'The shared tab stopped. Pick a source again.');
    if (s.kind === 'running') status.sound = s.label || s.source;
    if (s.kind === 'loading') say('Composing the demo track');
    if (s.kind === 'idle' || s.kind === 'lost') status.sound = '';
    status.kind = s.kind; pushInfo();
  },
});
const status = { sound: '', kind: 'idle', devices: [] };

async function listen(source, opts = {}) {
  try {
    if (source === 'file' && !opts.file) { $('file').click(); return false; }
    await ear.wake();
    if (ear.ctx && brain.sr !== ear.ctx.sampleRate) brain = new Brain(ear.ctx.sampleRate, { sensitivity: show.audio.sensitivity });
    else brain.reset();
    wakeEars(ear.ctx.sampleRate);
    await ear.open(source, { device: show.audio.device, ...opts });
    show = sanitise({ ...show, audio: { ...show.audio, source } }); commit();
    status.devices = await Ear.devices(); pushInfo();
    if (!ear.running) ask('Tap to wake the sound', () => ear.wake());
    return true;
  } catch (e) {
    const text = e instanceof EarError ? e.message : `Sound failed to start (${e.name || 'unknown'}).`;
    if (!(e instanceof EarError)) console.error(e);
    $('start-msg').textContent = text; say(text, 8000); return false;
  }
}
/** Browsers only allow some things after a touch on this very screen. */
function ask(text, fn) { $('b-ask').textContent = text; $('ask').hidden = false; $('b-ask').onclick = () => { $('ask').hidden = true; fn(); }; }

async function begin() {
  if (started) return;
  started = true; document.body.classList.add('live'); startPane.hidden = true;
  if (!document.fullscreenElement && !matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches) document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => {});
  keepAwake(); pushInfo();
}
let wake;
async function keepAwake() { try { wake = await navigator.wakeLock?.request('screen'); } catch { /* battery saver */ } }
document.addEventListener('visibilitychange', () => { if (!document.hidden && started && (!wake || wake.released)) keepAwake(); });

document.querySelectorAll('[data-source]').forEach((b) => b.addEventListener('click', async () => { $('start-msg').textContent = b.dataset.source === 'demo' ? 'Composing the demo track' : ''; if (await listen(b.dataset.source)) begin(); }));
$('file').addEventListener('change', async (e) => { const f = e.target.files[0]; e.target.value = ''; if (f && await listen('file', { file: f })) begin(); });
if (!navigator.mediaDevices?.getDisplayMedia) $('b-tab').hidden = true;

// ---- link ----------------------------------------------------------------------------
let code = null; try { code = localStorage.getItem('umbra.code'); } catch { /* private mode */ }
if (!validCode(code)) { code = newCode(); try { localStorage.setItem('umbra.code', code); } catch { /* private mode */ } }
let link = new StageLink(code);
link.on('message', ({ m, id }) => { try { receive(m, id); } catch (e) { console.error('bad message', e); } });
link.on('remotes', (n) => { $('pair').classList.toggle('paired', n > 0); pushInfo(); });
link.on('online', pairNote);
link.start().then(() => { $('qr').innerHTML = qrSvg(link.url()); pairNote(); });
function pairNote(on) {
  $('pair-note').textContent = link.reachable() ? (link.info ? 'Both devices need the same Wi-Fi.' : on === false ? 'No internet, so phones cannot connect yet.' : '') : 'Start the local server, or host the app online, to use a phone.';
}

let saveTimer;
function commit() { clearTimeout(saveTimer); saveTimer = setTimeout(() => save(show), 400); link.send({ t: 'state', show }); }
function pushInfo() {
  link.send({ t: 'info', started, sound: status.sound, kind: status.kind, devices: status.devices, url: link.url(), gpu: engine?.gpu.name || '', out: [canvas.width, canvas.height], remotes: link.remotes, canTab: !!navigator.mediaDevices?.getDisplayMedia, code });
}

const ROOM_KEYS = ['surfaces', 'routing', 'output'];
function receive(m, id) {
  if (!m || typeof m !== 'object') return;
  if (m.t === 'hello') { link.send({ t: 'state', show }, id); pushInfo(); watching.set(id, performance.now()); return; }
  if (m.t === 'ping') { watching.set(id, performance.now()); return; }
  if (m.t === 'set') {
    const root = String(Array.isArray(m.path) ? m.path[0] : m.path).split('.')[0];
    show = patch(show, m.path, m.value); if (root === 'audio') brain.opts.sensitivity = show.audio.sensitivity;
    if (ROOM_KEYS.includes(root)) fit();
    if (m.path === 'scheme') director.command('palette');
    commit(); return;
  }
  if (m.t === 'load') { show = sanitise(m.show); fit(); commit(); return; }
  if (m.t === 'source') {
    const need = m.v === 'tab' || m.v === 'file' || !started;
    const go = async () => { if (await listen(m.v)) begin(); };
    if (m.device !== undefined) show = patch(show, 'audio.device', m.device);
    if (need && !navigator.userActivation?.isActive) { ask(m.v === 'tab' ? 'Choose the tab with your music' : m.v === 'file' ? 'Choose an audio file' : 'Start the show', go); link.send({ t: 'toast', text: 'Now tap the button on the projector screen.' }, id); } else go();
    return;
  }
  if (m.t === 'cmd') {
    if (m.name === 'tap') { const n = brain.tap(ear.now()); link.send({ t: 'taps', n }, id); } else if (m.name === 'one') brain.setOne();
    else if (m.name === 'release') brain.releaseManual();
    else director.command(m.name, m.v);
    return;
  }
  if (m.t === 'edit') { editing = m.on ? { at: performance.now(), grid: !!m.grid, sel: m.sel || null } : null; return; }
  if (m.t === 'scan') {
    if (m.step < 0) { scan = null; return; }
    const plan = scanPlan(canvas.width, canvas.height, Math.max(8, Math.round(canvas.width / 160)));
    if (m.step >= plan.steps.length) { scan = null; return; }
    scan = { plan, step: plan.steps[m.step], i: m.step, id, at: performance.now(), frames: 0 };
  }
}

// ---- the loop ---------------------------------------------------------------------------
let lastFrame = performance.now(), lastTick = 0, lastShot = 0;
const thumb = document.createElement('canvas'), tctx = thumb.getContext('2d', { alpha: false });
function loop(now) {
  requestAnimationFrame(loop);
  const ms = now - lastFrame; lastFrame = now;
  if (!engine || ms <= 0) return;
  const dt = clamp(ms / 1000, 1 / 240, 0.1);
  stats.fps += (1000 / ms - stats.fps) * 0.04;
  try {
    const ev = events; events = [];
    const lag = show.audio.latency / 1000 + 0.008;
    sig.update(brain, ear.now(), dt, { latency: lag, speed: show.speed * (0.7 + 0.6 * show.intensity), events: ev });
    const look = director.update(sig, ev, show, dt, { key: brain.key, major: brain.major, style: brain.style, feel: brain.palate.feel, sure: brain.palate.sure, vigour: brain.palate.vigour }, lag);
    look.gamma = show.output.gamma; look.crowd = crowd;
    if (scan) {
      if (now - scan.at > 6000) scan = null; else { look.scan = scan; if (++scan.frames === 3) link.send({ t: 'scanned', i: scan.i }, scan.id); }
    }
    if (editing) {
      if (now - editing.at > 20000) editing = null; else {
        if (editing.grid) look.test = 'grid'; else look.edit = 0.45;
        look.master = Math.max(look.master, 0.6); look.strobe = 1;
        const s = editing.sel && show.surfaces.find((q) => q.id === editing.sel.id); if (s && s.corners[editing.sel.corner]) look.mark = s.corners[editing.sel.corner];
      }
    }
    engine.render(sig, look);
    engine.prime(director.request?.layer || director.next?.layer);
    engine.govern(ms, 1000 / 60);
    if (engine.frame % 40 === 0) engine.warm([director.next?.layer.scene].filter(Boolean));
    errors = 0;
    if (link.remotes) {
      if (now - lastTick > 66) { lastTick = now; tick(look); }
      if (now - lastShot > (editing ? 160 : 260) && [...watching.values()].some((t) => now - t < 6000)) { lastShot = now; preview(); }
    }
  } catch (e) {
    // One bad frame must never end the night.
    if (errors++ < 3) console.error(e);
    if (errors === 20) { engine.condemn(director.layer.scene); director.command('scene', { id: 'ridges', now: true }); }
  }
}
requestAnimationFrame(loop);

function tick(look) {
  const r = director.report();
  link.send({
    t: 'tick', bpm: +(sig.bpm || 0).toFixed(1), beat: +sig.beat.toFixed(3), phrase: +sig.phraseBeat.toFixed(2), state: sig.state, conf: +brain.conf.toFixed(2), kick: +sig.kick.toFixed(2),
    bands: [...sig.bands, sig.air].map((v) => +v.toFixed(2)), level: +sig.level.toFixed(2), quiet: brain.quiet > 1.5, energy: +sig.energy.toFixed(2), tension: +sig.tension.toFixed(2),
    key: brain.keyConf > 0.15 ? `${NOTES[brain.key]} ${brain.major ? 'major' : 'minor'}` : '', style: brain.style || '', metre: brain.barLen, pal: look.palette.map(toCss), fps: Math.round(stats.fps), q: +engine.q.toFixed(2), scanning: !!scan, ...r,
  });
}
function preview() {
  const w = editing ? 480 : 360, h = Math.round((w * canvas.height) / canvas.width);
  if (thumb.width !== w || thumb.height !== h) { thumb.width = w; thumb.height = h; }
  tctx.drawImage(canvas, 0, 0, w, h);
  thumb.toBlob((b) => { if (!b) return; const r = new FileReader(); r.onload = () => link.send({ t: 'frame', src: r.result }); r.readAsDataURL(b); }, 'image/jpeg', 0.6);
}

// ---- this screen's own controls -------------------------------------------------------------
const drawer = $('drawer');
function toggleDrawer(open = drawer.hidden) { if (open && !drawer.src) drawer.src = `remote.html#r=${code}&via=local`; drawer.hidden = !open; document.body.classList.toggle('with-drawer', open); }
function toggleFull() { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => {}); }
$('b-ctl').onclick = () => toggleDrawer(); $('b-full').onclick = toggleFull;
$('b-qr').onclick = () => { startPane.hidden = !startPane.hidden; };
let hideBar;
function wakeBar() { document.body.classList.remove('idle'); $('bar').hidden = !started; clearTimeout(hideBar); hideBar = setTimeout(() => { $('bar').hidden = true; document.body.classList.add('idle'); }, 2600); }
addEventListener('pointermove', wakeBar); addEventListener('pointerdown', wakeBar);
canvas.addEventListener('click', () => { if (!drawer.hidden) toggleDrawer(false); else if (started) startPane.hidden = true; });
addEventListener('keydown', (e) => {
  if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || !started) return;
  const k = e.key.toLowerCase();
  if (k === 'c') toggleDrawer(); else if (k === 'f') toggleFull(); else if (k === 'b') director.command('blackout', !director.hold.blackout);
  else if (k === ' ' && !(e.target instanceof HTMLButtonElement)) { e.preventDefault(); director.command('next'); } else if (k === 'd') director.command('drop'); else if (k === 'm') director.command('mutate'); else if (k === '1') brain.setOne(); else if (k === 'v') { crowd = !crowd; say(crowd ? 'Showing what the crowd sees. Press V again for the projector picture.' : 'Projector picture', 3500); }
});

// ---- second screen ------------------------------------------------------------------------------
if (window.getScreenDetails && screen.isExtended) {
  $('b-screen').hidden = false;
  $('b-screen').onclick = async () => {
    try {
      const d = await window.getScreenDetails(), other = d.screens.find((s) => s !== d.currentScreen) || d.currentScreen;
      window.open(location.href, 'umbra-stage', `popup,left=${other.availLeft},top=${other.availTop},width=${other.availWidth},height=${other.availHeight},fullscreen`);
    } catch { say('Allow window placement to use the other screen, or drag this window there.'); }
  };
}

if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
addEventListener('pagehide', () => save(show));
globalThis.umbra = { get show() { return show; }, director, sig, ear, get brain() { return brain; }, get engine() { return engine; }, link, get scanning() { return scan && { step: scan.step, plan: scan.plan }; } };
