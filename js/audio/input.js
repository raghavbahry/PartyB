// The ear. One interface for every way music can arrive. Opens cleanly, notices
// when a mic is unplugged or a call interrupts, and gets itself going again.

export class EarError extends Error { constructor(code, message) { super(message); this.code = code; } }

const EXPLAIN = {
  NotAllowedError: ['blocked', 'Microphone access is blocked. Allow it for this page, then try again.'],
  NotFoundError: ['nomic', 'No microphone found. Plug one in or pick another source.'],
  NotReadableError: ['busy', 'Another app is holding the microphone. Close it, then try again.'],
};

export class Ear {
  constructor({ onblock, onstatus } = {}) {
    this.onblock = onblock || (() => {}); this.onstatus = onstatus || (() => {});
    this.ctx = null; this.source = 'none'; this.nodes = []; this.stream = null; this.inputLag = 0; this.volume = 1;
  }

  get running() { return this.ctx?.state === 'running'; }
  /** "Now" on the same clock the blocks are stamped with, as heard in the room. */
  now() {
    if (!this.ctx) return performance.now() / 1000;
    return this.ctx.currentTime - (this.playing ? this.ctx.outputLatency || this.ctx.baseLatency || 0 : -this.inputLag);
  }

  async wake() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) throw new EarError('noaudio', 'This browser cannot process sound.');
      this.ctx = new AC({ latencyHint: 'interactive' });
      if (!this.ctx.audioWorklet) throw new EarError('insecure', 'Sound needs a secure page: use https, or localhost on this computer.');
      await this.ctx.audioWorklet.addModule(new URL('./worklet.js', import.meta.url));
      this.tap = new AudioWorkletNode(this.ctx, 'umbra-tap', { numberOfInputs: 1, numberOfOutputs: 1, channelCountMode: 'max' });
      this.tap.port.onmessage = (e) => this.onblock(e.data.b, e.data.t);
      const mute = this.ctx.createGain(); mute.gain.value = 0; // keeps the graph pulled without making sound
      this.tap.connect(mute).connect(this.ctx.destination);
      this.ctx.onstatechange = () => this.onstatus({ kind: this.running ? 'running' : 'paused', source: this.source });
      const kick = () => { if (this.ctx.state !== 'running' && this.source !== 'none') this.ctx.resume().catch(() => {}); };
      document.addEventListener('visibilitychange', kick); addEventListener('pointerdown', kick); addEventListener('keydown', kick);
    }
    if (this.ctx.state !== 'running') await Promise.race([this.ctx.resume(), new Promise((r) => setTimeout(r, 1200))]);
  }

  close() {
    clearTimeout(this.retry);
    for (const n of this.nodes) { try { n.stop?.(); } catch { /* never started */ } n.disconnect(); }
    this.stream?.getTracks().forEach((t) => { t.onended = null; t.stop(); });
    this.nodes = []; this.stream = null; this.playing = false; this.element?.pause(); this.element = null; this.source = 'none'; this.inputLag = 0;
  }

  async open(source, { device = '', file = null } = {}) {
    try { if (navigator.audioSession) navigator.audioSession.type = source === 'mic' ? 'play-and-record' : source === 'none' ? 'auto' : 'playback'; } catch { /* only Apple has this, and only lately */ }
    await this.wake();
    if (source === 'none') { this.close(); this.onstatus({ kind: 'idle', source }); return; }
    if (source === 'mic') return this.#mic(device);
    if (source === 'tab') return this.#tab();
    if (source === 'file') return this.#file(file);
    if (source === 'demo') return this.#demo();
    throw new EarError('unknown', 'Unknown sound source.');
  }

  #attach(stream, source) {
    this.close(); this.stream = stream; this.source = source;
    const node = this.ctx.createMediaStreamSource(stream); node.connect(this.tap); this.nodes = [node];
    const track = stream.getAudioTracks()[0], set = track.getSettings?.() || {};
    this.inputLag = Math.min(0.12, (set.latency || 0.012) + (this.ctx.baseLatency || 0.005));
    this.label = track.label; this.onstatus({ kind: 'running', source, label: track.label });
    return track;
  }

  async #mic(device) {
    if (!navigator.mediaDevices?.getUserMedia) throw new EarError('insecure', 'The microphone needs a secure page: use https, or localhost on this computer.');
    // Voice processing would gate the kick and smear the hats, so all of it goes off.
    const audio = { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: { ideal: 2 }, ...(device ? { deviceId: { exact: device } } : {}) };
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio }); } catch (e) {
      if (e.name === 'OverconstrainedError' && device) return this.#mic('');
      const [code, text] = EXPLAIN[e.name] || ['mic', `The microphone would not open (${e.name}).`];
      throw new EarError(code, text);
    }
    const track = this.#attach(stream, 'mic');
    track.onended = () => { this.onstatus({ kind: 'lost', source: 'mic' }); this.#comeBack(device); };
  }
  #comeBack(device, wait = 800) {
    this.retry = setTimeout(async () => { try { await this.#mic(device); } catch { this.#comeBack('', Math.min(8000, wait * 1.6)); } }, wait);
  }

  async #tab() {
    if (!navigator.mediaDevices?.getDisplayMedia) throw new EarError('notab', 'This device cannot capture sound from another tab. Use the microphone.');
    let stream;
    try { stream = await navigator.mediaDevices.getDisplayMedia({ video: { width: 16, height: 16, frameRate: 1 }, audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, suppressLocalAudioPlayback: false }, systemAudio: 'include', selfBrowserSurface: 'exclude' }); } catch { throw new EarError('declined', 'Nothing was shared. Choose the tab with your music and tick "Also share tab audio".'); }
    if (!stream.getAudioTracks().length) { stream.getTracks().forEach((t) => t.stop()); throw new EarError('silenttab', 'That share has no sound. Pick the music tab again and tick "Also share tab audio".'); }
    const track = this.#attach(stream, 'tab');
    track.onended = () => { this.close(); this.onstatus({ kind: 'lost', source: 'tab' }); };
  }

  async #file(file) {
    if (!file) throw new EarError('nofile', 'Choose an audio file first.');
    this.close(); this.source = 'file'; this.playing = true;
    const el = this.element = new Audio(URL.createObjectURL(file)); el.loop = true;
    const node = this.ctx.createMediaElementSource(el), out = this.ctx.createGain(); out.gain.value = this.volume;
    node.connect(this.tap); node.connect(out).connect(this.ctx.destination); this.nodes = [node, out]; this.label = file.name;
    try { await el.play(); } catch { this.close(); throw new EarError('format', 'This browser cannot play that file. Try an MP3, M4A or WAV.'); }
    this.onstatus({ kind: 'running', source: 'file', label: file.name });
  }

  async #demo() {
    this.close(); this.source = 'demo'; this.playing = true;
    this.onstatus({ kind: 'loading', source: 'demo' });
    this.demoBuffer ||= await new Promise((ok, no) => {
      const w = new Worker(new URL('./demo-worker.js', import.meta.url), { type: 'module' });
      w.onmessage = (e) => { if (!e.data.samples) return; const b = this.ctx.createBuffer(1, e.data.samples.length, e.data.sampleRate); b.copyToChannel(e.data.samples, 0); w.terminate(); ok(b); };
      w.onerror = () => no(new EarError('demo', 'The demo track could not be made.'));
      w.postMessage({ sampleRate: 44100, bpm: 130, seed: 4 });
    });
    if (this.source !== 'demo') return; // changed their mind while it rendered
    const src = this.ctx.createBufferSource(); src.buffer = this.demoBuffer; src.loop = true;
    const out = this.ctx.createGain(); out.gain.value = this.volume;
    src.connect(this.tap); src.connect(out).connect(this.ctx.destination); src.start(); this.nodes = [src, out]; this.label = 'Demo track';
    this.onstatus({ kind: 'running', source: 'demo', label: 'Demo track' });
  }

  static async devices() {
    try { return (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput' && d.deviceId).map((d) => ({ id: d.deviceId, label: d.label || 'Microphone' })); } catch { return []; }
  }
}
