import qrcode from '../vendor/qrcode.mjs';

/** Black on white with a quiet zone: anything prettier scans worse in a dark room. */
export function qrSvg(text) {
  const q = qrcode(0, 'M'); q.addData(text); q.make();
  const n = q.getModuleCount(), m = 3; let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x + m} ${y + m}h1v1h-1z`;
  return `<svg viewBox="0 0 ${n + 2 * m} ${n + 2 * m}" role="img" aria-label="Pairing code" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h${n + 2 * m}v${n + 2 * m}H0z"/><path d="${d}"/></svg>`;
}
