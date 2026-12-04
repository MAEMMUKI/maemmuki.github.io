// Muse IA — Catálogo de instrumentos: muestras reales (tonejs-instruments, CC-BY 3.0) + sintetizadores.
/* global Tone */

let SAMPLE_INDEX = null;
export async function loadSampleIndex(base) {
  if (SAMPLE_INDEX) return SAMPLE_INDEX;
  try { SAMPLE_INDEX = await (await fetch(base + "samples/index.json")).json(); } catch (_) { SAMPLE_INDEX = {}; }
  return SAMPLE_INDEX;
}

const S = (dir, n, cat, extra = {}) => ({ id: dir + (extra.suf || ""), n, cat, kind: "sample", dir, ...extra });
const Y = (id, n, cat, make, extra = {}) => ({ id, n, cat, kind: "synth", make, ...extra });

const poly = (Voice, o) => new Tone.PolySynth(Voice, o);

export const INSTRUMENTS = [
  // Teclados
  S("piano", "Piano de cola", "Teclados", { release: 1.2 }),
  Y("epiano", "Piano eléctrico (Rhodes)", "Teclados", () => poly(Tone.FMSynth, { harmonicity: 3.01, modulationIndex: 12, oscillator: { type: "sine" }, envelope: { attack: 0.002, decay: 1.6, sustain: 0.15, release: 1.2 }, modulation: { type: "sine" }, modulationEnvelope: { attack: 0.002, decay: 0.5, sustain: 0, release: 0.4 } }), { fx: [["chorus", { wet: 0.35, depth: 0.4 }], ["tremolo", { frequency: 4, depth: 0.25, wet: 0.5 }]] }),
  Y("wurli", "Piano eléctrico suave", "Teclados", () => poly(Tone.AMSynth, { harmonicity: 2, oscillator: { type: "sine" }, envelope: { attack: 0.005, decay: 1.2, sustain: 0.2, release: 0.8 }, modulation: { type: "square" } }), { fx: [["filter", { type: "lowpass", frequency: 3000 }]] }),
  Y("toy", "Piano de juguete / caja de música", "Teclados", () => poly(Tone.FMSynth, { harmonicity: 7, modulationIndex: 3, envelope: { attack: 0.001, decay: 1.4, sustain: 0, release: 1.4 }, modulationEnvelope: { attack: 0.001, decay: 0.3, sustain: 0, release: 0.2 } }), { fx: [["reverb", { decay: 3, wet: 0.35 }]] }),
  S("organ", "Órgano", "Teclados"),
  Y("hammond", "Órgano Hammond", "Teclados", () => poly(Tone.Synth, { oscillator: { type: "custom", partials: [1, 0.9, 0.7, 0, 0.5, 0, 0.35, 0, 0.25] }, envelope: { attack: 0.006, decay: 0.05, sustain: 1, release: 0.08 } }), { fx: [["vibrato", { frequency: 6.5, depth: 0.08 }], ["overdrive", { order: 6, wet: 0.25 }]] }),
  S("harmonium", "Armonio / acordeón", "Teclados"),
  // Cuerdas
  S("violin", "Violín", "Cuerdas", { attack: 0.05, release: 0.6 }),
  S("cello", "Violonchelo", "Cuerdas", { attack: 0.05, release: 0.6 }),
  S("contrabass", "Contrabajo", "Cuerdas", { release: 0.5 }),
  S("harp", "Arpa", "Cuerdas", { release: 2 }),
  Y("strings", "Orquesta de cuerdas (synth)", "Cuerdas", () => poly(Tone.Synth, { oscillator: { type: "fatsawtooth", count: 3, spread: 22 }, envelope: { attack: 0.35, decay: 0.3, sustain: 0.85, release: 1.4 } }), { fx: [["filter", { type: "lowpass", frequency: 3200, Q: 0.5 }], ["chorus", { wet: 0.3 }], ["reverb", { decay: 3, wet: 0.3 }]] }),
  // Guitarras y bajos
  S("guitar-acoustic", "Guitarra acústica", "Guitarras y bajos", { release: 1 }),
  S("guitar-nylon", "Guitarra española (nylon)", "Guitarras y bajos", { release: 1 }),
  S("guitar-electric", "Guitarra eléctrica", "Guitarras y bajos", { release: 0.8 }),
  S("guitar-electric", "Guitarra eléctrica distorsionada", "Guitarras y bajos", { suf: "-dist", release: 0.8, fx: [["distortion", { distortion: 0.75, wet: 0.9 }], ["eq", { low: -4, mid: 3, high: -2 }], ["reverb", { decay: 1.6, wet: 0.2 }]] }),
  S("bass-electric", "Bajo eléctrico", "Guitarras y bajos", { release: 0.4 }),
  Y("bass808", "Bajo 808", "Guitarras y bajos", () => poly(Tone.MembraneSynth, { pitchDecay: 0.04, octaves: 1.5, oscillator: { type: "sine" }, envelope: { attack: 0.002, decay: 1.6, sustain: 0.5, release: 0.6 } }), { oct: -1, fx: [["overdrive", { order: 3, wet: 0.3 }]] }),
  Y("acid", "Bajo ácido (303)", "Guitarras y bajos", () => poly(Tone.MonoSynth, { oscillator: { type: "sawtooth" }, filter: { Q: 8, type: "lowpass", rolloff: -24 }, envelope: { attack: 0.005, decay: 0.25, sustain: 0.3, release: 0.2 }, filterEnvelope: { attack: 0.005, decay: 0.25, sustain: 0.1, release: 0.3, baseFrequency: 180, octaves: 4 } }), { oct: -1 }),
  Y("reese", "Bajo reese", "Guitarras y bajos", () => poly(Tone.Synth, { oscillator: { type: "fatsawtooth", count: 2, spread: 18 }, envelope: { attack: 0.01, decay: 0.2, sustain: 0.9, release: 0.3 } }), { oct: -1, fx: [["filter", { type: "lowpass", frequency: 700, Q: 2 }], ["distortion", { distortion: 0.3, wet: 0.4 }]] }),
  // Vientos
  S("flute", "Flauta", "Vientos", { attack: 0.03, release: 0.5 }),
  S("clarinet", "Clarinete", "Vientos", { release: 0.4 }),
  S("saxophone", "Saxofón", "Vientos", { release: 0.4 }),
  S("trumpet", "Trompeta", "Vientos", { release: 0.4 }),
  S("trombone", "Trombón", "Vientos", { release: 0.4 }),
  S("french-horn", "Corno francés", "Vientos", { release: 0.5 }),
  S("tuba", "Tuba", "Vientos", { release: 0.4 }),
  S("bassoon", "Fagot", "Vientos", { release: 0.4 }),
  // Sintetizadores
  Y("supersaw", "Supersaw (trance / EDM)", "Sintetizadores", () => poly(Tone.Synth, { oscillator: { type: "fatsawtooth", count: 5, spread: 38 }, envelope: { attack: 0.01, decay: 0.3, sustain: 0.7, release: 0.6 } }), { fx: [["filter", { type: "lowpass", frequency: 6000 }], ["pingpong", { wet: 0.2 }], ["reverb", { decay: 3, wet: 0.3 }]] }),
  Y("leadsq", "Lead cuadrado", "Sintetizadores", () => poly(Tone.MonoSynth, { oscillator: { type: "square" }, filter: { Q: 2, type: "lowpass" }, envelope: { attack: 0.005, decay: 0.2, sustain: 0.6, release: 0.3 }, filterEnvelope: { attack: 0.01, decay: 0.3, sustain: 0.5, release: 0.4, baseFrequency: 600, octaves: 3 } }), { fx: [["delay", { delayTime: 0.25, wet: 0.2 }]] }),
  Y("leadsaw", "Lead sierra", "Sintetizadores", () => poly(Tone.MonoSynth, { oscillator: { type: "sawtooth" }, filter: { Q: 3, type: "lowpass" }, envelope: { attack: 0.01, decay: 0.2, sustain: 0.7, release: 0.3 }, filterEnvelope: { attack: 0.01, decay: 0.4, sustain: 0.6, release: 0.4, baseFrequency: 900, octaves: 2.5 } })),
  Y("pluck", "Pluck", "Sintetizadores", () => poly(Tone.Synth, { oscillator: { type: "triangle8" }, envelope: { attack: 0.001, decay: 0.35, sustain: 0, release: 0.3 } }), { fx: [["pingpong", { delayTime: 0.19, wet: 0.25 }], ["reverb", { decay: 2.5, wet: 0.3 }]] }),
  Y("pad", "Pad cálido", "Sintetizadores", () => poly(Tone.Synth, { oscillator: { type: "fattriangle", count: 3, spread: 30 }, envelope: { attack: 1.2, decay: 0.5, sustain: 0.85, release: 2.5 } }), { fx: [["chorus", { wet: 0.5 }], ["reverb", { decay: 6, wet: 0.5 }]] }),
  Y("choir", "Coro / voces aah", "Sintetizadores", () => poly(Tone.AMSynth, { harmonicity: 1.5, oscillator: { type: "fatsine", count: 3, spread: 18 }, envelope: { attack: 0.5, decay: 0.4, sustain: 0.8, release: 1.8 }, modulation: { type: "sine" } }), { fx: [["filter", { type: "bandpass", frequency: 1100, Q: 0.6 }], ["chorus", { wet: 0.6 }], ["reverb", { decay: 5, wet: 0.5 }]] }),
  Y("bells", "Campanas FM", "Sintetizadores", () => poly(Tone.FMSynth, { harmonicity: 3.5, modulationIndex: 18, envelope: { attack: 0.001, decay: 2.4, sustain: 0, release: 2 }, modulationEnvelope: { attack: 0.001, decay: 1.2, sustain: 0, release: 1 } }), { fx: [["reverb", { decay: 4, wet: 0.35 }]] }),
  Y("chip", "Chiptune 8-bit", "Sintetizadores", () => poly(Tone.Synth, { oscillator: { type: "pulse", width: 0.25 }, envelope: { attack: 0.001, decay: 0.1, sustain: 0.5, release: 0.05 } })),
  Y("theremin", "Theremín", "Sintetizadores", () => poly(Tone.MonoSynth, { portamento: 0.08, oscillator: { type: "sine" }, filter: { type: "lowpass", Q: 0 }, envelope: { attack: 0.15, decay: 0.1, sustain: 1, release: 0.6 }, filterEnvelope: { baseFrequency: 4000, octaves: 0 } }), { fx: [["vibrato", { frequency: 5.5, depth: 0.15 }], ["reverb", { decay: 3, wet: 0.4 }]] }),
  Y("wobble", "Wobble bass (dubstep)", "Sintetizadores", () => poly(Tone.Synth, { oscillator: { type: "fatsawtooth", count: 2, spread: 10 }, envelope: { attack: 0.01, decay: 0.1, sustain: 1, release: 0.2 } }), { oct: -1, fx: [["autofilter", { frequency: 3, depth: 1, baseFrequency: 90, wet: 1 }], ["distortion", { distortion: 0.5, wet: 0.5 }]] }),
  Y("brass", "Metales synth", "Sintetizadores", () => poly(Tone.MonoSynth, { oscillator: { type: "fatsawtooth", count: 2, spread: 12 }, filter: { type: "lowpass", Q: 1 }, envelope: { attack: 0.06, decay: 0.2, sustain: 0.8, release: 0.3 }, filterEnvelope: { attack: 0.08, decay: 0.3, sustain: 0.7, release: 0.3, baseFrequency: 500, octaves: 3 } })),
  // Percusión melódica
  S("xylophone", "Xilófono", "Percusión melódica", { release: 1 }),
  Y("marimba", "Marimba", "Percusión melódica", () => poly(Tone.FMSynth, { harmonicity: 4, modulationIndex: 1.5, oscillator: { type: "sine" }, envelope: { attack: 0.001, decay: 0.6, sustain: 0, release: 0.5 }, modulationEnvelope: { attack: 0.001, decay: 0.1, sustain: 0, release: 0.1 } })),
  Y("steel", "Steel drum", "Percusión melódica", () => poly(Tone.FMSynth, { harmonicity: 2.4, modulationIndex: 6, envelope: { attack: 0.001, decay: 0.9, sustain: 0, release: 0.6 }, modulationEnvelope: { attack: 0.001, decay: 0.4, sustain: 0, release: 0.3 } }), { fx: [["reverb", { decay: 1.5, wet: 0.2 }]] }),
  Y("kalimba", "Kalimba", "Percusión melódica", () => poly(Tone.FMSynth, { harmonicity: 8, modulationIndex: 2, envelope: { attack: 0.001, decay: 1, sustain: 0, release: 0.8 }, modulationEnvelope: { attack: 0.001, decay: 0.05, sustain: 0, release: 0.05 } }), { fx: [["reverb", { decay: 2, wet: 0.25 }]] }),
];
export const INST_CATS = [...new Set(INSTRUMENTS.map((i) => i.cat))];

// Crea el instrumento (Tone) para un id. Devuelve { synth, ready: Promise }.
export function createInstrument(id, base, ctx = Tone.getContext()) {
  const def = INSTRUMENTS.find((i) => i.id === id) || INSTRUMENTS[0];
  if (def.kind === "sample") {
    const names = (SAMPLE_INDEX && SAMPLE_INDEX[def.dir]) || ["C4"];
    const urls = {};
    for (const nm of names) urls[nm] = nm.replace("#", "s") + ".mp3";
    let res; const ready = new Promise((r) => (res = r));
    const synth = new Tone.Sampler({ context: ctx, urls, baseUrl: base + "samples/" + def.dir + "/", release: def.release ?? 1, attack: def.attack ?? 0, onload: () => res() , onerror: () => res() });
    return { def, synth, ready };
  }
  const synth = def.make();
  synth.maxPolyphony = 24;
  return { def, synth, ready: Promise.resolve() };
}
