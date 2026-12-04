// Muse IA — Catálogo de efectos y rack de efectos reutilizable (voz, instrumentos, grabaciones).
/* global Tone */

export const KEYS = ["Do","Do#","Re","Re#","Mi","Fa","Fa#","Sol","Sol#","La","La#","Si"];
export const SCALES = [
  ["cromatica","Cromática (todas)"],["mayor","Mayor"],["menor","Menor"],["pentatonica","Pentatónica mayor"],
  ["pentaMenor","Pentatónica menor"],["blues","Blues"],["dorica","Dórica"],["frigia","Frigia (flamenco)"],["armonica","Menor armónica"],
];

const workletReady = new WeakMap();
export function loadWorklets(ctx = Tone.getContext()) {
  if (!workletReady.has(ctx)) workletReady.set(ctx, ctx.addAudioWorkletModule(new URL("./worklets/autotune.js", import.meta.url).href));
  return workletReady.get(ctx);
}

// Envoltorio para el nodo de autotune (AudioWorklet) con interfaz tipo efecto.
function makeAutotune(ctx, mode = "tune") {
  const node = ctx.createAudioWorkletNode("muse-autotune", { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2], processorOptions: { mode } });
  const st = {};
  return {
    input: node, output: node, node,
    set(k, v) { st[k] = v; node.port.postMessage({ [k]: v }); },
    onPitch(fn) { node.port.onmessage = (e) => fn(e.data); },
    dispose() { try { node.disconnect(); } catch (_) {} node.port.onmessage = null; },
  };
}
export function makeTuner(ctx = Tone.getContext()) { return makeAutotune(ctx, "detect"); }

const wet = { key: "wet", label: "Mezcla", min: 0, max: 1, step: 0.01, def: 1, fmt: (v) => Math.round(v * 100) + "%" };
const pct = (v) => Math.round(v * 100) + "%";
const hz = (v) => (v >= 1000 ? (v / 1000).toFixed(1) + " kHz" : Math.round(v) + " Hz");
const sec = (v) => (v < 1 ? Math.round(v * 1000) + " ms" : v.toFixed(1) + " s");
const db = (v) => (v > 0 ? "+" : "") + Math.round(v) + " dB";
const st = (v) => (v > 0 ? "+" : "") + v + " st";

// Cada efecto: nombre, grupo, parámetros y cómo construirlo.
export const FX = {
  autotune: { n: "Autotune", g: "Voz", d: "Corrige tu voz a la escala. Velocidad 0 = efecto robot.", p: [
    { key: "key", label: "Tonalidad", type: "select", opts: KEYS.map((k, i) => [i, k]), def: 0 },
    { key: "scale", label: "Escala", type: "select", opts: SCALES, def: "menor" },
    { key: "speed", label: "Suavidad", min: 0, max: 1, step: 0.01, def: 0.05, fmt: pct },
    { key: "shift", label: "Tono extra", min: -12, max: 12, step: 1, def: 0, fmt: st },
    { key: "mix", label: "Mezcla", min: 0, max: 1, step: 0.01, def: 1, fmt: pct },
  ], make: (ctx) => makeAutotune(ctx) },
  pitch: { n: "Cambio de tono", g: "Voz", d: "Sube o baja el tono (ardilla, demonio, octavas).", p: [
    { key: "pitch", label: "Semitonos", min: -24, max: 24, step: 1, def: -5, fmt: st },
    { key: "windowSize", label: "Ventana", min: 0.03, max: 0.2, step: 0.01, def: 0.08, fmt: sec }, wet,
  ], make: () => new Tone.PitchShift() },
  harmony: { n: "Armonías (coro de tu voz)", g: "Voz", d: "Copia tu voz a otras alturas: una tercera, una quinta, una octava. Suena a coro o a ángel.", p: [
    { key: "v1", label: "Voz 2 (semitonos)", min: -12, max: 12, step: 1, def: 4, fmt: st },
    { key: "v2", label: "Voz 3 (semitonos)", min: -12, max: 12, step: 1, def: 7, fmt: st },
    { key: "mix", label: "Volumen del coro", min: 0, max: 1, step: 0.01, def: 0.5, fmt: pct },
  ], make: () => makeHarmony() },
  freqshift: { n: "Alien / robot", g: "Voz", d: "Desplaza las frecuencias: voz metálica o de otro planeta.", p: [
    { key: "frequency", label: "Desplazamiento", min: -800, max: 800, step: 1, def: 120, fmt: hz }, wet,
  ], make: () => new Tone.FrequencyShifter() },
  distortion: { n: "Distorsión", g: "Saturación", d: "Ensucia y rompe el sonido.", p: [
    { key: "distortion", label: "Cantidad", min: 0, max: 1, step: 0.01, def: 0.5, fmt: pct }, wet,
  ], make: () => new Tone.Distortion({ oversample: "2x" }) },
  overdrive: { n: "Overdrive", g: "Saturación", d: "Saturación cálida tipo amplificador.", p: [
    { key: "order", label: "Calor", min: 1, max: 60, step: 1, def: 12 }, wet,
  ], make: () => new Tone.Chebyshev() },
  bitcrusher: { n: "Bitcrusher (8-bit)", g: "Saturación", d: "Sonido de videojuego viejo y lo-fi.", p: [
    { key: "bits", label: "Bits", min: 1, max: 16, step: 1, def: 6 }, wet,
  ], make: () => new Tone.BitCrusher() },
  filter: { n: "Filtro", g: "Filtros", d: "Quita graves o agudos. Pasa banda = voz de radio/teléfono.", p: [
    { key: "type", label: "Tipo", type: "select", opts: [["lowpass","Quita agudos"],["highpass","Quita graves"],["bandpass","Radio / teléfono"],["notch","Hueco"]], def: "lowpass" },
    { key: "frequency", label: "Frecuencia", min: 60, max: 16000, step: 1, def: 2500, fmt: hz, log: true },
    { key: "Q", label: "Resonancia", min: 0.1, max: 20, step: 0.1, def: 1 },
  ], make: () => new Tone.Filter() },
  autofilter: { n: "Filtro en movimiento", g: "Filtros", d: "Un filtro que sube y baja solo (wobble).", p: [
    { key: "frequency", label: "Velocidad", min: 0.1, max: 16, step: 0.1, def: 2, fmt: hz },
    { key: "depth", label: "Profundidad", min: 0, max: 1, step: 0.01, def: 0.8, fmt: pct },
    { key: "baseFrequency", label: "Base", min: 50, max: 2000, step: 1, def: 200, fmt: hz }, wet,
  ], make: () => new Tone.AutoFilter().start() },
  autowah: { n: "Wah-wah", g: "Filtros", d: "El filtro sigue tu volumen: funky.", p: [
    { key: "baseFrequency", label: "Base", min: 50, max: 800, step: 1, def: 150, fmt: hz },
    { key: "octaves", label: "Rango", min: 1, max: 8, step: 0.5, def: 5 },
    { key: "sensitivity", label: "Sensibilidad", min: -40, max: 0, step: 1, def: -20, fmt: db }, wet,
  ], make: () => new Tone.AutoWah() },
  eq: { n: "Ecualizador", g: "Mezcla", d: "Más o menos graves, medios y agudos.", p: [
    { key: "low", label: "Graves", min: -24, max: 12, step: 1, def: 0, fmt: db },
    { key: "mid", label: "Medios", min: -24, max: 12, step: 1, def: 0, fmt: db },
    { key: "high", label: "Agudos", min: -24, max: 12, step: 1, def: 0, fmt: db },
  ], make: () => new Tone.EQ3() },
  compressor: { n: "Compresor", g: "Mezcla", d: "Empareja el volumen: la voz suena más pegada y profesional.", p: [
    { key: "threshold", label: "Umbral", min: -60, max: 0, step: 1, def: -24, fmt: db },
    { key: "ratio", label: "Ratio", min: 1, max: 20, step: 0.5, def: 4 },
  ], make: () => new Tone.Compressor({ attack: 0.005, release: 0.15 }) },
  chorus: { n: "Chorus", g: "Modulación", d: "Engorda el sonido, como varias voces a la vez.", p: [
    { key: "frequency", label: "Velocidad", min: 0.1, max: 8, step: 0.1, def: 1.5, fmt: hz },
    { key: "depth", label: "Profundidad", min: 0, max: 1, step: 0.01, def: 0.7, fmt: pct }, wet,
  ], make: () => new Tone.Chorus({ delayTime: 3.5, spread: 180 }).start() },
  phaser: { n: "Phaser", g: "Modulación", d: "Remolino psicodélico.", p: [
    { key: "frequency", label: "Velocidad", min: 0.05, max: 8, step: 0.05, def: 0.5, fmt: hz },
    { key: "octaves", label: "Rango", min: 1, max: 6, step: 0.5, def: 3 }, wet,
  ], make: () => new Tone.Phaser({ baseFrequency: 350 }) },
  tremolo: { n: "Trémolo", g: "Modulación", d: "El volumen tiembla.", p: [
    { key: "frequency", label: "Velocidad", min: 0.5, max: 20, step: 0.1, def: 6, fmt: hz },
    { key: "depth", label: "Profundidad", min: 0, max: 1, step: 0.01, def: 0.7, fmt: pct }, wet,
  ], make: () => new Tone.Tremolo().start() },
  vibrato: { n: "Vibrato", g: "Modulación", d: "El tono ondula.", p: [
    { key: "frequency", label: "Velocidad", min: 0.5, max: 12, step: 0.1, def: 5, fmt: hz },
    { key: "depth", label: "Profundidad", min: 0, max: 1, step: 0.01, def: 0.2, fmt: pct }, wet,
  ], make: () => new Tone.Vibrato() },
  delay: { n: "Eco", g: "Espacio", d: "Repeticiones de lo que cantas o tocas.", p: [
    { key: "delayTime", label: "Tiempo", min: 0.02, max: 1.5, step: 0.01, def: 0.3, fmt: sec },
    { key: "feedback", label: "Repeticiones", min: 0, max: 0.92, step: 0.01, def: 0.35, fmt: pct },
    { ...wet, def: 0.3 },
  ], make: () => new Tone.FeedbackDelay() },
  pingpong: { n: "Eco ping-pong", g: "Espacio", d: "El eco salta de izquierda a derecha.", p: [
    { key: "delayTime", label: "Tiempo", min: 0.02, max: 1.5, step: 0.01, def: 0.25, fmt: sec },
    { key: "feedback", label: "Repeticiones", min: 0, max: 0.92, step: 0.01, def: 0.4, fmt: pct },
    { ...wet, def: 0.3 },
  ], make: () => new Tone.PingPongDelay() },
  reverb: { n: "Reverb", g: "Espacio", d: "Pone el sonido en una sala, iglesia o cueva.", p: [
    { key: "decay", label: "Tamaño", min: 0.3, max: 12, step: 0.1, def: 2.5, fmt: sec },
    { key: "preDelay", label: "Pre-delay", min: 0, max: 0.2, step: 0.005, def: 0.02, fmt: sec },
    { ...wet, def: 0.35 },
  ], make: () => new Tone.Reverb() },
  widener: { n: "Abrir estéreo", g: "Espacio", d: "Hace el sonido más ancho.", p: [
    { key: "width", label: "Anchura", min: 0, max: 1, step: 0.01, def: 0.7, fmt: pct },
  ], make: () => new Tone.StereoWidener() },
  gain: { n: "Volumen / ganancia", g: "Mezcla", d: "Sube o baja el volumen en este punto de la cadena.", p: [
    { key: "gain", label: "Ganancia", min: -30, max: 18, step: 1, def: 0, fmt: db },
  ], make: () => { const g = new Tone.Gain(1); g._isGain = true; return g; } },
};
export const FX_GROUPS = ["Voz", "Saturación", "Filtros", "Modulación", "Espacio", "Mezcla"];

function makeHarmony() {
  const input = new Tone.Gain(1), output = new Tone.Gain(1), hg = new Tone.Gain(0.5);
  input.connect(output); hg.connect(output);
  const mk = (pan, d) => { const ps = new Tone.PitchShift({ pitch: 0, windowSize: 0.06, delayTime: d }); const pn = new Tone.Panner(pan); input.connect(ps); ps.connect(pn); pn.connect(hg); return [ps, pn]; };
  const a = mk(-0.55, 0.012), b = mk(0.55, 0.022);
  const o = { input, output, disconnect() { try { output.disconnect(); } catch (_) {} }, dispose() { for (const n of [input, output, hg, ...a, ...b]) try { n.dispose(); } catch (_) {} } };
  Object.defineProperty(o, "v1", { set: (v) => (a[0].pitch = v) });
  Object.defineProperty(o, "v2", { set: (v) => (b[0].pitch = v) });
  Object.defineProperty(o, "mix", { set: (v) => hg.gain.rampTo(v, 0.03) });
  return o;
}
function applyParam(fx, key, v) {
  const n = fx.node;
  if (fx.type === "autotune") return n.set(key, v);
  if (fx.type === "gain") { n.gain.rampTo(Tone.dbToGain(v), 0.02); return; }
  const cur = n[key];
  if (key === "wet") { n.wet.rampTo(v, 0.02); return; }
  if (cur && typeof cur === "object" && "value" in cur) { try { cur.rampTo ? cur.rampTo(v, 0.02) : (cur.value = v); } catch (_) { cur.value = v; } return; }
  if (key === "decay" || key === "preDelay") { n[key] = v; return; }
  try { n[key] = v; } catch (_) {}
}

// Rack de efectos: input -> [fx...] -> output. Serializable.
export class FxRack {
  constructor(ctx = Tone.getContext()) {
    this.ctx = ctx;
    this.input = new Tone.Gain({ context: ctx });
    this.output = new Tone.Gain({ context: ctx });
    this.list = []; this.onChange = null;
    this.input.connect(this.output);
  }
  add(type, params = {}, on = true) {
    const def = FX[type]; if (!def) return null;
    const node = Tone.getContext() === this.ctx ? def.make(this.ctx) : Tone.Context.prototype && withContext(this.ctx, () => def.make(this.ctx));
    const fx = { id: Math.random().toString(36).slice(2, 9), type, node, on, params: {} };
    for (const p of def.p) { const v = params[p.key] ?? p.def; fx.params[p.key] = v; applyParam(fx, p.key, v); }
    this.list.push(fx); this.rewire(); this.changed();
    return fx;
  }
  set(fx, key, v) { fx.params[key] = v; applyParam(fx, key, v); this.changed(); }
  toggle(fx, on) { fx.on = on; this.rewire(); this.changed(); }
  remove(fx) { this.list = this.list.filter((f) => f !== fx); this.rewire(); try { fx.node.dispose(); } catch (_) {} this.changed(); }
  move(fx, dir) { const i = this.list.indexOf(fx), j = i + dir; if (j < 0 || j >= this.list.length) return; [this.list[i], this.list[j]] = [this.list[j], this.list[i]]; this.rewire(); this.changed(); }
  clear() { for (const f of this.list) { try { f.node.disconnect(); f.node.dispose(); } catch (_) {} } this.list = []; this.rewire(); }
  load(arr) { this.clear(); for (const f of arr || []) this.add(f.type, f.params, f.on !== false); this.changed(); }
  toJSON() { return this.list.map((f) => ({ type: f.type, on: f.on, params: { ...f.params } })); }
  rewire() {
    try { this.input.disconnect(); } catch (_) {}
    for (const f of this.list) { try { (f.node.output || f.node).disconnect(); } catch (_) {} }
    let prev = this.input;
    for (const f of this.list) { if (!f.on) continue; Tone.connect(prev.output && prev !== this.input ? prev.output : prev, f.node.input || f.node); prev = f.node; }
    Tone.connect(prev === this.input ? this.input : (prev.output || prev), this.output);
  }
  changed() { this.onChange && this.onChange(this); }
  dispose() { this.clear(); this.input.dispose(); this.output.dispose(); }
}

function withContext(ctx, fn) {
  const prev = Tone.getContext(); Tone.setContext(ctx);
  try { return fn(); } finally { Tone.setContext(prev); }
}

// Presets listos para tocar
export const VOICE_PRESETS = [
  { n: "Limpia pro", fx: [["eq", { low: -2, mid: 0, high: 3 }], ["compressor", {}], ["reverb", { decay: 1.8, wet: 0.2 }]] },
  { n: "Autotune pop", fx: [["autotune", { speed: 0.12, scale: "menor" }], ["compressor", {}], ["delay", { delayTime: 0.28, wet: 0.15 }], ["reverb", { decay: 2.2, wet: 0.25 }]] },
  { n: "Robot (T-Pain)", fx: [["autotune", { speed: 0, scale: "mayor" }], ["chorus", { wet: 0.3 }], ["reverb", { decay: 1.5, wet: 0.2 }]] },
  { n: "Etérea", fx: [["autotune", { speed: 0.3 }], ["chorus", { wet: 0.5 }], ["pingpong", { wet: 0.35 }], ["reverb", { decay: 7, wet: 0.55 }]] },
  { n: "Radio vieja", fx: [["filter", { type: "bandpass", frequency: 1600, Q: 1.5 }], ["overdrive", { order: 20, wet: 0.6 }], ["bitcrusher", { bits: 8, wet: 0.4 }]] },
  { n: "Voz grave / demonio", fx: [["pitch", { pitch: -12, wet: 1 }], ["distortion", { distortion: 0.3, wet: 0.4 }], ["reverb", { decay: 4, wet: 0.4 }]] },
  { n: "Ardilla", fx: [["pitch", { pitch: 9, wet: 1 }]] },
  { n: "Coro de 2 voces", fx: [["pitch", { pitch: -5, wet: 0.45 }], ["chorus", { wet: 0.4 }], ["reverb", { decay: 3, wet: 0.3 }]] },
  { n: "Distorsión rock", fx: [["distortion", { distortion: 0.7, wet: 0.8 }], ["eq", { low: -6, high: 4 }], ["delay", { wet: 0.2 }]] },
  { n: "Alien", fx: [["freqshift", { frequency: 180, wet: 0.8 }], ["phaser", { wet: 0.5 }], ["reverb", { decay: 3, wet: 0.35 }]] },
  { n: "Cueva", fx: [["reverb", { decay: 10, wet: 0.65 }], ["delay", { delayTime: 0.45, feedback: 0.5, wet: 0.3 }]] },
  { n: "Celestial (ángel)", fx: [["harmony", { v1: 12, v2: 7, mix: 0.35 }], ["chorus", { wet: 0.5 }], ["pingpong", { wet: 0.3 }], ["reverb", { decay: 9, wet: 0.6 }]] },
  { n: "Coro de mí misma", fx: [["harmony", { v1: 4, v2: 7, mix: 0.55 }], ["compressor", {}], ["reverb", { decay: 3.5, wet: 0.35 }]] },
  { n: "Coro grave (gospel)", fx: [["harmony", { v1: -5, v2: -12, mix: 0.5 }], ["reverb", { decay: 4, wet: 0.35 }]] },
  { n: "Autotune trap duro", fx: [["autotune", { speed: 0, scale: "menor" }], ["harmony", { v1: -12, v2: 12, mix: 0.18 }], ["delay", { delayTime: 0.25, wet: 0.2 }], ["reverb", { decay: 2, wet: 0.2 }]] },
  { n: "Demonio extremo", fx: [["pitch", { pitch: -12, wet: 1 }], ["distortion", { distortion: 0.9, wet: 0.8 }], ["bitcrusher", { bits: 6, wet: 0.4 }], ["reverb", { decay: 5, wet: 0.4 }]] },
  { n: "Megáfono roto", fx: [["filter", { type: "bandpass", frequency: 1800, Q: 2 }], ["distortion", { distortion: 0.85, wet: 1 }], ["bitcrusher", { bits: 5, wet: 0.5 }]] },
  { n: "Susurro fantasma", fx: [["filter", { type: "highpass", frequency: 1200 }], ["tremolo", { frequency: 6, wet: 0.4 }], ["pingpong", { wet: 0.4 }], ["reverb", { decay: 8, wet: 0.6 }]] },
  { n: "Saturada cálida", fx: [["overdrive", { order: 25, wet: 0.5 }], ["compressor", {}], ["reverb", { decay: 1.5, wet: 0.15 }]] },
];
export const INST_PRESETS = [
  { n: "Sin efectos", fx: [] },
  { n: "Distorsionado", fx: [["distortion", { distortion: 0.8, wet: 0.9 }], ["filter", { type: "lowpass", frequency: 5000 }], ["reverb", { decay: 2, wet: 0.2 }]] },
  { n: "Lo-fi", fx: [["bitcrusher", { bits: 7, wet: 0.5 }], ["filter", { type: "lowpass", frequency: 2200 }], ["vibrato", { frequency: 0.8, depth: 0.08 }], ["reverb", { decay: 2, wet: 0.3 }]] },
  { n: "Soñado", fx: [["chorus", { wet: 0.5 }], ["pingpong", { wet: 0.3 }], ["reverb", { decay: 6, wet: 0.5 }]] },
  { n: "Wobble", fx: [["autofilter", { frequency: 4, depth: 1, baseFrequency: 120 }], ["distortion", { distortion: 0.4, wet: 0.5 }]] },
  { n: "Wah funky", fx: [["autowah", {}], ["compressor", {}]] },
  { n: "Psicodélico", fx: [["phaser", { wet: 0.7 }], ["tremolo", { frequency: 4, wet: 0.5 }], ["delay", { wet: 0.3 }]] },
  { n: "Radio", fx: [["filter", { type: "bandpass", frequency: 1400, Q: 2 }], ["overdrive", { order: 15, wet: 0.5 }]] },
  { n: "8-bit", fx: [["bitcrusher", { bits: 4, wet: 1 }], ["delay", { delayTime: 0.15, wet: 0.2 }]] },
  { n: "Catedral", fx: [["reverb", { decay: 11, wet: 0.6 }]] },
  { n: "Distorsión extrema", fx: [["distortion", { distortion: 1, wet: 1 }], ["bitcrusher", { bits: 6, wet: 0.5 }], ["eq", { low: 4, high: 3 }]] },
  { n: "Celestial", fx: [["harmony", { v1: 12, v2: 7, mix: 0.3 }], ["chorus", { wet: 0.5 }], ["reverb", { decay: 9, wet: 0.55 }]] },
];
