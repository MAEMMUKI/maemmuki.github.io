// Muse IA — Teclado en pantalla (multitáctil), teclado de computadora y controladores MIDI.
import { NOTE_ES } from "./util.js";

const BLACK = new Set([1, 3, 6, 8, 10]);
const PC_KEYS = "awsedftgyhujkolp;'"; // a = Do

export class Keyboard {
  constructor(el, { onOn, onOff, base = 48 }) {
    this.el = el; this.onOn = onOn; this.onOff = onOff; this.base = base;
    this.down = new Map(); // pointerId -> midi
    this.held = new Set(); this.sustain = false; this.sustained = new Set();
    el.addEventListener("pointerdown", (e) => this.pd(e));
    el.addEventListener("pointermove", (e) => this.pm(e));
    for (const t of ["pointerup", "pointercancel", "pointerleave"]) el.addEventListener(t, (e) => this.pu(e));
    el.addEventListener("contextmenu", (e) => e.preventDefault());
    window.addEventListener("keydown", (e) => this.kd(e));
    window.addEventListener("keyup", (e) => this.ku(e));
    new ResizeObserver(() => this.render()).observe(el);
    this.midiStatus = "";
  }
  octaves() { const w = this.el.clientWidth; return w < 520 ? 1.5 : w < 900 ? 2 : w < 1300 ? 3 : w < 1900 ? 4 : 5; }
  render() {
    const oct = this.octaves(), n = Math.round(oct * 12) + 1, lo = this.base;
    const whites = []; for (let p = lo; p < lo + n; p++) if (!BLACK.has(p % 12)) whites.push(p);
    const ww = 100 / whites.length;
    let h = "";
    whites.forEach((p, i) => {
      const pc = PC_KEYS[p - lo], fine = matchMedia("(pointer:fine)").matches;
      const lab = `<span>${fine && pc ? `<b>${pc === ";" ? "Ñ" : pc.toUpperCase()}</b>` : ""}${p % 12 === 0 || ww > 3.2 ? NOTE_ES[p % 12] + (p % 12 === 0 ? Math.floor(p / 12) - 1 : "") : ""}</span>`;
      h += `<div class="key w${this.held.has(p) ? " on" : ""}" data-p="${p}" style="left:${i * ww}%;width:${ww}%">${lab}</div>`;
    });
    whites.forEach((p, i) => {
      const b = p + 1, bk = PC_KEYS[b - lo]; if (b < lo + n && BLACK.has(b % 12)) h += `<div class="key b${this.held.has(b) ? " on" : ""}" data-p="${b}" style="left:${(i + 1) * ww - ww * 0.32}%;width:${ww * 0.64}%">${bk && matchMedia("(pointer:fine)").matches ? `<span><b>${bk.toUpperCase()}</b></span>` : ""}</div>`;
    });
    this.el.innerHTML = h;
  }
  setBase(b) { this.base = Math.max(12, Math.min(96, b)); this.render(); }
  keyAt(e) { const t = document.elementFromPoint(e.clientX, e.clientY); return t && t.closest && t.closest(".key") ? +t.closest(".key").dataset.p : null; }
  on(p, v = 0.8) { if (this.held.has(p)) { if (!this.sustained.has(p)) return; this.onOff(p); } this.sustained.delete(p); this.held.add(p); this.mark(p, true); this.onOn(p, v); }
  off(p) { if (!this.held.has(p)) return; if (this.sustain) { this.sustained.add(p); return; } this.held.delete(p); this.mark(p, false); this.onOff(p); }
  mark(p, on) { const k = this.el.querySelector(`[data-p="${p}"]`); if (k) k.classList.toggle("on", on); }
  pd(e) { e.preventDefault(); this.el.setPointerCapture?.(e.pointerId); try { this.el.releasePointerCapture(e.pointerId); } catch (_) {} const p = this.keyAt(e); if (p == null) return; const r = e.target.getBoundingClientRect(); const v = Math.max(0.35, Math.min(1, (e.clientY - r.top) / r.height + 0.2)); this.down.set(e.pointerId, p); this.on(p, v); }
  pm(e) { if (!this.down.has(e.pointerId)) return; const p = this.keyAt(e), cur = this.down.get(e.pointerId); if (p == null || p === cur) return; this.off(cur); this.down.set(e.pointerId, p); this.on(p, 0.7); }
  pu(e) { if (!this.down.has(e.pointerId)) return; this.off(this.down.get(e.pointerId)); this.down.delete(e.pointerId); }
  kd(e) {
    if (e.repeat || e.metaKey || e.ctrlKey || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || "")) return;
    if (!this.el.isConnected || this.el.closest("[hidden]")) return;
    const k = e.key.toLowerCase() === "ñ" ? ";" : e.key.toLowerCase();
    if (k === "z") return this.setBase(this.base - 12);
    if (k === "x") return this.setBase(this.base + 12);
    const i = PC_KEYS.indexOf(k); if (i < 0) return;
    e.preventDefault(); this.on(this.base + i, 0.8);
  }
  ku(e) { const i = PC_KEYS.indexOf(e.key.toLowerCase() === "ñ" ? ";" : e.key.toLowerCase()); if (i < 0) return; this.off(this.base + i); }
  async connectMidi(onStatus) {
    if (!navigator.requestMIDIAccess) { onStatus("Este navegador no soporta teclados MIDI (prueba Chrome o Edge)."); return; }
    try {
      const acc = await navigator.requestMIDIAccess();
      const bind = () => { let n = 0; acc.inputs.forEach((inp) => { n++; inp.onmidimessage = (m) => this.midi(m.data); }); onStatus(n ? `Teclado MIDI conectado (${n}).` : "No veo ningún teclado MIDI. Conéctalo por USB o Bluetooth."); };
      acc.onstatechange = bind; bind();
    } catch (_) { onStatus("El navegador no dio permiso para usar MIDI aquí (en tu app propia sí funcionará)."); }
  }
  midi([st, d1, d2]) {
    const cmd = st & 0xf0;
    if (cmd === 0x90 && d2 > 0) this.on(d1, d2 / 127);
    else if (cmd === 0x80 || (cmd === 0x90 && d2 === 0)) this.off(d1);
    else if (cmd === 0xb0 && d1 === 64) { this.sustain = d2 >= 64; if (!this.sustain) { for (const p of [...this.sustained]) { this.sustained.delete(p); this.held.delete(p); this.mark(p, false); this.onOff(p); } } }
  }
  allOff() { for (const p of [...this.held]) { this.held.delete(p); this.mark(p, false); this.onOff(p); } this.sustained.clear(); }
}
