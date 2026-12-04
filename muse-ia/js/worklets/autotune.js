// Muse IA — Autotune en tiempo real (AudioWorklet).
// Detecta el tono (YIN simplificado sobre señal diezmada) y corrige hacia la nota
// más cercana de la escala con un pitch-shifter de dos lecturas cruzadas.
// mode "detect": solo afinador (no modifica el audio).

const SCALES = {
  cromatica: [0,1,2,3,4,5,6,7,8,9,10,11],
  mayor: [0,2,4,5,7,9,11],
  menor: [0,2,3,5,7,8,10],
  pentatonica: [0,2,4,7,9],
  pentaMenor: [0,3,5,7,10],
  blues: [0,3,5,6,7,10],
  dorica: [0,2,3,5,7,9,10],
  frigia: [0,1,3,5,7,8,10],
  armonica: [0,2,3,5,7,8,11],
};

class MuseAutotune extends AudioWorkletProcessor {
  constructor(opts) {
    super();
    const o = (opts && opts.processorOptions) || {};
    this.mode = o.mode || "tune";
    this.key = 0; this.scale = SCALES.cromatica;
    this.speed = 0.1; this.mix = 1; this.shift = 0; this.humanize = 0;
    // detección
    this.dec = 4; this.dsr = sampleRate / this.dec;
    this.win = 512; this.maxTau = Math.min(400, Math.floor(this.dsr / 55)); this.minTau = Math.max(2, Math.floor(this.dsr / 1100));
    this.dbuf = new Float32Array(this.win + this.maxTau); this.dpos = 0; this.acc = 0; this.accN = 0; this.hop = 0;
    this.diff = new Float32Array(this.maxTau + 1);
    this.freq = 0; this.conf = 0; this.ratio = 1; this.target = 1; this.reportT = 0;
    // pitch shift
    this.B = 16384; this.buf = new Float32Array(this.B); this.w = 0;
    this.W = Math.floor(sampleRate * 0.03); this.ph = 0;
    this.port.onmessage = (e) => {
      const d = e.data || {};
      if (d.key != null) this.key = ((d.key | 0) % 12 + 12) % 12;
      if (d.scale && SCALES[d.scale]) this.scale = SCALES[d.scale];
      if (d.speed != null) this.speed = Math.max(0, Math.min(1, +d.speed));
      if (d.mix != null) this.mix = Math.max(0, Math.min(1, +d.mix));
      if (d.shift != null) this.shift = +d.shift || 0;
    };
  }
  detect() {
    // YIN sobre la ventana diezmada (dbuf es circular; la copiamos lineal)
    const N = this.win, T = this.maxTau, L = N + T, x = this._lin || (this._lin = new Float32Array(L));
    for (let i = 0; i < L; i++) x[i] = this.dbuf[(this.dpos + i) % L];
    let energy = 0; for (let i = 0; i < N; i++) energy += x[i] * x[i];
    if (energy / N < 1e-5) { this.freq = 0; this.conf = 0; return; }
    const d = this.diff; d[0] = 1; let run = 0;
    for (let tau = 1; tau <= T; tau++) {
      let s = 0; for (let i = 0; i < N; i++) { const v = x[i] - x[i + tau]; s += v * v; }
      run += s; d[tau] = run > 0 ? s * tau / run : 1;
    }
    let best = -1;
    for (let tau = this.minTau; tau < T; tau++) {
      if (d[tau] < 0.15) { while (tau + 1 < T && d[tau + 1] < d[tau]) tau++; best = tau; break; }
    }
    if (best < 0) { this.conf = 0; return; }
    const a = d[best - 1], b = d[best], c = d[best + 1] ?? b, den = a - 2 * b + c;
    const t = den ? best + 0.5 * (a - c) / den : best;
    this.freq = this.dsr / t; this.conf = 1 - b;
  }
  targetRatio() {
    if (!this.freq) return 1;
    const m = 69 + 12 * Math.log2(this.freq / 440);
    let bestM = Math.round(m), bestD = 99;
    for (let o = Math.floor(m) - 2; o <= Math.floor(m) + 2; o++) {
      const pc = ((o - this.key) % 12 + 12) % 12;
      if (this.scale.indexOf(pc) >= 0) { const dd = Math.abs(o - m); if (dd < bestD) { bestD = dd; bestM = o; } }
    }
    this.note = bestM; this.midi = m;
    return Math.pow(2, (bestM - m + this.shift) / 12);
  }
  read(delay) {
    const p = this.w - delay, i = Math.floor(p), f = p - i, B = this.B;
    const a = this.buf[(i % B + B) % B], b = this.buf[((i + 1) % B + B) % B];
    return a + (b - a) * f;
  }
  process(inputs, outputs) {
    const inp = inputs[0], out = outputs[0];
    const ch = inp && inp[0];
    const n = out[0] ? out[0].length : 128;
    if (!ch) { for (const o of out) o.fill(0); return true; }
    const L = this.win + this.maxTau;
    for (let i = 0; i < n; i++) {
      // diezmado para detección
      this.acc += ch[i]; this.accN++;
      if (this.accN === this.dec) { this.dbuf[this.dpos] = this.acc / this.dec; this.dpos = (this.dpos + 1) % L; this.acc = 0; this.accN = 0; this.hop++; }
    }
    if (this.hop >= 128) { this.hop = 0; this.detect(); this.target = this.conf > 0.5 ? this.targetRatio() : Math.pow(2, this.shift / 12); }
    if (this.mode === "detect") {
      for (const o of out) o.set(ch);
    } else {
      // velocidad de corrección: 0 = robot instantáneo, 1 = muy suave
      const tau = this.speed * 0.25, k = tau <= 0.001 ? 1 : 1 - Math.exp(-1 / (tau * sampleRate));
      const o0 = out[0], W = this.W;
      for (let i = 0; i < n; i++) {
        this.buf[this.w % this.B] = ch[i];
        this.ratio += (this.target - this.ratio) * k;
        this.ph += (1 - this.ratio) / W; this.ph -= Math.floor(this.ph);
        const p1 = this.ph, p2 = (this.ph + 0.5) % 1;
        const g1 = 0.5 - 0.5 * Math.cos(2 * Math.PI * p1), g2 = 0.5 - 0.5 * Math.cos(2 * Math.PI * p2);
        const wet = g1 * this.read(p1 * W + 2) + g2 * this.read(p2 * W + 2);
        o0[i] = wet * this.mix + ch[i] * (1 - this.mix);
        this.w++;
      }
      if (this.w > 1e9) this.w -= Math.floor(this.w / this.B) * this.B;
      for (let c = 1; c < out.length; c++) out[c].set(o0);
    }
    this.reportT += n;
    if (this.reportT > sampleRate / 20) { this.reportT = 0; this.port.postMessage({ f: this.conf > 0.5 ? this.freq : 0, midi: this.midi, note: this.note }); }
    return true;
  }
}
registerProcessor("muse-autotune", MuseAutotune);
