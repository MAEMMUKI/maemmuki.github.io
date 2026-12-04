// Muse IA — Tarareo a notas: detecta notas (YIN) y BPM en un audio, y lo convierte en notas del piano roll.

const tick = () => new Promise((r) => setTimeout(r));

export async function analyzeAudio(buf, prog) {
  const sr = buf.sampleRate, chs = [...Array(buf.numberOfChannels)].map((_, i) => buf.getChannelData(i));
  const len = Math.min(buf.length, Math.floor(sr * 120)), k = Math.max(1, Math.floor(sr / 11025)), sr2 = sr / k, n = Math.floor(len / k), x = new Float32Array(n);
  for (let i = 0; i < n; i++) { let s = 0; for (let j = 0; j < k; j++) for (const c of chs) s += c[i * k + j]; x[i] = s / (k * chs.length); }
  const W = 512, H = 128, minL = Math.floor(sr2 / 1000), maxL = Math.ceil(sr2 / 55), N = W - maxL, F = Math.max(0, Math.floor((n - W) / H));
  const rms = new Float32Array(F), mid = new Float32Array(F).fill(-1), dd = new Float32Array(maxL + 1);
  for (let f = 0; f < F; f++) {
    const o = f * H; let e = 0; for (let j = 0; j < W; j++) e += x[o + j] * x[o + j]; rms[f] = Math.sqrt(e / W);
    let run = 0, best = -1; dd[0] = 1;
    for (let t = 1; t <= maxL; t++) { let s = 0; for (let j = 0; j < N; j++) { const d = x[o + j] - x[o + j + t]; s += d * d; } run += s; dd[t] = run ? (s * t) / run : 1; }
    for (let t = minL; t < maxL; t++) if (dd[t] < 0.15) { while (t + 1 < maxL && dd[t + 1] < dd[t]) t++; best = t; break; }
    if (best < 0) { let m = 1; for (let t = minL; t < maxL; t++) if (dd[t] < m) { m = dd[t]; best = t; } if (m > 0.3) best = -1; }
    if (best > 0) { const a = dd[best - 1], b = dd[best], c = dd[best + 1] || b, den = a - 2 * b + c, sh = den ? (0.5 * (a - c)) / den : 0; mid[f] = 69 + 12 * Math.log2(sr2 / (best + sh) / 440); }
    if (f % 200 === 0) { prog && prog(f / F); await tick(); }
  }
  let mx = 0; for (const r of rms) mx = Math.max(mx, r);
  for (let f = 0; f < F; f++) if (rms[f] < mx * 0.08) mid[f] = -1;
  const sm = new Float32Array(F).fill(-1);
  for (let f = 0; f < F; f++) { if (mid[f] < 0) continue; const w = []; for (let j = f - 2; j <= f + 2; j++) if (j >= 0 && j < F && mid[j] >= 0) w.push(mid[j]); w.sort((a, b) => a - b); sm[f] = w[w.length >> 1]; }
  const notes = []; let cu = null;
  const close = () => { if (cu && cu.e - cu.s >= 4) { const v = cu.v.sort((a, b) => a - b); cu.p = Math.round(v[v.length >> 1]); cu.vel = Math.min(1, 0.4 + cu.amp / cu.v.length / (mx || 1)); notes.push(cu); } cu = null; };
  for (let f = 0; f < F; f++) { const m = sm[f]; if (m < 0) { close(); continue; } const r = Math.round(m); if (cu && Math.abs(m - cu.ref) < 0.7) { cu.e = f; cu.v.push(m); cu.amp += rms[f]; } else { close(); cu = { s: f, e: f, ref: r, v: [m], amp: rms[f] }; } }
  close();
  const mg = []; for (const nt of notes) { const pv = mg[mg.length - 1]; if (pv && pv.p === nt.p && nt.s - pv.e <= 3) pv.e = nt.e; else mg.push(nt); }
  const hs = H / sr2, out = mg.map((nt) => ({ p: nt.p, t0: nt.s * hs, t1: (nt.e + 1) * hs, v: nt.vel }));
  let bpm = null;
  if (out.length >= 3) {
    const on = new Float32Array(F); for (let f = 1; f < F; f++) on[f] = Math.max(0, rms[f] - rms[f - 1]) / (mx || 1); for (const nt of mg) on[nt.s] += 1;
    let bs = -1;
    for (let b = 60; b <= 180; b++) { const L = 60 / b / hs; let s = 0; for (let f = 0; f + L < F; f++) { const i = Math.floor(f + L), fr = f + L - i; s += on[f] * (on[i] * (1 - fr) + (on[i + 1] || 0) * fr); } s *= Math.exp(-0.5 * (Math.log2(b / 105) / 0.7) ** 2); if (s > bs) { bs = s; bpm = b; } }
  }
  prog && prog(1);
  return { notes: out, bpm, dur: len / sr };
}

// Rangos cómodos por tipo de instrumento (para mover el tarareo a la octava que le queda)
const RANGE = { bass: [33, 52], low: [40, 60], mid: [52, 76], high: [60, 86] };
export function rangeFor(instId) {
  if (/bass|808|acid|reese|wobble|contrabass|tuba|bassoon/.test(instId)) return RANGE.bass;
  if (/cello|trombone|french-horn/.test(instId)) return RANGE.low;
  if (/violin|flute|xylophone|toy|bells|kalimba|chip/.test(instId)) return RANGE.high;
  return RANGE.mid;
}

// Notas detectadas -> notas del piano roll (pasos de 1/16). quant = pasos por celda (1 = 1/16, 2 = 1/8)
export function toSteps(res, { bpm, quant = 1, instId = "piano", keepOctave = false } = {}) {
  if (!res.notes.length) return [];
  const sps = 60 / bpm / 4, base = res.notes[0].t0;
  const q = (v) => Math.round(v / quant) * quant;
  let ns = res.notes.map((n) => ({ p: n.p, s: Math.max(0, q((n.t0 - base) / sps)), l: Math.max(quant, q((n.t1 - n.t0) / sps)), v: Math.round((n.v || 0.8) * 100) / 100 }));
  const o = [];
  for (const n of ns) { const pv = o[o.length - 1]; if (pv && pv.s === n.s) continue; if (pv && pv.s + pv.l > n.s) pv.l = Math.max(quant, n.s - pv.s); o.push(n); }
  if (!keepOctave) {
    const md = [...o].sort((a, b) => a.p - b.p)[o.length >> 1].p, [lo, hi] = rangeFor(instId), c = (lo + hi) / 2;
    let sh = 0; while (md + sh < c - 6) sh += 12; while (md + sh > c + 6) sh -= 12;
    o.forEach((n) => (n.p += sh));
  }
  return o;
}
