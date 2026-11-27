// rutas.ts — rutas /api/auth/* de ejemplo para el creador-de-logins.
// Pégalas en el router del proyecto. Ajusta `afterSignup` y `inviteInfo` a tu modelo (espacios, roles…).
import {
  AUTH, AuthEnv, clientIp, completeTwoFactor, endAllSessions, endSession, getSession, hashPassword, login,
  newRecoveryCodes, newTotpSecret, normEmail, now, otpauthUrl, passwordProblem, randomToken, recordAttempt,
  sameOrigin, sealSecret, openSecret, sha256, startSession, tooManyAttempts, totpVerify, turnstileOn, verifyTurnstile,
  checkSecondFactor,
} from "./auth";
import { CorreoEnv, correoActivo } from "./correo";
import { pedirEnlace, revisarEnlace, usarEnlace } from "./recuperar";
import { borrarPasskey, listarPasskeys, opcionesEntrada, opcionesRegistro, verificarEntrada, verificarRegistro } from "./passkeys";

export interface Env extends AuthEnv, CorreoEnv { SIGNUP_OPEN?: string; APP_NAME?: string }

const json = (data: unknown, status = 200, cookies: string[] = []) => {
  const h = new Headers({ "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  for (const c of cookies) h.append("Set-Cookie", c);
  return new Response(JSON.stringify(data), { status, headers: h });
};
const body = async (req: Request) => (await req.json().catch(() => ({}))) as Record<string, any>;

export async function authRoutes(req: Request, env: Env, path: string): Promise<Response | null> {
  if (!path.startsWith("/api/auth/")) return null;
  if (!sameOrigin(req)) return json({ error: "Origen no permitido." }, 403);
  const m = req.method;

  if (path === "/api/auth/config" && m === "GET") {
    const s = await getSession(env, req);
    return json({ signedIn: !!s, signup: env.SIGNUP_OPEN === "1", email: correoActivo(env), passkeys: true, turnstileSitekey: turnstileOn(env) ? env.TURNSTILE_SITEKEY : null, turnstileAction: AUTH.turnstileAction });
  }

  if (path === "/api/auth/login" && m === "POST") {
    const r = await login(env, req, await body(req));
    if (r.ok) return json({ ok: true, redirect: "/" }, 200, r.cookies);
    return json({ ok: false, error: r.error, twoFactor: !!r.twoFactor }, r.status, r.cookies ?? []);
  }

  if (path === "/api/auth/2fa" && m === "POST") {
    const r = await completeTwoFactor(env, req, String((await body(req)).code ?? ""));
    return r.ok ? json({ ok: true, redirect: "/" }, 200, r.cookies) : json({ ok: false, error: r.error }, r.status);
  }

  if (path === "/api/auth/salir" && m === "POST") return json({ ok: true }, 200, await endSession(env, req));

  // ── olvidé mi contraseña (requiere RESEND_API_KEY y FROM_EMAIL) ──
  const marca = env.APP_NAME ?? "App";
  if (path === "/api/auth/recuperar" && m === "POST") {
    const r = await pedirEnlace(env, req, await body(req), req.headers.get("Origin") ?? new URL(req.url).origin, marca);
    return json(r.body, r.status);
  }
  if (path === "/api/auth/restablecer" && m === "GET") { const r = await revisarEnlace(env, new URL(req.url).searchParams.get("token") ?? ""); return json(r, r.ok ? 200 : 404); }
  if (path === "/api/auth/restablecer" && m === "POST") {
    const b = await body(req); const r = await usarEnlace(env, String(b.token ?? ""), String(b.password ?? ""), marca);
    if (!r.ok) return json({ error: r.error }, r.status);
    if (r.twoFactor) return json({ ok: true, redirect: "/entrar", message: "Listo. Entra con tu contraseña nueva y tu código." });
    return json({ ok: true, redirect: "/" }, 200, [await startSession(env, req, r.userId!, false)]);
  }

  // ── passkeys: entrar ──
  if (path === "/api/auth/passkey/opciones-entrada" && m === "POST") { const { options, cookie } = await opcionesEntrada(env, req); return json({ ok: true, options }, 200, [cookie]); }
  if (path === "/api/auth/passkey/entrar" && m === "POST") {
    const ip = clientIp(req);
    if (await tooManyAttempts(env, ip, "passkey:" + ip)) return json({ error: "Demasiados intentos. Intenta de nuevo en unos minutos." }, 429);
    const v = await verificarEntrada(env, req, (await body(req)).credential);
    await recordAttempt(env, ip, "passkey:" + ip, !!v);
    if (!v) return json({ error: "No se pudo validar la passkey." }, 401);
    return json({ ok: true, redirect: "/" }, 200, [...v.cookies, await startSession(env, req, v.userId, true)]);
  }

  if (path === "/api/auth/registro" && m === "POST") {
    if (env.SIGNUP_OPEN !== "1") return json({ error: "El registro está cerrado." }, 403);
    const b = await body(req); const email = normEmail(b.email); const ip = clientIp(req);
    if (await tooManyAttempts(env, ip, email)) return json({ error: "Demasiados intentos. Intenta de nuevo en unos minutos." }, 429);
    if (!(await verifyTurnstile(env, req, String(b.turnstile ?? "")))) { await recordAttempt(env, ip, email, false); return json({ error: "No pudimos validar el CAPTCHA. Intenta de nuevo." }, 400); }
    const name = String(b.name ?? "").trim().slice(0, 80);
    if (!name || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ error: "Revisa tu nombre y tu correo." }, 400);
    const weak = passwordProblem(String(b.password ?? "")); if (weak) return json({ error: weak }, 400);
    const exists = await env.DB.prepare("SELECT 1 FROM users WHERE email = ?").bind(email).first();
    if (exists) { await recordAttempt(env, ip, email, false); return json({ error: "Ya hay una cuenta con ese correo. Entra con tu contraseña." }, 409); }
    const id = "u_" + randomToken(9);
    await env.DB.prepare("INSERT INTO users (id, email, name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)")
      .bind(id, email, name, await hashPassword(String(b.password)), now()).run();
    // afterSignup(env, id, b) — crea aquí el espacio, el rol de administrador, etc.
    return json({ ok: true, redirect: "/" }, 200, [await startSession(env, req, id, false)]);
  }

  // ── 2FA desde ajustes (requiere sesión) ──
  const s = await getSession(env, req);
  if (!s) return json({ error: "Inicia sesión." }, 401);

  if (path === "/api/auth/2fa/iniciar" && m === "POST") {
    const u = await env.DB.prepare("SELECT email, totp_enabled_at FROM users WHERE id = ?").bind(s.userId).first<{ email: string; totp_enabled_at: number | null }>();
    if (!u || u.totp_enabled_at) return json({ error: "La verificación en dos pasos ya está activa." }, 409);
    const secret = newTotpSecret();
    await env.DB.prepare("UPDATE users SET totp_secret = ? WHERE id = ?").bind(await sealSecret(env, secret), s.userId).run();
    return json({ ok: true, secret, otpauth: otpauthUrl(env.APP_NAME ?? "App", u.email, secret) });
  }
  if (path === "/api/auth/2fa/activar" && m === "POST") {
    const u = await env.DB.prepare("SELECT totp_secret FROM users WHERE id = ? AND totp_enabled_at IS NULL").bind(s.userId).first<{ totp_secret: string | null }>();
    if (!u?.totp_secret) return json({ error: "Primero genera el código QR." }, 400);
    const step = await totpVerify(await openSecret(env, u.totp_secret), String((await body(req)).code ?? ""));
    if (step === null) return json({ error: "Código incorrecto. Revisa la hora de tu teléfono." }, 400);
    await env.DB.prepare("UPDATE users SET totp_enabled_at = ?, totp_last_step = ? WHERE id = ?").bind(now(), step, s.userId).run();
    const recoveryCodes = await newRecoveryCodes(env, s.userId);
    await env.DB.prepare("DELETE FROM sessions WHERE user_id = ? AND token_hash != ?").bind(s.userId, s.tokenHash).run();
    return json({ ok: true, recoveryCodes });
  }
  if (path === "/api/auth/2fa/desactivar" && m === "POST") {
    if (!(await checkSecondFactor(env, s.userId, String((await body(req)).code ?? "")))) return json({ error: "Código incorrecto o ya utilizado." }, 400);
    await env.DB.prepare("UPDATE users SET totp_secret = NULL, totp_enabled_at = NULL, totp_last_step = NULL WHERE id = ?").bind(s.userId).run();
    await env.DB.prepare("DELETE FROM recovery_codes WHERE user_id = ?").bind(s.userId).run();
    return json({ ok: true });
  }
  // ── passkeys: administrar (con sesión) ──
  if (path === "/api/auth/passkey/opciones-registro" && m === "POST") {
    const u = await env.DB.prepare("SELECT id, email, name FROM users WHERE id = ?").bind(s.userId).first<{ id: string; email: string; name: string }>();
    const { options, cookie } = await opcionesRegistro(env, req, u!, env.APP_NAME ?? "App");
    return json({ ok: true, options }, 200, [cookie]);
  }
  if (path === "/api/auth/passkey/registrar" && m === "POST") {
    const b = await body(req);
    return (await verificarRegistro(env, req, s.userId, b.credential, String(b.label ?? ""))) ? json({ ok: true }) : json({ error: "No se pudo registrar la passkey." }, 400);
  }
  if (path === "/api/auth/passkeys" && m === "GET") return json({ ok: true, passkeys: await listarPasskeys(env, s.userId) });
  if (path === "/api/auth/passkey/borrar" && m === "POST") return (await borrarPasskey(env, s.userId, String((await body(req)).id ?? ""))) ? json({ ok: true }) : json({ error: "No encontrada." }, 404);
  if (path === "/api/auth/salir-de-todo" && m === "POST") {
    await endAllSessions(env, s.userId);
    return json({ ok: true }, 200, await endSession(env, req));
  }
  return json({ error: "No encontrado." }, 404);
}

// Invitaciones: guarda sha256(token) con correo, rol y caducidad; el enlace es /entrar?invitacion=<token>.
export async function newInviteToken(): Promise<{ token: string; hash: string }> {
  const token = randomToken(24);
  return { token, hash: await sha256(token) };
}
