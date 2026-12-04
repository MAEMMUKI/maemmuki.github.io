// Muse IA — Básicos por género y "Sorpréndeme": arma un punto de partida (acordes, bajo, batería y una idea de melodía).
import { STYLES, patternFromStyle, DRUM_ROWS } from "./drums.js";

// grados: números de la escala (1–7), "b" = acorde prestado. q: "" mayor, "m" menor, "7", "maj7", "m7"
export const GENRES = [
  { id: "boombap", n: "Hip hop boom bap", d: "Samples de soul, bombo y caja secos, rap encima.", bpm: [84, 94], minor: true, style: "Boom bap", kit: "acustica", chords: "epiano", bass: "bass-electric", lead: "epiano", prog: [["i", "VI", "III", "VII"], ["i7", "iv7", "VII", "III"], ["i", "iv", "i", "v"]], bassRh: "x.....x...x.....", fx: { chords: [["filter", { type: "lowpass", frequency: 2200 }], ["reverb", { decay: 1.6, wet: 0.2 }]] } },
  { id: "trap", n: "Trap", d: "808 largos, hats rápidos, caja en el 3. Se siente a medio tiempo.", bpm: [132, 150], minor: true, style: "Trap", kit: "808", chords: "pad", bass: "bass808", lead: "bells", prog: [["i", "VI"], ["i", "iv"], ["i", "VI", "iv", "v"]], bassRh: "x.....x...x.....", long: true, fx: { chords: [["reverb", { decay: 4, wet: 0.35 }]] } },
  { id: "reggaeton", n: "Reggaetón", d: "Dembow, acordes menores y bajo que rebota.", bpm: [88, 98], minor: true, style: "Reggaetón / dembow", kit: "808", chords: "supersaw", bass: "bass808", lead: "pluck", prog: [["i", "VI", "III", "VII"], ["i", "iv", "VII", "III"]], bassRh: "x..x..x.x..x..x.", fx: { chords: [["filter", { type: "lowpass", frequency: 3000 }], ["reverb", { decay: 2, wet: 0.25 }]] } },
  { id: "afro", n: "Afrobeats", d: "Groove suave, percusión con 3 contra 2, acordes mayores con séptima.", bpm: [100, 112], minor: false, style: "Afrobeats", kit: "electro", chords: "epiano", bass: "bass-electric", lead: "marimba", prog: [["ii7", "V", "Imaj7", "vi7"], ["I", "vi", "IV", "V"]], bassRh: "x..x...x..x..x..", fx: { chords: [["chorus", { wet: 0.3 }]] } },
  { id: "pop", n: "Pop", d: "Acordes que todo el mundo canta, coro grande.", bpm: [100, 122], minor: false, style: "Pop", kit: "acustica", chords: "piano", bass: "bass-electric", lead: "pluck", prog: [["I", "V", "vi", "IV"], ["vi", "IV", "I", "V"], ["IV", "V", "iii", "vi"]], bassRh: "x.......x.x.....", fx: {} },
  { id: "rnb", n: "R&B", d: "Acordes con séptima y novena, mucho espacio, voz protagonista.", bpm: [62, 78], minor: false, style: "R&B lento", kit: "808", chords: "epiano", bass: "bass-electric", lead: "epiano", prog: [["IVmaj7", "iii7", "ii7", "Imaj7"], ["ii7", "V7", "Imaj7", "vi7"]], bassRh: "x......x.x......", fx: { chords: [["chorus", { wet: 0.35 }], ["reverb", { decay: 2.5, wet: 0.3 }]] } },
  { id: "lofi", n: "Lo-fi", d: "Suave, nostálgico, con polvito de vinilo.", bpm: [72, 88], minor: false, style: "Lo-fi", kit: "lofi", chords: "wurli", bass: "bass-electric", lead: "kalimba", prog: [["IVmaj7", "iii7", "vi7", "Imaj7"], ["ii7", "V7", "Imaj7", "IVmaj7"]], bassRh: "x.......x.......", fx: { chords: [["bitcrusher", { bits: 10, wet: 0.25 }], ["filter", { type: "lowpass", frequency: 2000 }]] } },
  { id: "house", n: "House", d: "Bombo en cada tiempo, bajo en contratiempo, para bailar.", bpm: [120, 126], minor: true, style: "House", kit: "electro", chords: "organ", bass: "acid", lead: "supersaw", prog: [["i7", "iv7"], ["i", "VI", "VII", "i"]], bassRh: "..x...x...x...x.", fx: { chords: [["autofilter", { frequency: 1, wet: 0.5 }]] } },
  { id: "flamenco", n: "Flamenco urbano", d: "Cadencia andaluza, palmas y guitarra, con 808 debajo.", bpm: [92, 104], minor: true, style: "Rumba / palmas flamencas", kit: "acustica", chords: "guitar-nylon", bass: "bass808", lead: "guitar-nylon", prog: [["i", "VII", "VI", "V"]], bassRh: "x.....x.x.......", fx: { chords: [["reverb", { decay: 1.8, wet: 0.2 }]] } },
  { id: "cine", n: "Cinematográfico / gospel", d: "Coros, cuerdas y acordes que dan escalofríos.", bpm: [66, 84], minor: true, style: "R&B lento", kit: "808", chords: "strings", bass: "contrabass", lead: "choir", prog: [["i", "VI", "III", "VII"], ["VI", "VII", "i", "i"], ["i", "iv", "VI", "V"]], bassRh: "x...............", long: true, fx: { chords: [["reverb", { decay: 6, wet: 0.45 }]] } },
  { id: "kpop", n: "K-pop / pop asiático", d: "Progresión 'royal road', synths brillantes y mucha energía.", bpm: [104, 128], minor: false, style: "Pop", kit: "electro", chords: "supersaw", bass: "bass-electric", lead: "leadsq", prog: [["IVmaj7", "V7", "iii7", "vi"]], bassRh: "x..x..x.x..x..x.", fx: { chords: [["chorus", { wet: 0.3 }]] } },
];

// palabras del tema → género / modo / tempo
const MOODS = [
  [/triste|desamor|llor|soledad|nostalg|lluvia|perd|extra/, { minor: true, slow: true, pick: ["rnb", "cine", "lofi", "trap"] }],
  [/fiesta|bail|perreo|noche|club|calor|playa|verano/, { pick: ["reggaeton", "afro", "house", "pop"] }],
  [/oscur|rabia|calle|guerra|poder|fuerte|enoj/, { minor: true, pick: ["trap", "boombap", "cine"] }],
  [/amor|ternura|suave|calma|paz|dulce/, { pick: ["rnb", "lofi", "afro", "pop"] }],
  [/epic|sueñ|cielo|espiritu|dios|sagrad|alma|luz/, { pick: ["cine", "kpop", "pop"] }],
  [/flamenc|españ|gitan|andal|raíz|raiz|tradic/, { pick: ["flamenco"] }],
  [/surreal|herm|mister|filosof|psico|profund/, { minor: true, pick: ["cine", "lofi", "rnb"] }],
];
const SHN = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"], FLN = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];
const isFlat = (root, minor) => (minor ? [2, 7, 0, 5, 10, 3] : [5, 10, 3, 8, 1, 6]).includes(root);
let NOTE = SHN;
const MAJ = [0, 2, 4, 5, 7, 9, 11], MIN = [0, 2, 3, 5, 7, 8, 10];
const RN = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7 };
const rnd = (a) => a[Math.floor(Math.random() * a.length)];

function chordFromRoman(rn, root, minor) {
  const m = rn.match(/^(b?)(i{1,3}|iv|v|vi{0,2}|I{1,3}|IV|V|VI{0,2})(maj7|7|m7)?$/); if (!m) return null;
  const deg = RN[m[2].toLowerCase()] - 1, sc = minor ? MIN : MAJ;
  const r = (root + sc[deg] + (m[1] ? -1 : 0) + 12) % 12, low = m[2] === m[2].toLowerCase();
  let iv = low ? [0, 3, 7] : [0, 4, 7];
  if (m[3] === "7") iv = low ? [0, 3, 7, 10] : [0, 4, 7, 10]; else if (m[3] === "maj7") iv = [0, 4, 7, 11]; else if (m[3] === "m7") iv = [0, 3, 7, 10];
  if (minor && deg === 4 && !low) iv = [0, 4, 7, 10]; // V7 en menor
  return { r, iv, name: NOTE[r] + (low ? "m" : "") + (m[3] && m[3] !== "m7" ? m[3] : m[3] === "m7" ? "7" : "") };
}
function voicing(ch) { let r = 48 + ch.r; if (r > 54) r -= 12; return ch.iv.map((i) => r + i).map((p) => (p > 67 ? p - 12 : p)); }

// Construye un proyecto (o pistas) para un género. opts: {key, minor, bpm, bars, mutate}
export function buildStarter(g, opts = {}) {
  const minor = opts.minor ?? g.minor, root = opts.root ?? Math.floor(Math.random() * 12);
  NOTE = isFlat(root, minor) ? FLN : SHN;
  const bpm = opts.bpm ?? Math.round(g.bpm[0] + Math.random() * (g.bpm[1] - g.bpm[0]));
  const prog = opts.prog ?? rnd(g.prog);
  const bars = opts.bars ?? (prog.length <= 2 ? 4 : prog.length * (g.long ? 2 : 1) <= 4 ? 4 : 8);
  const per = Math.max(1, Math.round(bars / prog.length));
  const chords = [], bass = [], lead = [];
  const sc = (minor ? MIN : MAJ).map((i) => (root + i) % 12);
  for (let b = 0; b < bars; b++) {
    const ch = chordFromRoman(prog[Math.floor(b / per) % prog.length], root, minor); if (!ch) continue;
    const s0 = b * 16;
    for (const p of voicing(ch)) chords.push({ p, s: s0, l: 15, v: 0.55 });
    let br = 28 + ch.r; if (br < 31) br += 12; if (g.bass === "bass808" || g.bass === "acid") br = 28 + ch.r <= 31 ? 28 + ch.r + 12 : 28 + ch.r;
    const rh = g.bassRh; for (let i = 0; i < 16; i++) if (rh[i] === "x") { let L = 1; while (i + L < 16 && rh[i + L] === ".") L++; bass.push({ p: br + (g.id === "house" && i % 4 === 2 ? 12 : 0), s: s0 + i, l: g.long ? L : Math.max(1, Math.min(L, 3)), v: 0.85 }); }
    // gancho simple: notas del acorde en ritmo sincopado, variando cada 2 compases
    const ct = voicing(ch).map((p) => p + 12).filter((p) => p >= 60 && p <= 79);
    const rhy = b % 2 === 0 ? [0, 3, 6, 10] : [0, 2, 4, 8, 12];
    rhy.forEach((s, k) => { let p = ct[(k + b) % ct.length] ?? 69; if (k === rhy.length - 1 && b % 2 === 1) { const near = sc.map((x) => x + 60).concat(sc.map((x) => x + 72)).sort((a, c) => Math.abs(a - p) - Math.abs(c - p)); p = near[1] || p; } lead.push({ p, s: s0 + s, l: k === rhy.length - 1 ? 4 : 2, v: 0.7 }); });
  }
  const pattern = patternFromStyle(g.style);
  if (opts.mutate) for (const r of DRUM_ROWS) { const a = pattern[r.k]; if (r.k === "hat" || r.k === "shaker") for (let i = 0; i < 16; i++) { if (Math.random() < 0.18) a[i] = a[i] ? 0 : 0.55; } if (r.k === "kick") for (let i = 2; i < 16; i += 2) if (!a[i] && Math.random() < 0.12) a[i] = 0.8; }
  const keyName = (NOTE === FLN ? ["Do", "Re♭", "Re", "Mi♭", "Mi", "Fa", "Sol♭", "Sol", "La♭", "La", "Si♭", "Si"] : ["Do", "Do#", "Re", "Re#", "Mi", "Fa", "Fa#", "Sol", "Sol#", "La", "La#", "Si"])[root] + (minor ? " menor" : " mayor");
  return { bpm, bars, keyName, progName: prog.map((r) => (chordFromRoman(r, root, minor) || {}).name).join(" – "), tracks: [
    { type: "inst", name: "Acordes", inst: g.chords, notes: chords, fx: g.fx.chords || [] },
    { type: "inst", name: "Bajo", inst: g.bass, notes: bass, fx: [] },
    { type: "drums", name: "Batería", style: g.style, kit: g.kit, pattern },
    { type: "inst", name: "Idea de melodía", inst: g.lead, notes: lead, fx: [["reverb", { decay: 2, wet: 0.25 }]], mute: true },
  ] };
}
export function fromTheme(text) {
  const t = String(text || "").toLowerCase(); let pick = GENRES.map((g) => g.id), minor;
  for (const [re, o] of MOODS) if (re.test(t)) { pick = o.pick; if (o.minor) minor = true; break; }
  const g = GENRES.find((x) => x.id === rnd(pick));
  return { g, opts: { minor: minor ?? g.minor, mutate: true } };
}
export { STYLES };
