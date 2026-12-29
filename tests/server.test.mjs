import test from 'node:test';
import assert from 'node:assert/strict';
import { connect } from 'node:net';
import { lanAddresses, start } from '../server.mjs';

test('serves the app and nothing outside it', async () => {
  const s = await start(0, '127.0.0.1'), base = `http://127.0.0.1:${s.port}`;
  try {
    const home = await fetch(`${base}/`); assert.equal(home.status, 200); assert.match(await home.text(), /Umbra/);
    assert.match((await fetch(`${base}/js/stage.js`)).headers.get('content-type'), /javascript/);
    assert.equal((await (await fetch(`${base}/api/info`)).json()).umbra, true);
    for (const p of ['/nope', '/.git/config', '/%2e%2e/%2e%2e/etc/passwd', '/js/%2e%2e/%2e%2e/%2e%2e/etc/passwd', '/js']) assert.equal((await fetch(base + p)).status, 404, p);
    const raw = await new Promise((ok) => { const c = connect(s.port, '127.0.0.1', () => c.write('GET /../../../../etc/passwd HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n')); let d = ''; c.on('data', (b) => { d += b; }); c.on('close', () => ok(d)); });
    assert.doesNotMatch(raw, /root:/);
  } finally { await s.close(); }
});

const open = (s, room, role) => new Promise((ok, no) => {
  const ws = new WebSocket(`ws://127.0.0.1:${s.port}/ws?room=${room}&role=${role}`), got = [];
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.t !== 'peers') got.push(m); };
  ws.onopen = () => ok({ ws, got }); ws.onerror = no;
});
const settle = () => new Promise((r) => setTimeout(r, 120));

test('relays between stage and remotes in one room only', async () => {
  const s = await start(0, '127.0.0.1');
  try {
    const stage = await open(s, 'roomaaaa', 'stage'), a = await open(s, 'roomaaaa', 'remote'), b = await open(s, 'roomaaaa', 'remote'), other = await open(s, 'roombbbb', 'remote');
    a.ws.send(JSON.stringify({ t: 'hello' })); await settle();
    assert.equal(stage.got.length, 1); assert.equal(b.got.length, 0, 'remotes do not hear each other');
    const big = 'x'.repeat(200000); stage.ws.send(JSON.stringify({ t: 'frame', src: big })); await settle();
    assert.equal(a.got[0].src.length, big.length); assert.equal(b.got.length, 1); assert.equal(other.got.length, 0, 'rooms are separate');
    [stage, a, b, other].forEach((x) => x.ws.close());
  } finally { await s.close(); }
});

test('rejects bad rooms', async () => {
  const s = await start(0, '127.0.0.1');
  try { await assert.rejects(open(s, 'a', 'stage')); await assert.rejects(open(s, encodeURIComponent('../../x'), 'stage')); } finally { await s.close(); }
});
test('LAN addresses are plain IPv4', () => lanAddresses().forEach((a) => assert.match(a, /^\d+\.\d+\.\d+\.\d+$/)));
