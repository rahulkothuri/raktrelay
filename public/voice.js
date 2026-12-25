// Runs on the browser's audio thread: microphone in at 16 kHz, helper's voice out from 24 kHz.
class Mic extends AudioWorkletProcessor {
  constructor() { super(); this.step = sampleRate / 16000; this.at = 0; this.sum = 0; this.n = 0; this.out = new Int16Array(512); this.i = 0; this.peak = 0; }
  process(inputs) {
    const x = inputs[0] && inputs[0][0];
    if (!x) return true;
    for (let k = 0; k < x.length; k++) {
      this.sum += x[k]; this.n++; this.at++;
      if (this.at < this.step) continue;
      this.at -= this.step;
      const v = Math.max(-1, Math.min(1, this.sum / this.n)); this.sum = 0; this.n = 0;
      this.peak = Math.max(this.peak, Math.abs(v)); this.out[this.i++] = v * 32767;
      if (this.i === 512) { const b = this.out.slice().buffer; this.port.postMessage({ pcm: b, peak: this.peak }, [b]); this.i = 0; this.peak = 0; }
    }
    return true;
  }
}
class Speaker extends AudioWorkletProcessor {
  constructor() {
    super(); this.q = []; this.pos = 0; this.step = 24000 / sampleRate; this.last = 0; this.playing = false; this.t = 0; this.peak = 0;
    this.port.onmessage = (e) => { if (e.data === "clear") { this.q = []; this.pos = 0; } else this.q.push(new Int16Array(e.data)); };
  }
  process(_, outputs) {
    const o = outputs[0][0];
    for (let k = 0; k < o.length; k++) {
      while (this.q.length && this.pos >= this.q[0].length) { this.pos -= this.q[0].length; this.q.shift(); }
      const c = this.q[0];
      if (!c) { this.last *= 0.98; o[k] = this.last; continue; }
      const i = Math.floor(this.pos), f = this.pos - i, a = c[i], b = i + 1 < c.length ? c[i + 1] : this.q[1] ? this.q[1][0] : a;
      this.last = o[k] = (a + (b - a) * f) / 32768; this.peak = Math.max(this.peak, Math.abs(this.last)); this.pos += this.step;
    }
    const playing = this.q.length > 0;
    if (playing !== this.playing || (playing && ++this.t % 12 === 0)) { this.port.postMessage({ playing, peak: this.peak }); this.peak = 0; }
    this.playing = playing;
    return true;
  }
}
registerProcessor("mic", Mic); registerProcessor("speaker", Speaker);
