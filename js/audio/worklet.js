// Runs on the audio thread. Folds whatever comes in to mono and ships blocks of
// 512 samples to the brain with their exact time.
class Tap extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Float32Array(512); this.n = 0; }
  process(inputs) {
    const ch = inputs[0], N = 128;
    for (let i = 0; i < N; i++) {
      let v = 0;
      for (let c = 0; c < ch.length; c++) v += ch[c][i];
      this.buf[this.n++] = ch.length ? v / ch.length : 0;
      if (this.n === 512) {
        this.port.postMessage({ b: this.buf, t: currentTime + (i + 1) / sampleRate }, [this.buf.buffer]);
        this.buf = new Float32Array(512); this.n = 0;
      }
    }
    return true;
  }
}
registerProcessor('umbra-tap', Tap);
