#!/usr/bin/env node
// Local host for Umbra. No dependencies: static files plus a tiny WebSocket relay
// so a phone on the same Wi-Fi can drive the show with no internet at all.
//
//   node server.mjs [port]

import { createHash } from 'node:crypto';
import { createReadStream, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('.', import.meta.url));
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.wav': 'audio/wav',
};

export function lanAddresses() {
  return Object.values(networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => i.address)
    .sort((a, b) => Number(b.startsWith('192.168.')) - Number(a.startsWith('192.168.')));
}

function encode(data, opcode = 1) {
  const n = data.length, head = n < 126 ? Buffer.from([0x80 | opcode, n]) : n < 65536 ? Buffer.from([0x80 | opcode, 126, n >> 8, n & 255]) : (() => { const b = Buffer.alloc(10); b[0] = 0x80 | opcode; b[1] = 127; b.writeBigUInt64BE(BigInt(n), 2); return b; })();
  return Buffer.concat([head, data]);
}

const MAX_MESSAGE = 4 * 1024 * 1024;

export function start(port = 8080, host = '0.0.0.0') {
  const rooms = new Map();
  const server = createServer((req, res) => {
    let path;
    try { path = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400).end(); return; }
    if (path === '/api/info') {
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      res.end(JSON.stringify({ umbra: true, lan: lanAddresses(), port: server.address().port }));
      return;
    }
    if (path.endsWith('/')) path += 'index.html';
    const file = normalize(join(ROOT, path));
    const inside = file.startsWith(ROOT.endsWith(sep) ? ROOT : ROOT + sep) && !path.split('/').some((p) => p.startsWith('.'));
    try {
      if (!inside) throw new Error('outside');
      const st = statSync(file);
      if (!st.isFile()) throw new Error('not a file');
      res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'content-length': st.size, 'cache-control': 'no-cache' });
      if (req.method === 'HEAD') res.end(); else createReadStream(file).pipe(res);
    } catch { res.writeHead(404, { 'content-type': 'text/plain' }).end('Not found'); }
  });

  server.on('upgrade', (req, socket) => {
    const url = new URL(req.url, 'http://x'), key = req.headers['sec-websocket-key'];
    const room = (url.searchParams.get('room') || '').slice(0, 64), role = url.searchParams.get('role') === 'stage' ? 'stage' : 'remote';
    if (url.pathname !== '/ws' || !key || !/^[A-Za-z0-9_-]{4,64}$/.test(room)) { socket.destroy(); return; }
    const accept = createHash('sha1').update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64');
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
    socket.setNoDelay(true);
    const R = rooms.get(room) || new Set(); rooms.set(room, R);
    const me = { socket, role }; R.add(me);
    const tell = (to, buf, op) => { if (to.socket.writable && to.socket.writableLength < 1 << 20) to.socket.write(encode(buf, op)); };
    const announce = () => { const msg = Buffer.from(JSON.stringify({ t: 'peers', stage: [...R].filter((x) => x.role === 'stage').length, remotes: [...R].filter((x) => x.role === 'remote').length })); for (const c of R) tell(c, msg, 1); };
    const close = () => { if (R.delete(me)) { if (R.size) announce(); else rooms.delete(room); } socket.destroy(); };
    let buf = Buffer.alloc(0), parts = [], partOp = 1;
    socket.on('data', (d) => {
      buf = Buffer.concat([buf, d]);
      for (;;) {
        if (buf.length < 2) return;
        const fin = buf[0] & 128, op = buf[0] & 15, masked = buf[1] & 128; let n = buf[1] & 127, p = 2;
        if (n === 126) { if (buf.length < 4) return; n = buf.readUInt16BE(2); p = 4; } else if (n === 127) { if (buf.length < 10) return; n = Number(buf.readBigUInt64BE(2)); p = 10; }
        if (n > MAX_MESSAGE || !masked) return close();
        if (buf.length < p + 4 + n) return;
        const mask = buf.subarray(p, p + 4), body = Buffer.from(buf.subarray(p + 4, p + 4 + n));
        for (let i = 0; i < n; i++) body[i] ^= mask[i & 3];
        buf = buf.subarray(p + 4 + n);
        if (op === 8) return close();
        if (op === 9) { tell(me, body, 10); continue; }
        if (op === 10) continue;
        if (op) partOp = op;
        parts.push(body);
        if (parts.reduce((s, b) => s + b.length, 0) > MAX_MESSAGE) return close();
        if (!fin) continue;
        const msg = Buffer.concat(parts); parts = [];
        for (const c of R) if (c !== me && c.role !== me.role) tell(c, msg, partOp);
      }
    });
    socket.on('close', close); socket.on('error', close);
    announce();
  });

  return new Promise((ok, no) => {
    server.once('error', no);
    server.listen(port, host, () => ok({ server, port: server.address().port, close: () => { for (const R of rooms.values()) for (const c of R) c.socket.destroy(); return new Promise((r) => server.close(r)); } }));
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === normalize(process.argv[1])) {
  const want = Number(process.argv[2] || process.env.PORT || 8080);
  start(want).then(({ port }) => {
    const lan = lanAddresses()[0];
    console.log(`\n  Umbra is running\n\n  This computer   http://localhost:${port}/\n${lan ? `  Phone remote    scan the code on the stage screen (http://${lan}:${port}/)\n` : ''}\n  Open the first address in Chrome, then press Start the show.\n  Ctrl+C stops it.\n`);
  }).catch((e) => { console.error(e.code === 'EADDRINUSE' ? `Port ${want} is busy. Try: node server.mjs ${want + 1}` : e.message); process.exit(1); });
}
