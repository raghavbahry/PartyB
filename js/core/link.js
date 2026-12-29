// How a phone finds the stage. Three roads, tried without asking:
//   same browser   BroadcastChannel, instant
//   same Wi-Fi     WebSocket through server.mjs, no internet needed
//   anywhere       WebRTC, for when the app is hosted online. A public broker
//                  introduces the two devices, then they talk directly.

const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
export function newCode(n = 10) {
  const b = crypto.getRandomValues(new Uint8Array(n));
  return Array.from(b, (x) => ALPHABET[x % ALPHABET.length]).join('');
}
export const validCode = (c) => /^[a-z2-9]{8,24}$/.test(c || '');

const peerOptions = () => globalThis.UMBRA_PEER || { debug: 0 };
let peerScript;
function loadPeer() {
  peerScript ||= new Promise((ok, no) => {
    const s = document.createElement('script');
    s.src = new URL('../vendor/peerjs.min.js', import.meta.url).href; s.onload = () => ok(globalThis.Peer); s.onerror = no;
    document.head.append(s);
  });
  return peerScript;
}

export async function serverInfo() {
  if (!/^https?:$/.test(location.protocol)) return null;
  try {
    const r = await fetch(new URL('/api/info', location.href), { cache: 'no-store', signal: AbortSignal.timeout(2500) });
    if (!r.ok || !(r.headers.get('content-type') || '').includes('json')) return null;
    const j = await r.json(); return j.umbra ? j : null;
  } catch { return null; }
}

class Base extends EventTarget {
  emit(type, detail) { this.dispatchEvent(new CustomEvent(type, { detail })); }
  on(type, fn) { this.addEventListener(type, (e) => fn(e.detail)); return this; }
}

export class StageLink extends Base {
  constructor(code) { super(); this.code = code; this.ports = new Map(); this.closed = false; }
  get remotes() { return this.ports.size; }

  async start() {
    this.bc = new BroadcastChannel(`umbra-${this.code}`);
    this.bc.onmessage = (e) => { const m = e.data; if (m?.to !== 'stage') return; this.#seen(`bc:${m.from}`, (x) => this.bc.postMessage({ to: m.from, m: x })); this.emit('message', { m: m.m, id: `bc:${m.from}` }); };
    this.bc.postMessage({ to: 'all', m: { t: 'stage-here' } });
    this.info = await serverInfo();
    if (this.info) this.#socket(); else if (location.protocol === 'https:' || globalThis.UMBRA_PEER) this.#rtc();
    this.sweep = setInterval(() => { for (const [id, p] of this.ports) if (performance.now() - p.at > 12000) { this.ports.delete(id); this.emit('remotes', this.remotes); } }, 3000);
    return this;
  }

  /** The address the phone should open. */
  url() {
    const u = new URL('remote.html', location.href.replace(/[?#].*$/, ''));
    if (this.info?.lan?.length && /^(localhost|127\.|\[::1\])/.test(u.hostname)) u.hostname = this.info.lan[0];
    u.hash = `r=${this.code}${this.info ? '&via=lan' : ''}`;
    return u.href;
  }
  /** False when a phone could not possibly reach this address. */
  reachable() { return !!this.info?.lan?.length || (location.protocol === 'https:'); }

  #seen(id, send) { const fresh = !this.ports.has(id); this.ports.set(id, { send, at: performance.now() }); if (fresh) this.emit('remotes', this.remotes); }
  send(m, id) { for (const [k, p] of this.ports) if (!id || k === id) { try { p.send(m); } catch { this.ports.delete(k); } } }

  #socket(wait = 600) {
    if (this.closed) return;
    const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws?room=${this.code}&role=stage`);
    ws.onmessage = (e) => {
      let m; try { m = JSON.parse(e.data); } catch { return; }
      if (!m || typeof m !== 'object') return;
      if (m.t === 'peers') { if (!m.remotes) { this.ports.delete('ws'); this.emit('remotes', this.remotes); } return; }
      this.#seen('ws', (x) => { if (ws.readyState === 1 && ws.bufferedAmount < 400000) ws.send(JSON.stringify(x)); }); this.emit('message', { m, id: 'ws' });
    };
    ws.onclose = () => { this.ports.delete('ws'); this.emit('remotes', this.remotes); setTimeout(() => this.#socket(Math.min(8000, wait * 1.7)), wait); };
    ws.onopen = () => { wait = 600; };
  }

  async #rtc() {
    try {
      const Peer = await loadPeer(); const peer = this.peer = new Peer(`umbra-${this.code}`, peerOptions());
      peer.on('open', () => this.emit('online', true));
      peer.on('connection', (c) => {
        const id = `rtc:${c.connectionId}`;
        c.on('data', (m) => { this.#seen(id, (x) => { if ((c.dataChannel?.bufferedAmount || 0) < 400000) c.send(x); }); this.emit('message', { m, id }); });
        const gone = () => { if (this.ports.delete(id)) this.emit('remotes', this.remotes); }; c.on('close', gone); c.on('error', gone);
      });
      peer.on('disconnected', () => { this.emit('online', false); setTimeout(() => { if (!peer.destroyed) peer.reconnect(); }, 2500); });
      peer.on('error', (e) => { if (['network', 'server-error', 'socket-error', 'socket-closed', 'unavailable-id'].includes(e.type)) { this.emit('online', false); if (peer.destroyed || e.type === 'unavailable-id') { peer.destroy(); setTimeout(() => this.#rtc(), 6000); } } });
    } catch { this.emit('online', false); setTimeout(() => this.#rtc(), 10000); }
  }
}

export class RemoteLink extends Base {
  constructor(code, via) { super(); this.code = code; this.via = via; this.id = newCode(8); this.up = false; this.lastHeard = 0; }
  #set(up) { if (up !== this.up) { this.up = up; this.emit('up', up); } }
  #hear(m) { if (!m || typeof m !== 'object') return; this.lastHeard = performance.now(); this.#set(true); this.emit('message', m); }

  start() {
    this.bc = new BroadcastChannel(`umbra-${this.code}`);
    this.bc.onmessage = (e) => { const d = e.data; if (d.to === this.id) this.#hear(d.m); else if (d.to === 'all') this.hello(); };
    if (this.via === 'lan') this.#socket(); else if (this.via !== 'local') this.#rtc();
    this.hello();
    this.beat = setInterval(() => { if (performance.now() - this.lastHeard > 5000) this.#set(false); if (!this.up) this.hello(); else this.send({ t: 'ping' }); }, 2000);
    return this;
  }
  hello() { this.send({ t: 'hello' }); }
  send(m) {
    if (this.ws?.readyState === 1) return this.ws.send(JSON.stringify(m));
    if (this.conn?.open) return this.conn.send(m);
    this.bc?.postMessage({ to: 'stage', from: this.id, m });
  }
  #socket(wait = 500) {
    const ws = this.ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws?room=${this.code}&role=remote`);
    ws.onopen = () => { wait = 500; this.hello(); };
    ws.onmessage = (e) => { let m; try { m = JSON.parse(e.data); } catch { return; } if (!m || typeof m !== 'object') return; if (m.t === 'peers') { if (!m.stage) this.#set(false); return; } this.#hear(m); };
    ws.onclose = () => { this.#set(false); setTimeout(() => this.#socket(Math.min(5000, wait * 1.6)), wait); };
  }
  async #rtc() {
    let Peer; try { Peer = await loadPeer(); } catch { return; }
    const peer = this.peer = new Peer(peerOptions());
    let dialling = 0;
    const dial = () => {
      if (peer.destroyed || this.conn?.open || performance.now() - dialling < 5000) return; dialling = performance.now();
      const c = peer.connect(`umbra-${this.code}`, { reliable: true, serialization: 'json' });
      c.on('open', () => { this.conn = c; this.hello(); }); c.on('data', (m) => this.#hear(m));
      c.on('close', () => { if (this.conn === c) this.conn = null; this.#set(false); });
    };
    peer.on('open', dial); peer.on('error', () => {}); peer.on('disconnected', () => { if (!peer.destroyed) setTimeout(() => { try { peer.reconnect(); } catch { /* destroyed meanwhile */ } }, 2000); });
    setInterval(dial, 3000); document.addEventListener('visibilitychange', () => { if (!document.hidden) { dialling = 0; dial(); } });
  }
}
