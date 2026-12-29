// "This is what I think your room looks like." A small 3D model of the solved room,
// with the real angle at every corner. Drag to turn it.

import { clamp, v3 } from '../core/math.js';
import { solveRoom } from '../map/geometry.js';

const NS = 'http://www.w3.org/2000/svg';
const el = (t, p = {}, text) => { const e = document.createElementNS(NS, t); for (const k in p) e.setAttribute(k, p[k]); if (text) e.textContent = text; return e; };
const words = { wall: 'wall', floor: 'floor', ceiling: 'ceiling' };

export function roomView(host) {
  const W = 480, H = 300, svg = el('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img' }), note = document.createElement('p'); note.className = 'fine';
  let yaw = 0.55, pitch = 0.42, room = null, sel = null, key = '';
  host.append(svg, note);

  function paint() {
    svg.replaceChildren(); if (!room?.frames.length) return;
    const b = room.bounds, c = [0, 1, 2].map((k) => (b.lo[k] + b.hi[k]) / 2), cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    const turn = (p) => { const d = v3.sub(p, c), x = cy * d[0] - sy * d[2], z = sy * d[0] + cy * d[2]; return [x, cp * d[1] - sp * z, sp * d[1] + cp * z]; };
    const all = room.frames.flatMap((f) => f.corners.map(turn)), ext = Math.max(...all.map((p) => Math.max(Math.abs(p[0]) / (W / H), Math.abs(p[1]))), 0.1);
    const S = (H * 0.42) / ext, pers = (p) => { const k = 7 / (7 - p[2]); return [W / 2 + p[0] * S * k * 0.92, H / 2 - p[1] * S * k * 0.92]; };
    const mid = (f) => v3.mad(v3.mad(f.O, f.U, 0.5), f.V, 0.5);
    [...room.frames].sort((a, z) => turn(mid(a))[2] - turn(mid(z))[2]).forEach((f) => {
      svg.append(el('polygon', { points: f.corners.map((p) => pers(turn(p)).map((v) => v.toFixed(1)).join()).join(' '), class: `${f.kind === 'wall' ? '' : 'level'}${f.id === sel ? ' sel' : ''}` }));
      const [x, y] = pers(turn(mid(f))); svg.append(el('text', { x, y }, f.surface.name));
    });
    for (const j of room.joints) { // put each angle where the two surfaces are closest
      const a = room.frames[j.i].corners, z = room.frames[j.j].corners; let best = 9, at = null;
      const pts = (q) => q.flatMap((p, i) => [p, v3.lerp(p, q[(i + 1) % 4], 0.5)]);
      for (const p of pts(a)) for (const q of pts(z)) { const d = v3.len(v3.sub(p, q)); if (d < best - 1e-3) { best = d; at = v3.lerp(p, q, 0.5); } }
      if (!at) continue; const [x, y] = pers(turn(at)); svg.append(el('rect', { x: x - 21, y: y - 11, width: 42, height: 22, rx: 11 }), el('text', { x, y: y + 1, class: 'angle' }, `${Math.round(j.angle)}°`));
    }
  }

  let drag = null;
  svg.addEventListener('pointerdown', (e) => { drag = [e.clientX, e.clientY, yaw, pitch]; svg.setPointerCapture(e.pointerId); });
  svg.addEventListener('pointermove', (e) => { if (!drag) return; yaw = drag[2] + (e.clientX - drag[0]) * 0.008; pitch = clamp(drag[3] + (e.clientY - drag[1]) * 0.006, -0.3, 1.4); paint(); });
  for (const t of ['pointerup', 'pointercancel']) svg.addEventListener(t, () => { drag = null; });

  return {
    get room() { return room; },
    update(surfaces, opts, selected, routing) {
      sel = selected; const k = JSON.stringify([surfaces.map((s) => [s.corners, s.kind, s.on, s.widthCm, s.name]), opts, sel, routing]); if (k === key) return; key = k;
      room = solveRoom(surfaces, opts); paint();
      const f = room.frames, n = f.length, kinds = f.map((x) => words[x.kind]);
      note.textContent = n < 2 ? 'Add another wall or the floor, and the room takes shape here.'
        : routing !== 'world' ? 'Choose "One world" below for things to move through this room.'
          : room.links < n - 1 ? 'Some surfaces are not touching. Drag a corner onto its neighbour until it snaps, and the angle appears.'
            : `This is your room: ${['wall', 'floor', 'ceiling'].map((w) => [kinds.filter((q) => q === w).length, w]).filter((q) => q[0]).map(([c, w]) => `${c} ${w}${c > 1 ? 's' : ''}`).join(', ')}. Drag to look around it.`;
      svg.setAttribute('aria-label', `Room with ${kinds.join(', ')}`);
    },
  };
}
