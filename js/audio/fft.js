// Fourier transforms: one power-of-two workhorse, plus one for any length.

/** In-place radix-2 FFT with cached twiddles. */
export class FFTPlan {
  constructor(n) {
    this.n = n;
    this.cos = new Float32Array(n / 2);
    this.sin = new Float32Array(n / 2);
    this.win = new Float32Array(n);
    this.rev = new Uint32Array(n);
    this.re = new Float32Array(n);
    this.im = new Float32Array(n);
    const bits = Math.log2(n);
    for (let i = 0; i < n / 2; i++) {
      this.cos[i] = Math.cos((2 * Math.PI * i) / n);
      this.sin[i] = Math.sin((2 * Math.PI * i) / n);
    }
    for (let i = 0; i < n; i++) {
      this.win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n);
      let r = 0;
      for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b);
      this.rev[i] = r;
    }
  }
  /** Reads n samples ending at `end` from a ring buffer, writes magnitudes. */
  mags(ring, end, out) {
    const { n, re, im, rev, win } = this;
    const L = ring.length;
    let p = end - n;
    while (p < 0) p += L;
    for (let i = 0; i < n; i++) {
      re[rev[i]] = ring[(p + i) % L] * win[i];
      im[i] = 0;
    }
    this.#butterflies();
    const s = 4 / n;
    for (let i = 0; i < n / 2; i++) out[i] = Math.sqrt(re[i] * re[i] + im[i] * im[i]) * s;
    return out;
  }
  /** Plain forward transform of a complex signal. The result is in .re and .im. */
  run(xr, xi) {
    const { n, re, im, rev } = this;
    for (let i = 0; i < n; i++) { re[rev[i]] = xr[i]; im[rev[i]] = xi ? xi[i] : 0; }
    this.#butterflies();
  }
  #butterflies() {
    const { n, re, im, cos, sin } = this;
    for (let size = 2; size <= n; size <<= 1) {
      const half = size >> 1, step = n / size;
      for (let i = 0; i < n; i += size) {
        for (let j = 0, k = 0; j < half; j++, k += step) {
          const a = i + j, b = a + half;
          const tr = re[b] * cos[k] + im[b] * sin[k];
          const ti = im[b] * cos[k] - re[b] * sin[k];
          re[b] = re[a] - tr; im[b] = im[a] - ti;
          re[a] += tr; im[a] += ti;
        }
      }
    }
  }
}

/** Magnitudes of a transform of any length n, by Bluestein's chirp trick. */
export class ChirpPlan {
  constructor(n, win) {
    this.n = n; this.win = win;
    let m = 1; while (m < 2 * n) m <<= 1;
    this.m = m; this.p = new FFTPlan(m);
    this.cr = new Float64Array(n); this.ci = new Float64Array(n);
    for (let i = 0; i < n; i++) { const a = (Math.PI * ((i * i) % (2 * n))) / n; this.cr[i] = Math.cos(a); this.ci[i] = -Math.sin(a); }
    const r = new Float32Array(m), q = new Float32Array(m);
    r[0] = 1;
    for (let i = 1; i < n; i++) { r[i] = r[m - i] = this.cr[i]; q[i] = q[m - i] = -this.ci[i]; }
    this.p.run(r, q);
    this.kr = Float32Array.from(this.p.re); this.ki = Float32Array.from(this.p.im);
    this.a = new Float32Array(m); this.b = new Float32Array(m);
  }
  /** x holds n samples; out takes the first out.length magnitudes. */
  mags(x, out) {
    const { n, m, a, b, cr, ci, kr, ki, win, p } = this;
    a.fill(0); b.fill(0);
    for (let i = 0; i < n; i++) { const v = x[i] * win[i]; a[i] = v * cr[i]; b[i] = v * ci[i]; }
    p.run(a, b);
    // Inverse transform by swapping real and imaginary parts.
    for (let i = 0; i < m; i++) { const r = p.re[i] * kr[i] - p.im[i] * ki[i], q = p.re[i] * ki[i] + p.im[i] * kr[i]; a[i] = q; b[i] = r; }
    p.run(a, b);
    for (let i = 0; i < out.length; i++) out[i] = Math.sqrt(p.re[i] * p.re[i] + p.im[i] * p.im[i]) / m;
    return out;
  }
}
