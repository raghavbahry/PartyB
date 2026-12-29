import { renderDemo } from './demo.js';
self.onmessage = (e) => {
  const r = renderDemo({ ...e.data, onProgress: (p) => self.postMessage({ p }) });
  self.postMessage({ samples: r.samples, sampleRate: r.sampleRate }, [r.samples.buffer]);
};
