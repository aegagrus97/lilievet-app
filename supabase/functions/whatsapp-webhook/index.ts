// LilieVET · whatsapp-webhook
// Recibe los mensajes que llegan al número de WhatsApp de LilieVET (API oficial de Meta, WhatsApp Cloud API).
// Hace dos cosas. Primero, verificar el celular del tutor. El tutor manda desde su Perfil un mensaje ya escrito
// ("Hola, quiero verificar mi cuenta de LilieVET. Mi correo es ..."); aquí se toma el número del remitente
// (lo pone WhatsApp, no se puede falsificar) y el correo del texto, y la base decide (srv_verificar_celular_wa).
// Cualquier otro mensaje lo contesta el agente de soporte (agente.ts, con Claude), si hay ANTHROPIC_API_KEY.
//
// Seguridad: GET solo responde al token de verificación de Meta; POST exige la firma X-Hub-Signature-256
// hecha con el secreto de la app de Meta. Sin esos secretos configurados, la función rechaza todo.
//
// Secretos (Supabase → Edge Functions → Secrets):
//   WHATSAPP_VERIFY_TOKEN  texto largo inventado; el mismo se pone en Meta al configurar el webhook
//   WHATSAPP_APP_SECRET    "Clave secreta de la app" (Meta for Developers → la app → Configuración → Básica)
//   WHATSAPP_TOKEN         token de acceso permanente (usuario del sistema) — el mismo que usa enviar-avisos
//   WHATSAPP_PHONE_ID      identificador del número — el mismo que usa enviar-avisos
//   ANTHROPIC_API_KEY      clave de la Claude Console para el agente de soporte (sin ella, el agente no contesta)
import { createClient } from "npm:@supabase/supabase-js@2.119.0";
import { responder } from "./agente.ts";

function clave(nueva: string, heredada: string): string {
  try {
    const d = JSON.parse(Deno.env.get(nueva) ?? "{}") as Record<string, unknown>;
    const v = typeof d.default === "string" ? d.default : Object.values(d).find((x) => typeof x === "string");
    if (typeof v === "string" && v) return v;
  } catch { /* se usa la heredada */ }
  return Deno.env.get(heredada) ?? "";
}
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = clave("SUPABASE_SECRET_KEYS", "SUPABASE_SERVICE_ROLE_KEY");
const VERIFY_TOKEN = Deno.env.get("WHATSAPP_VERIFY_TOKEN") ?? "";
const APP_SECRET = Deno.env.get("WHATSAPP_APP_SECRET") ?? "";
const WA_TOKEN = Deno.env.get("WHATSAPP_TOKEN") ?? "";
const WA_PHONE_ID = Deno.env.get("WHATSAPP_PHONE_ID") ?? "";
const ANTHROPIC_KEY = Deno.env.get("ANTHROPIC_API_KEY") ?? "";
const SOLO_TEXTO = "Por ahora solo puedo leer mensajes de texto. Escríbeme tu duda y con gusto te ayudo.";
const GRAPH = "https://graph.facebook.com/v21.0";

const RESPUESTAS: Record<string, string> = {
  verificado: "¡Listo! Tu celular quedó verificado en LilieVET. Ya puedes solicitar consultas desde la app.",
  ya_verificado: "Tu celular ya estaba verificado. Puedes solicitar consultas desde la app de LilieVET.",
  no_coincide: "No pudimos verificarlo automáticamente: este número no coincide con el registrado en esa cuenta. " +
    "Revisa el celular en tu Perfil de LilieVET y vuelve a escribirnos desde ese número. " +
    "Si tu número está bien, lo revisamos y te confirmamos por aquí.",
};

function iguales(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

async function firmaValida(cuerpo: string, firma: string): Promise<boolean> {
  if (APP_SECRET.length < 16 || !firma.startsWith("sha256=")) return false;
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(APP_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(cuerpo)));
  const hex = Array.from(mac, (b) => b.toString(16).padStart(2, "0")).join("");
  return iguales(hex, firma.slice(7).toLowerCase());
}

// WhatsApp manda el número con lada de país: 52 + 10 dígitos (a veces 521 + 10, el formato viejo de celulares).
export function diezDigitos(wa: string): string {
  const d = String(wa ?? "").replace(/\D/g, "");
  if (/^521[0-9]{10}$/.test(d)) return d.slice(3);
  if (/^52[0-9]{10}$/.test(d)) return d.slice(2);
  return d.slice(0, 20); // no es de México: no coincidirá con ninguna cuenta
}

// Solo actúa sobre el mensaje de verificación: debe pedir verificar y traer un correo.
export function correoDeVerificacion(texto: string): string | null {
  const t = String(texto ?? "").slice(0, 1000);
  if (!/verific/i.test(t)) return null;
  const m = t.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/);
  return m ? m[0].toLowerCase() : null;
}

async function contestar(phoneId: string, para: string, idMensaje: string, texto: string) {
  if (!WA_TOKEN || !phoneId) return;
  try {
    const r = await fetch(`${GRAPH}/${encodeURIComponent(phoneId)}/messages`, {
      method: "POST",
      headers: { "Authorization": `Bearer ${WA_TOKEN}`, "Content-Type": "application/json" },
      // Respuesta dentro de la ventana de 24 horas que abrió el tutor: mensaje de texto libre, sin plantilla
      body: JSON.stringify({ messaging_product: "whatsapp", to: para, type: "text", context: { message_id: idMensaje }, text: { body: texto } }),
    });
    // Sin datos personales en el registro: solo el código de error de Meta
    if (!r.ok) { const e = await r.json().catch(() => ({})); console.error("whatsapp-webhook: respuesta rechazada", r.status, e?.error?.code ?? "", e?.error?.error_subcode ?? ""); }
  } catch (e) { console.error("whatsapp-webhook: no se pudo contestar", String(e).slice(0, 200)); }
}

// deno-lint-ignore no-explicit-any
async function procesar(datos: any) {
  const servidor = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });
  for (const entrada of datos?.entry ?? []) {
    for (const cambio of entrada?.changes ?? []) {
      if (cambio?.field !== "messages") continue;
      const v = cambio.value ?? {};
      const phoneId = String(v?.metadata?.phone_number_id ?? "");
      if (WA_PHONE_ID && phoneId !== WA_PHONE_ID) continue; // otro número de la misma cuenta de Meta
      for (const m of v?.messages ?? []) {
        console.log("whatsapp-webhook: mensaje recibido", m?.type ?? "?");
        const id = String(m?.id ?? "");
        const tel = diezDigitos(m?.from);
        // Celulares de México llegan como 521 + 10 dígitos; Meta solo acepta contestar a 52 + 10 dígitos
        const para = /^[0-9]{10}$/.test(tel) ? `52${tel}` : String(m?.from ?? "");
        const texto = m?.type === "text" ? String(m?.text?.body ?? "") : "";

        // 1) Verificación del celular
        const correo = correoDeVerificacion(texto);
        if (correo) {
          const { data, error } = await servidor.rpc("srv_verificar_celular_wa", { p_wamid: id, p_telefono: tel, p_correo: correo });
          const respuesta = error ? "" : RESPUESTAS[String(data)];
          if (respuesta) await contestar(phoneId, para, id, respuesta);
          continue;
        }

        // 2) Agente de soporte
        if (!ANTHROPIC_KEY) { console.error("whatsapp-webhook: falta el secreto ANTHROPIC_API_KEY"); continue; }
        if (!m?.type || m.type === "reaction") continue;
        const { data: d, error } = await servidor.rpc("srv_wa_recibir", { p_wamid: id, p_telefono: tel, p_texto: texto || `[${m.type}]` });
        if (error) { console.error("whatsapp-webhook: srv_wa_recibir falló", error.code ?? "", String(error.message ?? "").slice(0, 200)); continue; }
        if (!d) { console.log("whatsapp-webhook: repetido o tope del día"); continue; }
        let respuesta = SOLO_TEXTO, pasar: string | null = null;
        if (texto) ({ texto: respuesta, pasar } = await responder(ANTHROPIC_KEY, d));
        if (!respuesta) { console.error("whatsapp-webhook: el agente no devolvió texto"); continue; }
        if (pasar !== null) await servidor.rpc("srv_wa_pasar_a_persona", { p_telefono: tel, p_motivo: pasar });
        await servidor.rpc("srv_wa_respuesta", { p_telefono: tel, p_texto: respuesta });
        await contestar(phoneId, para, id, respuesta);
      }
    }
  }
}

const txt = (estado: number, c = "") => new Response(c, { status: estado, headers: { "Content-Type": "text/plain", "Cache-Control": "no-store" } });

Deno.serve(async (req) => {
  // 1) Meta comprueba el webhook al configurarlo
  if (req.method === "GET") {
    const u = new URL(req.url);
    const ok = u.searchParams.get("hub.mode") === "subscribe" && VERIFY_TOKEN.length >= 24
      && iguales(u.searchParams.get("hub.verify_token") ?? "", VERIFY_TOKEN);
    return ok ? txt(200, u.searchParams.get("hub.challenge") ?? "") : txt(403);
  }
  if (req.method !== "POST") return txt(405);

  // 2) Mensajes entrantes: solo si los firmó Meta
  const cuerpo = await req.text();
  if (cuerpo.length > 200_000 || !(await firmaValida(cuerpo, req.headers.get("x-hub-signature-256") ?? ""))) return txt(401);

  let datos: any;
  try { datos = JSON.parse(cuerpo); } catch { return txt(200); }
  // Se contesta a Meta de inmediato y el mensaje se procesa después: así Meta no reintenta mientras Claude responde
  const trabajo = procesar(datos).catch((e) => console.error("whatsapp-webhook: error al procesar", String(e).slice(0, 200)));
  // deno-lint-ignore no-explicit-any
  const rt = (globalThis as any).EdgeRuntime;
  if (rt?.waitUntil) rt.waitUntil(trabajo); else await trabajo;
  // Meta reintenta si no recibe 200; los repetidos los descarta la base
  return txt(200);
});
