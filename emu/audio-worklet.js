// AudioWorklet: receives raw TIA samples (31440 Hz) from the main thread and resamples them
// to the device rate with a DC blocker and a gentle low-pass (the TV speaker).
class TIAOutput extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buf = new Float32Array(32768); this.r = 0; this.w = 0; this.n = 0;
    this.step = 31440 / sampleRate; this.frac = 0; this.last = 0;
    this.dcIn = 0; this.dcOut = 0; this.lp = 0; this.gain = 0.6;
    this.port.onmessage = e => {
      const d = e.data;
      if (d.samples) {
        const s = d.samples;
        for (let i = 0; i < s.length; i++) {
          if (this.n >= this.buf.length) break;
          this.buf[this.w] = s[i]; this.w = (this.w + 1) & 32767; this.n++;
        }
        // keep latency bounded (~120 ms)
        const max = 31440 * 0.12;
        while (this.n > max) { this.r = (this.r + 1) & 32767; this.n--; }
      }
      if (d.gain !== undefined) this.gain = d.gain;
      if (d.flush) { this.r = this.w = this.n = 0; }
    };
  }
  process(_, outputs) {
    const out = outputs[0][0];
    for (let i = 0; i < out.length; i++) {
      this.frac += this.step;
      while (this.frac >= 1) {
        this.frac -= 1;
        if (this.n > 0) { this.last = this.buf[this.r]; this.r = (this.r + 1) & 32767; this.n--; }
      }
      const x = this.last;
      // DC blocker
      const y = x - this.dcIn + 0.995 * this.dcOut; this.dcIn = x; this.dcOut = y;
      // one-pole low-pass ~9 kHz
      this.lp += (y - this.lp) * 0.7;
      out[i] = this.lp * this.gain;
    }
    for (let c = 1; c < outputs[0].length; c++) outputs[0][c].set(out);
    return true;
  }
}
registerProcessor('tia-output', TIAOutput);
