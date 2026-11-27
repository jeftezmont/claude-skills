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

export interface Plantilla {
  marca: string;            // «Polaris»
  preheader: string;        // texto de vista previa en la bandeja
  titulo: string;
  parrafos: string[];       // texto plano; se escapa
  boton?: { texto: string; url: string };
  nota?: string;            // letra chica bajo el botón
  pie?: string;             // «Recibiste este correo porque…»
  acento?: string;          // color del botón
  logo?: { url: string; ancho: number; alto: number }; // PNG absoluto (Gmail no muestra SVG); si falta, va el nombre
}

/** HTML de tablas con estilos en línea (funciona en Gmail, Apple Mail y Outlook) + versión texto. */
export function plantilla(p: Plantilla): { html: string; text: string } {
  const acento = p.acento ?? "#0066CC";
  const font = "-apple-system,BlinkMacSystemFont,'SF Pro Text','Helvetica Neue',Helvetica,Arial,sans-serif";
  const ps = p.parrafos.map((t) => `<p style="margin:0 0 14px;font:15px/1.5 ${font};color:#1D1D1F">${esc(t)}</p>`).join("");
  const boton = p.boton
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:22px 0 8px"><tr><td style="border-radius:980px;background:${acento}"><a href="${esc(p.boton.url)}" style="display:inline-block;padding:12px 22px;font:600 15px/1 ${font};color:#FFFFFF;text-decoration:none;border-radius:980px">${esc(p.boton.texto)}</a></td></tr></table>
       <p style="margin:0 0 6px;font:12px/1.5 ${font};color:#6E6E73">Si el botón no funciona, copia este enlace:<br><a href="${esc(p.boton.url)}" style="color:${acento};word-break:break-all">${esc(p.boton.url)}</a></p>`
    : "";
  const nota = p.nota ? `<p style="margin:14px 0 0;font:13px/1.5 ${font};color:#6E6E73">${esc(p.nota)}</p>` : "";
  const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(p.titulo)}</title></head>
<body style="margin:0;padding:0;background:#F5F5F7">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(p.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F5F5F7"><tr><td align="center" style="padding:32px 16px">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px">
    <tr><td style="padding:0 4px 16px">${p.logo
      ? `<img src="${esc(p.logo.url)}" width="${p.logo.ancho}" height="${p.logo.alto}" alt="${esc(p.marca)}" style="display:block;border:0;height:${p.logo.alto}px;width:${p.logo.ancho}px">`
      : `<span style="font:600 18px/1 ${font};color:#1D1D1F">${esc(p.marca)}</span>`}</td></tr>
    <tr><td style="background:#FFFFFF;border-radius:18px;padding:30px 28px">
      <h1 style="margin:0 0 16px;font:600 22px/1.25 ${font};color:#1D1D1F;letter-spacing:-.01em">${esc(p.titulo)}</h1>
      ${ps}${boton}${nota}
    </td></tr>
    <tr><td style="padding:16px 8px 0;font:12px/1.5 ${font};color:#86868B;text-align:center">${esc(p.pie ?? "")}</td></tr>
  </table>
</td></tr></table></body></html>`;
  const text = [p.titulo, "", ...p.parrafos, ...(p.boton ? ["", `${p.boton.texto}: ${p.boton.url}`] : []), ...(p.nota ? ["", p.nota] : []), ...(p.pie ? ["", "—", p.pie] : [])].join("\n");
  return { html, text };
}
