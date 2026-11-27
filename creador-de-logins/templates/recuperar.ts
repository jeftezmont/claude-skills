// recuperar.ts — «¿Olvidaste tu contraseña?» por correo (creador-de-logins).
// Enlace de 1 hora y un solo uso; solo se guarda el hash del token. Misma respuesta exista o no la cuenta.
import { AuthEnv, clientIp, endAllSessions, hashPassword, normEmail, now, passwordProblem, randomToken, recordAttempt, sha256, tooManyAttempts, verifyTurnstile } from "./auth";
import { CorreoEnv, Plantilla, correoActivo, enviar, plantilla } from "./correo";

export interface RecuperarEnv extends AuthEnv, CorreoEnv {}
const HORA = 3_600_000;
export const RESPUESTA_NEUTRA = "Si hay una cuenta con ese correo, te mandamos un enlace para elegir una contraseña nueva. Revisa tu bandeja (y spam).";

/** Pide el enlace. `base` es el origen de la app (https://app.ejemplo.com); `marca` va en el correo. */
export async function pedirEnlace(env: RecuperarEnv, req: Request, b: { email?: string; turnstile?: string }, base: string, marca: string, logo?: Plantilla["logo"]): Promise<{ status: number; body: Record<string, unknown> }> {
  if (!correoActivo(env)) return { status: 503, body: { ok: false, error: "El correo todavía no está configurado. Pide ayuda a quien administra." } };
  const email = normEmail(b.email); const ip = clientIp(req);
  if (await tooManyAttempts(env, ip, "rec:" + email)) return { status: 429, body: { ok: false, error: "Demasiados intentos. Intenta de nuevo en unos minutos." } };
  if (!(await verifyTurnstile(env, req, String(b.turnstile ?? "")))) return { status: 400, body: { ok: false, error: "No pudimos validar el CAPTCHA. Intenta de nuevo." } };
  await recordAttempt(env, ip, "rec:" + email, false); // cuenta como intento para limitar el envío de correos
  const u = await env.DB.prepare("SELECT id, name FROM users WHERE email = ?").bind(email).first<{ id: string; name: string }>();
  if (u) {
    const token = randomToken(24);
    await env.DB.prepare("DELETE FROM password_resets WHERE user_id = ? OR expires_at < ?").bind(u.id, now()).run();
    await env.DB.prepare("INSERT INTO password_resets (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)").bind(await sha256(token), u.id, now(), now() + HORA).run();
    const url = new URL(`/entrar?restablecer=${token}`, base).toString();
    const m = plantilla({
      marca, logo, preheader: "Elige una contraseña nueva. El enlace dura una hora.", titulo: "Elige una contraseña nueva",
      parrafos: [`Hola, ${u.name.split(/\s+/)[0]}.`, `Alguien pidió cambiar la contraseña de tu cuenta de ${marca}. Si fuiste tú, usa este botón. El enlace sirve una vez y caduca en una hora.`],
      boton: { texto: "Elegir contraseña nueva", url }, nota: "Si no lo pediste, ignora este correo: tu contraseña sigue igual.",
      pie: `${marca} · Este correo se envió a ${email}.`,
    });
    await enviar(env, { to: email, subject: `Tu contraseña de ${marca}`, html: m.html, text: m.text, idempotencia: "reset-" + (await sha256(token)).slice(0, 32), tags: { tipo: "recuperar" } });
  }
  return { status: 200, body: { ok: true, message: RESPUESTA_NEUTRA } };
}

export async function revisarEnlace(env: RecuperarEnv, token: string): Promise<{ ok: boolean; email?: string; error?: string }> {
  const r = await env.DB.prepare("SELECT u.email FROM password_resets p JOIN users u ON u.id = p.user_id WHERE p.token_hash = ? AND p.used_at IS NULL AND p.expires_at > ?")
    .bind(await sha256(token), now()).first<{ email: string }>();
  return r ? { ok: true, email: r.email } : { ok: false, error: "Este enlace ya se usó o caducó. Pide uno nuevo." };
}

/** Cambia la contraseña, cierra todas las sesiones y avisa por correo. Devuelve el usuario y si tiene 2FA. */
export async function usarEnlace(env: RecuperarEnv, token: string, password: string, marca: string, logo?: Plantilla["logo"]): Promise<{ ok: boolean; userId?: string; twoFactor?: boolean; error?: string; status: number }> {
  const weak = passwordProblem(password); if (weak) return { ok: false, error: weak, status: 400 };
  const th = await sha256(token);
  const claim = await env.DB.prepare("UPDATE password_resets SET used_at = ? WHERE token_hash = ? AND used_at IS NULL AND expires_at > ?").bind(now(), th, now()).run();
  if (!claim.meta.changes) return { ok: false, error: "Este enlace ya se usó o caducó. Pide uno nuevo.", status: 404 };
  const u = await env.DB.prepare("SELECT u.id, u.email, u.name, u.totp_enabled_at FROM password_resets p JOIN users u ON u.id = p.user_id WHERE p.token_hash = ?").bind(th)
    .first<{ id: string; email: string; name: string; totp_enabled_at: number | null }>();
  if (!u) return { ok: false, error: "La cuenta ya no existe.", status: 404 };
  await env.DB.prepare("UPDATE users SET password_hash = ? WHERE id = ?").bind(await hashPassword(password), u.id).run();
  await endAllSessions(env, u.id);
  await env.DB.prepare("DELETE FROM login_attempts WHERE email = ?").bind(u.email).run();
  const m = plantilla({
    marca, logo, preheader: "Tu contraseña cambió.", titulo: "Tu contraseña cambió",
    parrafos: [`Hola, ${u.name.split(/\s+/)[0]}.`, `La contraseña de tu cuenta de ${marca} se cambió y cerramos tus sesiones abiertas.`],
    nota: "Si no fuiste tú, responde a este correo de inmediato.", pie: `${marca} · Este correo se envió a ${u.email}.`,
  });
  await enviar(env, { to: u.email, subject: `Tu contraseña de ${marca} cambió`, html: m.html, text: m.text, tags: { tipo: "aviso-contrasena" } });
  return { ok: true, userId: u.id, twoFactor: !!u.totp_enabled_at, status: 200 };
}
