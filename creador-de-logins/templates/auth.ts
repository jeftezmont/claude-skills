// auth.ts — login al estilo isnomCMS para Cloudflare Workers + D1.
// Sin dependencias: Web Crypto para PBKDF2, SHA-256, HMAC (TOTP) y AES-GCM.
//
// Qué trae (mismo comportamiento que isnomCMS, adaptado a Workers):
//   · correo + contraseña (PBKDF2-SHA256, 100 000 iteraciones: el máximo de Workers)
//   · sesión en cookie HttpOnly con solo el hash del token en D1; «Recordarme 30 días»
//   · límite de intentos: 8 fallos en 15 min por IP o por correo
//   · Turnstile opcional (se activa si existen TURNSTILE_SITEKEY y TURNSTILE_SECRET),
//     con revisión de action, hostname y antigüedad del reto (≤ 5 min)
//   · verificación en dos pasos TOTP (RFC 6238) con códigos de recuperación de un solo uso;
//     el secreto se guarda cifrado con APP_KEY (AES-GCM), y cada paso de 30 s solo se acepta una vez
//   · protección CSRF por Origin + SameSite=Lax
//
// Uso: copia este archivo y migrations/0001_auth.sql al proyecto y llama a las funciones
// desde tu router. Ver SKILL.md para el flujo completo y las rutas sugeridas.

export interface AuthEnv {
  DB: D1Database;
  APP_KEY?: string;            // secreto base64 de 32 bytes; necesario para 2FA
  TURNSTILE_SITEKEY?: string;
  TURNSTILE_SECRET?: string;
}

export const AUTH = {
  cookie: "__Host-sesion",
  pendingCookie: "__Host-2fa",
  sessionHours: 12,            // sin «recordarme»
  rememberDays: 30,            // con «recordarme»
  pendingMinutes: 5,           // ventana para escribir el código 2FA
  maxAttempts: 8,
  windowMinutes: 15,
  pbkdf2Iterations: 100_000,
  turnstileAction: "login",
};

const enc = new TextEncoder();
export const now = () => Date.now();

// ── utilidades ───────────────────────────────────────────────────────────────
export function b64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
export function unb64url(s: string): Uint8Array<ArrayBuffer> {
  const b = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}
export function randomToken(bytes = 32): string {
  return b64url(crypto.getRandomValues(new Uint8Array(bytes)));
}
export async function sha256(text: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", enc.encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
export function cookies(req: Request): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of (req.headers.get("Cookie") ?? "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
export function setCookie(name: string, value: string, maxAgeSeconds: number | null): string {
  const age = maxAgeSeconds === null ? "" : `; Max-Age=${maxAgeSeconds}`;
  return `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; Secure; SameSite=Lax${age}`;
}
export const clearCookie = (name: string) => `${name}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
export const clientIp = (req: Request) => req.headers.get("CF-Connecting-IP") ?? "local";
export const normEmail = (e: unknown) => String(e ?? "").trim().toLowerCase();

/** CSRF: toda petición que cambia datos debe venir del mismo origen. */
export function sameOrigin(req: Request): boolean {
  if (req.method === "GET" || req.method === "HEAD") return true;
  const origin = req.headers.get("Origin");
  if (!origin) return false;
  return origin === new URL(req.url).origin;
}

// ── contraseñas ──────────────────────────────────────────────────────────────
export async function hashPassword(password: string, salt = crypto.getRandomValues(new Uint8Array(16)), iterations = AUTH.pbkdf2Iterations): Promise<string> {
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, key, 256);
  return `pbkdf2$${iterations}$${b64url(salt)}$${b64url(new Uint8Array(bits))}`;
}
export async function verifyPassword(password: string, stored: string | null | undefined): Promise<boolean> {
  const [kind, it, salt, hash] = String(stored ?? "").split("$");
  if (kind !== "pbkdf2" || !salt || !hash) {
    await hashPassword(password); // mismo tiempo de respuesta aunque el usuario no exista
    return false;
  }
  const again = await hashPassword(password, unb64url(salt), Number(it));
  return safeEqual(again, stored!);
}
export function passwordProblem(p: string): string | null {
  if (p.length < 10) return "La contraseña necesita al menos 10 caracteres.";
  if (p.length > 200) return "La contraseña es demasiado larga.";
  return null;
}

// ── límite de intentos (LoginAttempt de isnomCMS) ────────────────────────────
export async function tooManyAttempts(env: AuthEnv, ip: string, email: string): Promise<boolean> {
  const since = now() - AUTH.windowMinutes * 60_000;
  await env.DB.prepare("DELETE FROM login_attempts WHERE at < ?").bind(now() - 86_400_000).run();
  const row = await env.DB.prepare("SELECT COUNT(*) AS n FROM login_attempts WHERE success = 0 AND at >= ? AND (ip = ? OR email = ?)")
    .bind(since, ip, email).first<{ n: number }>();
  return (row?.n ?? 0) >= AUTH.maxAttempts;
}
export async function recordAttempt(env: AuthEnv, ip: string, email: string, success: boolean): Promise<void> {
  if (success) {
    await env.DB.prepare("DELETE FROM login_attempts WHERE email = ?").bind(email).run(); // solo los de esta cuenta: entrar a la tuya no limpia intentos contra otra
  } else {
    await env.DB.prepare("INSERT INTO login_attempts (ip, email, success, at) VALUES (?, ?, 0, ?)").bind(ip, email, now()).run();
  }
}

// ── Turnstile (verifyTurnstile de isnomCMS) ──────────────────────────────────
export const turnstileOn = (env: AuthEnv) => !!(env.TURNSTILE_SITEKEY && env.TURNSTILE_SECRET);
export async function verifyTurnstile(env: AuthEnv, req: Request, token: string, action = AUTH.turnstileAction): Promise<boolean> {
  if (!turnstileOn(env)) return true;
  if (!token) return false;
  const body = new FormData();
  body.append("secret", env.TURNSTILE_SECRET!);
  body.append("response", token);
  body.append("remoteip", clientIp(req));
  const r = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body });
  const d = (await r.json().catch(() => ({}))) as { success?: boolean; action?: string; hostname?: string; challenge_ts?: string };
  if (!d.success) return false;
  if (action && d.action !== action) return false;
  if (d.hostname && d.hostname !== new URL(req.url).hostname) return false;
  if (d.challenge_ts && Math.abs(now() - Date.parse(d.challenge_ts)) > 300_000) return false;
  return true;
}

// ── sesiones ─────────────────────────────────────────────────────────────────
export interface Session { userId: string; tokenHash: string; remember: boolean }

export async function startSession(env: AuthEnv, req: Request, userId: string, remember: boolean): Promise<string> {
  const token = randomToken();
  const ttl = remember ? AUTH.rememberDays * 86_400_000 : AUTH.sessionHours * 3_600_000;
  await env.DB.prepare("INSERT INTO sessions (token_hash, user_id, created_at, expires_at, remember, pending_2fa, ip, user_agent) VALUES (?, ?, ?, ?, ?, 0, ?, ?)")
    .bind(await sha256(token), userId, now(), now() + ttl, remember ? 1 : 0, clientIp(req), (req.headers.get("User-Agent") ?? "").slice(0, 120)).run();
  return setCookie(AUTH.cookie, token, remember ? AUTH.rememberDays * 86_400 : null);
}

export async function getSession(env: AuthEnv, req: Request): Promise<Session | null> {
  const token = cookies(req)[AUTH.cookie];
  if (!token) return null;
  const h = await sha256(token);
  const row = await env.DB.prepare("SELECT user_id, expires_at, remember FROM sessions WHERE token_hash = ? AND pending_2fa = 0")
    .bind(h).first<{ user_id: string; expires_at: number; remember: number }>();
  if (!row || row.expires_at < now()) return null;
  return { userId: row.user_id, tokenHash: h, remember: !!row.remember };
}

export async function endSession(env: AuthEnv, req: Request): Promise<string[]> {
  const c = cookies(req);
  for (const t of [c[AUTH.cookie], c[AUTH.pendingCookie]]) {
    if (t) await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(await sha256(t)).run();
  }
  await env.DB.prepare("DELETE FROM sessions WHERE expires_at < ?").bind(now()).run();
  return [clearCookie(AUTH.cookie), clearCookie(AUTH.pendingCookie)];
}

export async function endAllSessions(env: AuthEnv, userId: string): Promise<void> {
  await env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(userId).run();
}

// ── 2FA pendiente (beginTwoFactor de isnomCMS) ───────────────────────────────
export async function beginTwoFactor(env: AuthEnv, req: Request, userId: string, remember: boolean): Promise<string> {
  const token = randomToken();
  await env.DB.prepare("INSERT INTO sessions (token_hash, user_id, created_at, expires_at, remember, pending_2fa, ip, user_agent) VALUES (?, ?, ?, ?, ?, 1, ?, '')")
    .bind(await sha256(token), userId, now(), now() + AUTH.pendingMinutes * 60_000, remember ? 1 : 0, clientIp(req)).run();
  return setCookie(AUTH.pendingCookie, token, AUTH.pendingMinutes * 60);
}
export async function pendingTwoFactor(env: AuthEnv, req: Request): Promise<{ userId: string; remember: boolean; tokenHash: string } | null> {
  const token = cookies(req)[AUTH.pendingCookie];
  if (!token) return null;
  const h = await sha256(token);
  const row = await env.DB.prepare("SELECT user_id, expires_at, remember FROM sessions WHERE token_hash = ? AND pending_2fa = 1")
    .bind(h).first<{ user_id: string; expires_at: number; remember: number }>();
  if (!row || row.expires_at < now()) return null;
  return { userId: row.user_id, remember: !!row.remember, tokenHash: h };
}

// ── TOTP (RFC 6238) y secreto cifrado ────────────────────────────────────────
const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export function base32(bytes: Uint8Array): string {
  let bits = 0, value = 0, out = "";
  for (const b of bytes) {
    value = (value << 8) | b; bits += 8;
    while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}
export function unbase32(s: string): Uint8Array<ArrayBuffer> {
  const clean = s.toUpperCase().replace(/[^A-Z2-7]/g, "");
  let bits = 0, value = 0; const out: number[] = [];
  for (const ch of clean) {
    value = (value << 5) | B32.indexOf(ch); bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return new Uint8Array(out);
}
async function hotp(secret: Uint8Array, counter: number): Promise<string> {
  const buf = new ArrayBuffer(8); const view = new DataView(buf);
  view.setUint32(0, Math.floor(counter / 2 ** 32)); view.setUint32(4, counter >>> 0);
  const key = await crypto.subtle.importKey("raw", secret, { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, buf));
  const o = mac[19] & 15;
  const code = ((mac[o] & 127) << 24) | (mac[o + 1] << 16) | (mac[o + 2] << 8) | mac[o + 3];
  return String(code % 1_000_000).padStart(6, "0");
}
/** Devuelve el paso aceptado (para no reutilizarlo) o null. Ventana de ±1 paso (30 s). */
export async function totpVerify(secretB32: string, code: string, at = now()): Promise<number | null> {
  const c = code.replace(/\s/g, "");
  if (!/^\d{6}$/.test(c)) return null;
  const step = Math.floor(at / 30_000); const secret = unbase32(secretB32);
  for (const d of [0, -1, 1]) if (safeEqual(await hotp(secret, step + d), c)) return step + d;
  return null;
}
export const newTotpSecret = () => base32(crypto.getRandomValues(new Uint8Array(20)));
export const otpauthUrl = (issuer: string, account: string, secret: string) =>
  `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(account)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;

async function aesKey(env: AuthEnv): Promise<CryptoKey> {
  if (!env.APP_KEY) throw new Error("Falta APP_KEY para cifrar el secreto de 2FA.");
  return crypto.subtle.importKey("raw", unb64url(env.APP_KEY.replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_")), "AES-GCM", false, ["encrypt", "decrypt"]);
}
export async function sealSecret(env: AuthEnv, plain: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await aesKey(env), enc.encode(plain)));
  return `v1.${b64url(iv)}.${b64url(ct)}`;
}
export async function openSecret(env: AuthEnv, sealed: string): Promise<string> {
  const [, iv, ct] = sealed.split(".");
  const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64url(iv) }, await aesKey(env), unb64url(ct));
  return new TextDecoder().decode(pt);
}

/** Acepta un código TOTP o uno de recuperación. Marca el paso o el código como usado. */
export async function checkSecondFactor(env: AuthEnv, userId: string, input: string): Promise<boolean> {
  const u = await env.DB.prepare("SELECT totp_secret, totp_last_step FROM users WHERE id = ? AND totp_enabled_at IS NOT NULL")
    .bind(userId).first<{ totp_secret: string; totp_last_step: number | null }>();
  if (!u) return false;
  const step = await totpVerify(await openSecret(env, u.totp_secret), input);
  if (step !== null) {
    if (u.totp_last_step !== null && step <= u.totp_last_step) return false; // ya usado
    await env.DB.prepare("UPDATE users SET totp_last_step = ? WHERE id = ?").bind(step, userId).run();
    return true;
  }
  const code = input.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (code.length !== 10) return false;
  const r = await env.DB.prepare("UPDATE recovery_codes SET used_at = ? WHERE user_id = ? AND code_hash = ? AND used_at IS NULL")
    .bind(now(), userId, await sha256(code)).run();
  return (r.meta.changes ?? 0) > 0;
}
export async function newRecoveryCodes(env: AuthEnv, userId: string): Promise<string[]> {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const codes = Array.from({ length: 8 }, () => {
    const b = crypto.getRandomValues(new Uint8Array(10));
    return [...b].map((x) => alphabet[x % alphabet.length]).join("");
  });
  await env.DB.prepare("DELETE FROM recovery_codes WHERE user_id = ?").bind(userId).run();
  for (const c of codes) {
    await env.DB.prepare("INSERT INTO recovery_codes (user_id, code_hash, used_at) VALUES (?, ?, NULL)").bind(userId, await sha256(c)).run();
  }
  return codes.map((c) => c.slice(0, 5) + "-" + c.slice(5));
}

// ── flujo completo de entrada (AuthController::login de isnomCMS) ────────────
export type LoginResult =
  | { ok: true; cookies: string[]; userId: string }
  | { ok: false; status: number; error: string; twoFactor?: boolean; cookies?: string[] };

export async function login(env: AuthEnv, req: Request, body: { email?: string; password?: string; remember?: boolean; turnstile?: string }): Promise<LoginResult> {
  const email = normEmail(body.email);
  const ip = clientIp(req);
  if (await tooManyAttempts(env, ip, email)) return { ok: false, status: 429, error: "Demasiados intentos. Intenta de nuevo en unos minutos." };
  if (!(await verifyTurnstile(env, req, String(body.turnstile ?? "")))) {
    await recordAttempt(env, ip, email, false);
    return { ok: false, status: 400, error: "No pudimos validar el CAPTCHA. Intenta de nuevo." };
  }
  const user = await env.DB.prepare("SELECT id, password_hash, totp_enabled_at FROM users WHERE email = ?")
    .bind(email).first<{ id: string; password_hash: string; totp_enabled_at: number | null }>();
  const good = await verifyPassword(String(body.password ?? ""), user?.password_hash);
  await recordAttempt(env, ip, email, good);
  if (!user || !good) return { ok: false, status: 401, error: "Correo o contraseña incorrectos." };
  if (user.totp_enabled_at) {
    return { ok: false, status: 202, error: "Escribe el código de tu app de autenticación.", twoFactor: true, cookies: [await beginTwoFactor(env, req, user.id, !!body.remember)] };
  }
  return { ok: true, userId: user.id, cookies: [await startSession(env, req, user.id, !!body.remember)] };
}

export async function completeTwoFactor(env: AuthEnv, req: Request, code: string): Promise<LoginResult> {
  const p = await pendingTwoFactor(env, req);
  if (!p) return { ok: false, status: 401, error: "La verificación expiró. Vuelve a entrar." };
  const ip = clientIp(req);
  if (await tooManyAttempts(env, ip, "2fa:" + p.userId)) return { ok: false, status: 429, error: "Demasiados intentos. Intenta de nuevo en unos minutos." };
  const ok = await checkSecondFactor(env, p.userId, code);
  await recordAttempt(env, ip, "2fa:" + p.userId, ok);
  if (!ok) return { ok: false, status: 401, error: "Código incorrecto o ya utilizado." };
  await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(p.tokenHash).run();
  return { ok: true, userId: p.userId, cookies: [await startSession(env, req, p.userId, p.remember), clearCookie(AUTH.pendingCookie)] };
}
