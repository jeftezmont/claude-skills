// correo.ts — envío con Resend y plantilla de correo sobria (creador-de-logins).
// Sin dependencias. Si falta RESEND_API_KEY, `correoActivo` es false y `enviar` no manda nada.

export interface CorreoEnv {
  RESEND_API_KEY?: string;
  FROM_EMAIL?: string;   // «Polaris <polaris@isnom.org>» — el dominio debe estar verificado en Resend
  REPLY_TO?: string;
}

export const correoActivo = (env: CorreoEnv) => !!(env.RESEND_API_KEY && env.FROM_EMAIL);

export async function enviar(env: CorreoEnv, m: { to: string; subject: string; html: string; text: string; idempotencia?: string; tags?: Record<string, string> }): Promise<{ ok: boolean; id?: string; error?: string }> {
  if (!correoActivo(env)) return { ok: false, error: "correo no configurado" };
  const headers: Record<string, string> = { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" };
  if (m.idempotencia) headers["Idempotency-Key"] = m.idempotencia;
  const body: Record<string, unknown> = { from: env.FROM_EMAIL, to: [m.to], subject: m.subject, html: m.html, text: m.text };
  if (env.REPLY_TO) body.reply_to = env.REPLY_TO;
  if (m.tags) body.tags = Object.entries(m.tags).map(([name, value]) => ({ name, value }));
  try {
    const r = await fetch("https://api.resend.com/emails", { method: "POST", headers, body: JSON.stringify(body) });
    const d = (await r.json().catch(() => ({}))) as { id?: string; message?: string };
    if (!r.ok) { console.error("resend", r.status, d.message); return { ok: false, error: d.message ?? `HTTP ${r.status}` }; }
    return { ok: true, id: d.id };
  } catch (e) {
    console.error("resend", e);
    return { ok: false, error: "sin conexión con Resend" };
  }
}

const esc = (s: string) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export type Tono = "hoy" | "tarde" | "entrega" | "ok" | "neutral";
export interface Seccion { titulo: string; tono?: Tono; items: { texto: string; meta?: string }[]; mas?: number }

export interface Plantilla {
  marca: string;            // «Polaris»
  preheader: string;        // texto de vista previa en la bandeja
  titulo: string;
  parrafos: string[];       // texto plano; se escapa
  boton?: { texto: string; url: string };
  nota?: string;            // letra chica bajo el botón
  pie?: string;             // «Recibiste este correo porque…»
  acento?: string;          // color del botón (por defecto, casi negro)
  logo?: { url: string; ancho: number; alto: number }; // PNG absoluto (Gmail no muestra SVG); si falta, va el nombre
  etiqueta?: string;        // línea chica sobre el título: «TU DÍA · GRUPO ISNOM»
  fecha?: string;           // arriba a la derecha, junto a la estrella: «27 NOV 2026»
  cita?: string;            // texto destacado (una pregunta, una nota del cliente)
  datos?: { k: string; v: string }[]; // filas clave → valor
  secciones?: Seccion[];    // listas con punto de color (hoy, atrasado, entregas, respondidas)
  cifras?: { n: number; label: string; tono?: Tono }[]; // tira de números grandes arriba (tablero mínimo)
  firma?: string;           // texto del pie de marca: «Un producto de Grupo ISNOM»
  firmaUrl?: string;
  /** Cita al pie (solo la referencia, con enlace), como en la web. Texto fijo o una función que la elige según el correo. */
  versiculo?: string | ((semilla: string) => string);
  versionBiblia?: string; // NTV por defecto
}

const TONO: Record<Tono, string> = { hoy: "#111111", tarde: "#D93025", entrega: "#2F6BFF", ok: "#1E9E5A", neutral: "#B4B4AE" };
const FONT = "-apple-system,BlinkMacSystemFont,'SF Pro Text','Inter','Helvetica Neue',Helvetica,Arial,sans-serif";
const MONO = "'SF Mono','JetBrains Mono',Menlo,Consolas,monospace";

/**
 * Correo de una sola columna, sobrio y con un rasgo propio: la «línea de rumbo» (una regla fina que termina en ✦,
 * la estrella polar). HTML de tablas con estilos en línea: funciona en Gmail, Apple Mail y Outlook. También devuelve texto plano.
 */
export function plantilla(p: Plantilla): { html: string; text: string } {
  const tinta = p.acento ?? "#111111";
  const t = (x: string) => esc(x);
  const par = p.parrafos.map((x) => `<p style="margin:0 0 14px;font:15px/1.65 ${FONT};color:#3C3C43">${t(x)}</p>`).join("");
  const cita = p.cita ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:6px 0 20px"><tr><td style="width:3px;background:${tinta};border-radius:3px"></td><td style="padding:2px 0 2px 16px;font:500 18px/1.45 ${FONT};color:#111111;letter-spacing:-.01em">${t(p.cita)}</td></tr></table>` : "";
  const datos = p.datos?.length ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 20px;border-top:1px solid #ECECE8">${p.datos.map((d) => `<tr><td style="padding:11px 0;border-bottom:1px solid #ECECE8;font:600 11px/1.4 ${FONT};letter-spacing:.1em;text-transform:uppercase;color:#8A8A8E;width:34%;vertical-align:middle">${t(d.k)}</td><td style="padding:11px 0;border-bottom:1px solid #ECECE8;font:15px/1.5 ${FONT};color:#111111;vertical-align:middle">${t(d.v)}</td></tr>`).join("")}</table>` : "";
  const cifras = p.cifras?.length ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:6px 0 26px;background:#F6F6F2;border-radius:16px"><tr>${p.cifras.map((c, i) => `<td width="${Math.floor(100 / p.cifras!.length)}%" style="padding:16px 14px 14px;vertical-align:top;${i ? "border-left:1px solid #E8E8E3;" : ""}"><div style="font:600 28px/1 ${MONO};letter-spacing:-.04em;color:${c.n ? (c.tono === "tarde" ? "#D93025" : "#111111") : "#C4C4BE"}">${c.n}</div><div style="margin-top:8px;font:600 10px/1.2 ${FONT};letter-spacing:.12em;text-transform:uppercase;color:#8A8A8E"><span style="display:inline-block;width:6px;height:6px;border-radius:6px;background:${TONO[c.tono ?? "neutral"]};margin-right:6px;vertical-align:1px"></span>${t(c.label)}</div></td>`).join("")}</tr></table>` : "";
  const secs = (p.secciones ?? []).filter((s) => s.items.length).map((s) => {
    const color = TONO[s.tono ?? "neutral"];
    const filas = s.items.map((it) => `<tr><td width="22" style="padding:12px 0;vertical-align:top;border-top:1px solid #ECECE8"><div style="width:8px;height:8px;border-radius:8px;background:${color};margin-top:7px"></div></td><td style="padding:12px 0;border-top:1px solid #ECECE8"><div style="font:500 15px/1.45 ${FONT};color:#111111">${t(it.texto)}</div>${it.meta ? `<div style="font:13px/1.45 ${FONT};color:#8A8A8E;margin-top:2px">${t(it.meta)}</div>` : ""}</td></tr>`).join("");
    const mas = s.mas ? `<tr><td></td><td style="padding:10px 0;border-top:1px solid #ECECE8;font:13px/1.4 ${FONT};color:#8A8A8E">y ${s.mas} más</td></tr>` : "";
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 22px"><tr><td colspan="2" style="padding:0 0 8px"><span style="font:700 11px/1 ${FONT};letter-spacing:.14em;text-transform:uppercase;color:#111111">${t(s.titulo)}</span>&nbsp;&nbsp;<span style="display:inline-block;font:600 11px/1 ${MONO};color:${s.tono === "tarde" ? "#D93025" : "#8A8A8E"};background:#F3F3EF;border-radius:20px;padding:4px 8px">${s.items.length + (s.mas ?? 0)}</span></td></tr>${filas}${mas}</table>`;
  }).join("");
  const boton = p.boton ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:26px 0 6px"><tr><td style="border-radius:999px;background:${tinta}"><a href="${t(p.boton.url)}" style="display:inline-block;padding:14px 24px;font:600 15px/1 ${FONT};color:#FFFFFF;text-decoration:none;border-radius:999px">${t(p.boton.texto)}&nbsp;&nbsp;→</a></td></tr></table>` : "";
  const respaldo = p.boton ? `<p style="margin:16px 0 0;font:12px/1.5 ${FONT};color:#9A9A9E">¿No abre el botón? Copia este enlace:<br><a href="${t(p.boton.url)}" style="color:#6E6E73;word-break:break-all;text-decoration:underline">${t(p.boton.url)}</a></p>` : "";
  const nota = p.nota ? `<p style="margin:16px 0 0;font:13px/1.55 ${FONT};color:#6E6E73">${t(p.nota)}</p>` : "";
  const marca = p.logo
    ? `<img src="${t(p.logo.url)}" width="${p.logo.ancho}" height="${p.logo.alto}" alt="${t(p.marca)}" style="display:block;border:0;height:${p.logo.alto}px;width:${p.logo.ancho}px">`
    : `<span style="font:700 18px/1 ${FONT};color:#111111;letter-spacing:-.02em">${t(p.marca)}</span>`;
  const semilla = [p.etiqueta, p.titulo, p.preheader, ...p.parrafos, p.cita, ...(p.datos ?? []).map((d) => d.k + d.v), ...(p.secciones ?? []).flatMap((s) => s.items.map((i) => i.texto + (i.meta ?? ""))), p.boton?.url, p.nota, p.pie, p.fecha].filter(Boolean).join("|");
  const ver = typeof p.versiculo === "function" ? p.versiculo(semilla) : p.versiculo;
  const vBib = p.versionBiblia ?? "NTV";
  const verUrl = ver ? `https://www.biblegateway.com/passage/?search=${encodeURIComponent(ver)}&version=${vBib}` : "";
  const versHtml = ver ? `<tr><td align="center" style="padding:22px 6px 0"><a href="${t(verUrl)}" style="font:600 11px/1 ${MONO};letter-spacing:.14em;text-transform:uppercase;color:#8A8A8E;text-decoration:none">${t(ver)} · ${t(vBib)}</a></td></tr>` : "";
  const firma = p.firma ? (p.firmaUrl ? `<a href="${t(p.firmaUrl)}" style="color:#6E6E73;text-decoration:none">${t(p.firma)}</a>` : t(p.firma)) : "";
  const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>${t(p.titulo)}</title></head>
<body style="margin:0;padding:0;background:#EFEFEB;-webkit-text-size-adjust:100%">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all">${t(p.preheader)}&#8199;&#65279;&#847;&#8199;&#65279;&#847;&#8199;&#65279;&#847;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#EFEFEB"><tr><td align="center" style="padding:36px 14px 40px">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">
    <tr><td style="padding:0 6px 18px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
      <td style="vertical-align:middle">${marca}</td>
      <td align="right" style="vertical-align:middle;font:600 11px/1 ${MONO};letter-spacing:.12em;color:#8A8A8E;text-transform:uppercase">${p.fecha ? t(p.fecha) + "&nbsp;&nbsp;" : ""}<span style="color:#111111;font-size:13px">✦</span></td>
    </tr></table></td></tr>
    <tr><td style="background:#FFFFFF;border:1px solid #E4E4DF;border-radius:24px;padding:38px 34px 34px">
      ${p.etiqueta ? `<div style="font:700 11px/1 ${FONT};letter-spacing:.16em;text-transform:uppercase;color:#8A8A8E;margin:0 0 14px">${t(p.etiqueta)}</div>` : ""}
      <h1 style="margin:0 0 18px;font:700 30px/1.12 ${FONT};letter-spacing:-.03em;color:#111111">${t(p.titulo)}</h1>
      ${par}${cifras}${cita}${datos}${secs}${boton}${nota}${respaldo}
    </td></tr>
    <tr><td style="padding:26px 6px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
      <td style="border-top:1px solid #D6D6D0;font-size:0;line-height:0">&nbsp;</td><td width="26" align="center" style="font:13px/1 ${FONT};color:#111111;padding:0 0 0 8px;vertical-align:middle">✦</td>
    </tr></table></td></tr>
    <tr><td style="padding:16px 6px 0;font:12px/1.6 ${FONT};color:#8A8A8E">${p.pie ? t(p.pie) : ""}${firma ? `<br><span style="color:#6E6E73">${t(p.marca)} · ${firma}</span>` : ""}</td></tr>
    ${versHtml}
  </table>
</td></tr></table></body></html>`;
  const lineasSec = (p.secciones ?? []).filter((s) => s.items.length).flatMap((s) => ["", `${s.titulo.toUpperCase()} (${s.items.length + (s.mas ?? 0)})`, ...s.items.map((i) => `· ${i.texto}${i.meta ? ` — ${i.meta}` : ""}`), ...(s.mas ? [`· y ${s.mas} más`] : [])]);
  const text = [p.etiqueta ?? "", p.titulo, "", ...p.parrafos, ...(p.cita ? ["", `«${p.cita}»`] : []), ...(p.datos ?? []).map((d) => `${d.k}: ${d.v}`), ...lineasSec,
    ...(p.boton ? ["", `${p.boton.texto}: ${p.boton.url}`] : []), ...(p.nota ? ["", p.nota] : []), "", "—", ...(p.pie ? [p.pie] : []), ...(p.firma ? [`${p.marca} · ${p.firma}`] : []), ...(ver ? ["", `${ver} · ${vBib} — ${verUrl}`] : [])].join("\n").replace(/^\n+/, "");
  return { html, text };
}
