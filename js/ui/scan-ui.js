// Room scan: the phone's camera watches while the projector counts in stripes.

import { scanPlan, solveScan } from '../map/scan.js';

const el = (t, p = {}, ...k) => { const e = Object.assign(document.createElement(t), p); e.append(...k); return e; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export async function openScan({ host, step, stop, use, done, toast, out, room }) {
  let stream, cancelled = false, busy = false;
  const finish = () => { cancelled = true; stop(); stream?.getTracks().forEach((t) => t.stop()); host.hidden = true; host.replaceChildren(); done?.(); };
  const text = el('p', { className: 'lead', textContent: 'Prop the phone where the crowd will stand, so it sees every lit wall. It must not move.' });
  const fine = el('p', { className: 'fine', textContent: 'Dim the room lights first. The scan takes about fifteen seconds.' });
  const bar = el('progress', { max: 1, value: 0, hidden: true });
  const go = el('button', { className: 'btn primary', type: 'button', textContent: 'Waking the camera', disabled: true }), back = el('button', { className: 'btn', type: 'button', textContent: 'Cancel', onclick: finish });
  const view = el('div', { className: 'view' });
  const video = el('video', { playsInline: true, muted: true, autoplay: true });
  view.append(video); host.replaceChildren(view, el('div', { className: 'sheet' }, text, fine, bar, el('div', { className: 'row' }, go, back))); host.hidden = false;

  if (!navigator.mediaDevices?.getUserMedia) {
    text.textContent = 'The camera only works on a secure (https) page.'; fine.textContent = 'Open the remote from the online version of Umbra to scan, or drag the corners by hand. Dragging works everywhere.'; go.hidden = true; back.textContent = 'Close'; return;
  }
  try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } }); if (cancelled) { stream.getTracks().forEach((t) => t.stop()); return; } video.srcObject = stream; await video.play(); } catch { text.textContent = 'The camera is blocked. Allow it in your browser settings, then try again.'; go.hidden = true; return; }

  const c = el('canvas'), g = c.getContext('2d', { willReadFrequently: true });
  const grab = () => {
    const k = 640 / Math.max(video.videoWidth, video.videoHeight), w = Math.round(video.videoWidth * k), h = Math.round(video.videoHeight * k);
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    g.drawImage(video, 0, 0, w, h); const d = g.getImageData(0, 0, w, h).data, o = new Uint8Array(w * h);
    for (let i = 0; i < o.length; i++) o[i] = (d[i * 4] * 77 + d[i * 4 + 1] * 150 + d[i * 4 + 2] * 29) >> 8;
    return o;
  };
  const bright = (f) => { let s = 0; for (let i = 0; i < f.length; i += 5) s += f[i]; return (s / f.length) * 5; };

  go.textContent = 'Start the scan'; go.disabled = false;
  go.onclick = async () => {
    if (busy) return; busy = true; go.disabled = true; bar.hidden = false;
    text.textContent = 'Scanning. Keep still.'; fine.textContent = 'The projector is counting in stripes.';
    const plan = scanPlan(out[0], out[1], Math.max(8, Math.round(out[0] / 160))), frames = [];
    try {
      // Learn how late this projector is, then wait just long enough each time.
      await step(1); await wait(1100); const dark = grab(), b0 = bright(dark);
      const t0 = performance.now(); await step(0); let lag = 900;
      for (;;) { await wait(30); const t = performance.now() - t0; if (bright(grab()) > b0 + 3) { lag = t; break; } if (t > 2500) break; }
      const settle = Math.min(1500, Math.max(160, lag * 1.35 + 90)); await wait(settle);
      frames[0] = grab(); frames[1] = dark;
      for (let i = 2; i < plan.steps.length; i++) { if (cancelled) return; await step(i); await wait(settle); frames[i] = grab(); bar.value = i / plan.steps.length; }
      stop(); text.textContent = 'Working out the room'; await wait(30);
      const r = solveScan(plan, frames, c.width, c.height, { room });
      if (!r.ok) throw Object.assign(new Error(r.reason), { friendly: r.reason === 'dark' ? 'The camera could not see the projection clearly. Dim the lights, or move the phone so the lit walls fill its view.' : 'No flat walls stood out. Move back a little and try again.' });
      const im = g.createImageData(c.width, c.height); frames[0].forEach((v, i) => { im.data.set([v, v, v, 255], i * 4); }); g.putImageData(im, 0, 0);
      const NS = 'http://www.w3.org/2000/svg', s = document.createElementNS(NS, 'svg'); s.setAttribute('viewBox', `0 0 ${c.width} ${c.height}`);
      for (const f of r.surfaces) { const p = document.createElementNS(NS, 'polygon'); p.setAttribute('points', f.cam.map((q) => q.join()).join(' ')); p.setAttribute('fill', 'rgb(255 255 255 / .18)'); p.setAttribute('stroke', '#fff'); p.setAttribute('stroke-width', 3); s.append(p); }
      view.replaceChildren(c, s); bar.hidden = true;
      const nw = r.surfaces.filter((f) => f.kind === 'wall').length, lv = r.surfaces.filter((f) => f.kind !== 'wall').map((f) => `the ${f.kind}`);
      text.textContent = `Found ${nw > 1 ? `${nw} walls` : 'one wall'}${lv.length ? ` and ${lv.join(' and ')}` : ''}`; fine.textContent = 'You can still drag any corner afterwards.';
      go.disabled = false; go.textContent = 'Use this'; go.onclick = () => { use(r.surfaces); finish(); }; back.textContent = 'Discard';
    } catch (e) {
      stop(); if (cancelled) return; bar.hidden = true; bar.value = 0; busy = false; go.disabled = false; go.textContent = 'Try again';
      text.textContent = e.friendly || 'The stage stopped answering.'; fine.textContent = e.friendly ? '' : 'Check the connection and start again.'; if (!e.friendly) toast('Scan interrupted');
    }
  };
}
