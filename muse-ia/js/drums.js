// Muse IA — Batería sintetizada (Tone) y ritmos por estilo.
/* global Tone */

export const DRUM_ROWS = [
  { k: "kick", n: "Bombo", gm: 36 },
  { k: "snare", n: "Caja", gm: 38 },
  { k: "clap", n: "Palmas", gm: 39 },
  { k: "hat", n: "Hi-hat", gm: 42 },
  { k: "open", n: "Hat abierto", gm: 46 },
  { k: "tom", n: "Tom", gm: 45 },
  { k: "rim", n: "Aro", gm: 37 },
  { k: "shaker", n: "Shaker", gm: 70 },
];

export const KITS = [["808", "808 / trap"], ["acustica", "Acústica"], ["lofi", "Lo-fi suave"], ["electro", "Electrónica / house"]];

// x = fuerte, o = suave, . = nada (16 pasos = 1 compás)
export const STYLES = {
  "Boom bap": { bpm: 90, kit: "acustica", p: { kick: "x.....x...x..o..", snare: "....x.......x...", hat: "x.o.x.o.x.o.x.o.", open: "..............o." } },
  "Trap": { bpm: 140, kit: "808", p: { kick: "x.....x.....x...", snare: "........x.......", hat: "xoxoxoxoxxxoxoxo", open: "......o.........", clap: "........x......." } },
  "Reggaetón / dembow": { bpm: 95, kit: "808", p: { kick: "x...x...x...x...", snare: "...x..x....x..x.", hat: "o.o.o.o.o.o.o.o.", rim: "...x..x....x..x." } },
  "Pop": { bpm: 110, kit: "acustica", p: { kick: "x.......x.x.....", snare: "....x.......x...", hat: "x.o.x.o.x.o.x.o.", clap: "....x.......x..." } },
  "House": { bpm: 124, kit: "electro", p: { kick: "x...x...x...x...", clap: "....x.......x...", hat: "..x...x...x...x.", shaker: "oooooooooooooooo" } },
  "Afrobeats": { bpm: 104, kit: "electro", p: { kick: "x..o..x...x..o..", snare: "....x.......x...", rim: "..x..x....x..x..", shaker: "o.oo.oo.o.oo.oo." } },
  "Rumba / palmas flamencas": { bpm: 100, kit: "acustica", p: { kick: "x.....x.x.......", clap: "x..x..x...x.x...", rim: "..o..o....o..o..", shaker: "o.o.o.o.o.o.o.o." } },
  "Lo-fi": { bpm: 78, kit: "lofi", p: { kick: "x......o..x.....", snare: "....x.......x...", hat: "o.o.o.o.o.o.o.o.", open: "..............o." } },
  "R&B lento": { bpm: 70, kit: "808", p: { kick: "x......x.x......", snare: "....x.......x...", hat: "o.o.o.oo.o.o.o.o", clap: "............x..." } },
  "Vacío": { bpm: null, kit: null, p: {} },
};
export function patternFromStyle(name) {
  const st = STYLES[name] || STYLES["Vacío"], out = {};
  for (const r of DRUM_ROWS) out[r.k] = [...(st.p[r.k] || "................")].map((c) => (c === "x" ? 1 : c === "o" ? 0.55 : 0));
  return out;
}

export class DrumKit {
  constructor(kind = "808") {
    this.out = new Tone.Gain(1); this.kind = kind; this.v = {};
    this.build();
  }
  build() {
    for (const v of Object.values(this.v)) v.dispose();
    const k = this.kind, o = this.out, v = (this.v = {});
    const lofi = k === "lofi", ac = k === "acustica";
    v.kick = new Tone.MembraneSynth({ pitchDecay: k === "808" ? 0.09 : 0.04, octaves: k === "808" ? 5 : 6, envelope: { attack: 0.001, decay: k === "808" ? 1.1 : 0.38, sustain: 0, release: 0.1 } }).connect(o);
    v.kick.volume.value = k === "808" ? 0 : -2;
    const snF = new Tone.Filter(ac ? 2500 : lofi ? 1800 : 3500, "bandpass").connect(o);
    v.snareN = new Tone.NoiseSynth({ noise: { type: ac ? "pink" : "white" }, envelope: { attack: 0.001, decay: ac ? 0.22 : 0.16, sustain: 0 } }).connect(snF);
    v.snareB = new Tone.MembraneSynth({ pitchDecay: 0.02, octaves: 2, envelope: { attack: 0.001, decay: 0.12, sustain: 0 } }).connect(o);
    v.snareB.volume.value = -8; v.snareN.volume.value = -4; v.snF = snF;
    const clF = new Tone.Filter(1300, "bandpass").connect(o); clF.Q.value = 1.2;
    v.clap = new Tone.NoiseSynth({ noise: { type: "white" }, envelope: { attack: 0.003, decay: 0.2, sustain: 0 } }).connect(clF); v.clF = clF; v.clap.volume.value = -2;
    const hF = new Tone.Filter(lofi ? 6000 : 8000, "highpass").connect(o); v.hF = hF;
    v.hat = new Tone.NoiseSynth({ noise: { type: "white" }, envelope: { attack: 0.001, decay: 0.045, sustain: 0 } }).connect(hF); v.hat.volume.value = lofi ? -16 : -11;
    v.open = new Tone.NoiseSynth({ noise: { type: "white" }, envelope: { attack: 0.001, decay: 0.32, sustain: 0 } }).connect(hF); v.open.volume.value = lofi ? -17 : -13;
    v.tom = new Tone.MembraneSynth({ pitchDecay: 0.06, octaves: 2.5, envelope: { attack: 0.001, decay: 0.35, sustain: 0 } }).connect(o); v.tom.volume.value = -4;
    v.rim = new Tone.Synth({ oscillator: { type: "triangle" }, envelope: { attack: 0.001, decay: 0.035, sustain: 0, release: 0.02 } }).connect(o); v.rim.volume.value = -6;
    const shF = new Tone.Filter(5500, "highpass").connect(o); v.shF = shF;
    v.shaker = new Tone.NoiseSynth({ noise: { type: "white" }, envelope: { attack: 0.012, decay: 0.07, sustain: 0 } }).connect(shF); v.shaker.volume.value = -16;
  }
  setKind(k) { if (k !== this.kind) { this.kind = k; this.build(); } }
  trigger(row, time, vel = 1) {
    const v = this.v;
    try {
      if (row === "kick") v.kick.triggerAttackRelease(this.kind === "808" ? "A0" : "C1", 0.5, time, vel);
      else if (row === "snare") { v.snareN.triggerAttackRelease(0.2, time, vel); v.snareB.triggerAttackRelease("G2", 0.1, time, vel); }
      else if (row === "clap") { v.clap.triggerAttackRelease(0.2, time, vel); }
      else if (row === "hat") { v.open.triggerRelease(time); v.hat.triggerAttackRelease(0.05, time, vel); }
      else if (row === "open") v.open.triggerAttackRelease(0.3, time, vel);
      else if (row === "tom") v.tom.triggerAttackRelease("G2", 0.3, time, vel);
      else if (row === "rim") v.rim.triggerAttackRelease("E5", 0.03, time, vel);
      else if (row === "shaker") v.shaker.triggerAttackRelease(0.08, time, vel);
    } catch (_) { /* nota demasiado pegada a la anterior: se ignora */ }
  }
  connect(n) { this.out.connect(n); return this; }
  dispose() { for (const v of Object.values(this.v)) v.dispose(); this.out.dispose(); }
}
