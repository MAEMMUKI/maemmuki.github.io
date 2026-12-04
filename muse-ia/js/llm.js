// Muse IA — conexión con Claude para los mentores.
// Dentro de claude.ai usa la capacidad "sample". En tu página propia usa tu clave de la API de Anthropic,
// que se guarda solo en este navegador, y permite que los mentores busquen en internet.
import { ls } from "./util.js";

let sampleP = null, client = null, clientKey = null;
const MODEL = "claude-opus-5-5";
export const apiKey = () => ls.get("apiKey", "");
export const setApiKey = (k) => { ls.set("apiKey", String(k || "").trim()); client = null; };
const inClaude = () => !!(window.claude && window.claude.use);

async function getSample() {
  if (!inClaude()) return null;
  if (!sampleP) sampleP = window.claude.use("sample").catch(() => null);
  return sampleP;
}
async function getClient() {
  const k = apiKey(); if (!k) return null;
  if (client && clientKey === k) return client;
  const { default: Anthropic } = await import("../vendor/anthropic.js");
  client = new Anthropic({ apiKey: k, dangerouslyAllowBrowser: true }); clientKey = k;
  return client;
}
// ¿Con qué hablan los mentores? "claude" (claude.ai), "api" (tu clave) o null.
export async function mode() { if (await getSample()) return "claude"; if (apiKey()) return "api"; return null; }

// system: instrucciones; msgs: [{role, content}] terminando en user. Devuelve {text, truncated, searched}.
export async function ask({ system, msgs, onText, signal, web = false, deep = false, _plain = false }) {
  const smp = await getSample();
  if (smp) {
    const m = msgs.map((x) => ({ ...x })); m[0] = { role: "user", content: system.replace("\u0000", "") + "\n\n---\n\n" + m[0].content };
    const r = await smp(m, { cache: false, signal, onText, modelTier: deep ? "complex" : "default" });
    return { text: r.text, truncated: r.truncated, searched: 0 };
  }
  const c = await getClient();
  if (!c) { const e = new Error("sin conexión"); e.code = "no_llm"; throw e; }
  const [stat, dyn] = system.split("\u0000"); const sys = [{ type: "text", text: stat, cache_control: { type: "ephemeral" } }, ...(dyn && dyn.trim() ? [{ type: "text", text: dyn }] : [])];
  let messages = msgs.map((x) => ({ role: x.role, content: x.content })), text = "", searched = 0, truncated = false, safe = !_plain;
  try {
    for (let turn = 0; turn < 4; turn++) {
      const stream = c.beta.messages.stream({
        model: MODEL, max_tokens: 16000, system: sys,
        output_config: { effort: deep ? "high" : "medium" },
        ...(safe ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" } : {}),
        ...(web ? { tools: [{ type: "web_search_20260209", name: "web_search", max_uses: 4 }] } : {}),
        messages,
      }, { signal });
      const base = text;
      stream.on("text", (d) => { text += d; onText && onText({ text, delta: d }); });
      const msg = await stream.finalMessage();
      for (const b of msg.content) if (b.type === "server_tool_use") searched++;
      if (msg.stop_reason === "refusal") { const e = new Error("refused"); e.code = "refused"; e.text = text; throw e; }
      if (msg.stop_reason === "max_tokens") truncated = true;
      if (msg.stop_reason === "pause_turn") { messages = [...messages, { role: "assistant", content: msg.content }]; if (text !== base) text += "\n\n"; continue; }
      break;
    }
  } catch (e) {
    if (e && e.code) throw e;
    if (e && e.status === 400 && safe && !text && !/credit/i.test(e.message || "")) { return ask({ system, msgs, onText, signal, web, deep, _plain: true }); }
    const st = e && e.status, out = new Error(e && e.message);
    out.code = signal && signal.aborted ? "cancelled" : st === 401 || st === 403 ? "bad_key" : st === 429 ? "rate_limited" : st === 400 && /credit/i.test(e.message || "") ? "no_credit" : "network";
    out.text = text || undefined; throw out;
  }
  return { text, truncated, searched };
}
