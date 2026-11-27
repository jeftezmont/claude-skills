// passkeys.ts — entrar con passkey (WebAuthn), como «Iniciar sesión con Passkey» de isnomCMS.
// Depende de @simplewebauthn/server@13 (funciona en Workers). El navegador usa passkey-navegador.js.
//
// Flujo:
//   entrar:     opcionesEntrada() → navigator.credentials.get → verificarEntrada() → sesión
//   registrar:  opcionesRegistro(usuario) → navigator.credentials.create → verificarRegistro()
// La passkey verifica a la persona (huella, cara o PIN), así que cuenta como los dos pasos:
// no se pide el código TOTP después (igual que isnomCMS).
import {
  generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse,
} from "@simplewebauthn/server";
import type { AuthenticatorTransportFuture } from "@simplewebauthn/server";
import { AuthEnv, b64url, clearCookie, cookies, now, randomToken, sha256, setCookie, unb64url } from "./auth";

const RETO_COOKIE = "__Host-reto";
const RETO_MIN = 5;

/** Origen y RP ID salen del Origin de la petición (sameOrigin ya lo validó). */
export function rp(req: Request): { origin: string; rpID: string } {
  const origin = req.headers.get("Origin") ?? new URL(req.url).origin;
  return { origin, rpID: new URL(origin).hostname };
}

async function guardarReto(env: AuthEnv, challenge: string, userId: string | null, tipo: "entrar" | "registrar"): Promise<string> {
  const token = randomToken();
  await env.DB.prepare("DELETE FROM webauthn_challenges WHERE expires_at < ?").bind(now()).run();
  await env.DB.prepare("INSERT INTO webauthn_challenges (token_hash, challenge, user_id, kind, expires_at) VALUES (?, ?, ?, ?, ?)")
    .bind(await sha256(token), challenge, userId, tipo, now() + RETO_MIN * 60_000).run();
  return setCookie(RETO_COOKIE, token, RETO_MIN * 60);
}
async function tomarReto(env: AuthEnv, req: Request, tipo: "entrar" | "registrar"): Promise<{ challenge: string; userId: string | null } | null> {
  const token = cookies(req)[RETO_COOKIE];
  if (!token) return null;
  const h = await sha256(token);
  const row = await env.DB.prepare("SELECT challenge, user_id, kind, expires_at FROM webauthn_challenges WHERE token_hash = ?").bind(h)
    .first<{ challenge: string; user_id: string | null; kind: string; expires_at: number }>();
  await env.DB.prepare("DELETE FROM webauthn_challenges WHERE token_hash = ?").bind(h).run(); // un solo uso
  if (!row || row.kind !== tipo || row.expires_at < now()) return null;
  return { challenge: row.challenge, userId: row.user_id };
}

// ── entrar ───────────────────────────────────────────────────────────────────
export async function opcionesEntrada(env: AuthEnv, req: Request) {
  const { rpID } = rp(req);
  const options = await generateAuthenticationOptions({ rpID, userVerification: "preferred", allowCredentials: [] });
  return { options, cookie: await guardarReto(env, options.challenge, null, "entrar") };
}

/** Devuelve el id del usuario si la passkey es válida; null si no. */
export async function verificarEntrada(env: AuthEnv, req: Request, credential: any): Promise<{ userId: string; cookies: string[] } | null> {
  const reto = await tomarReto(env, req, "entrar");
  if (!reto || !credential?.id) return null;
  const pk = await env.DB.prepare("SELECT id, user_id, public_key, counter, transports FROM passkeys WHERE id = ?").bind(String(credential.id))
    .first<{ id: string; user_id: string; public_key: string; counter: number; transports: string | null }>();
  if (!pk) return null;
  const { origin, rpID } = rp(req);
  try {
    const v = await verifyAuthenticationResponse({
      response: credential, expectedChallenge: reto.challenge, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: false,
      credential: { id: pk.id, publicKey: unb64url(pk.public_key), counter: pk.counter, transports: pk.transports ? (JSON.parse(pk.transports) as AuthenticatorTransportFuture[]) : undefined },
    });
    if (!v.verified) return null;
    await env.DB.prepare("UPDATE passkeys SET counter = ?, last_used_at = ? WHERE id = ?").bind(v.authenticationInfo.newCounter, now(), pk.id).run();
    return { userId: pk.user_id, cookies: [clearCookie(RETO_COOKIE)] };
  } catch (e) {
    console.error("passkey entrar", e);
    return null;
  }
}

// ── registrar (con sesión) ───────────────────────────────────────────────────
export async function opcionesRegistro(env: AuthEnv, req: Request, user: { id: string; email: string; name: string }, rpName: string) {
  const { rpID } = rp(req);
  const { results } = await env.DB.prepare("SELECT id, transports FROM passkeys WHERE user_id = ?").bind(user.id).all<{ id: string; transports: string | null }>();
  const options = await generateRegistrationOptions({
    rpName, rpID, userName: user.email, userDisplayName: user.name, userID: new Uint8Array(new TextEncoder().encode(user.id)), attestationType: "none",
    excludeCredentials: results.map((c) => ({ id: c.id, transports: c.transports ? JSON.parse(c.transports) : undefined })),
    authenticatorSelection: { residentKey: "required", userVerification: "preferred" },
  });
  return { options, cookie: await guardarReto(env, options.challenge, user.id, "registrar") };
}

export async function verificarRegistro(env: AuthEnv, req: Request, userId: string, credential: any, etiqueta: string): Promise<boolean> {
  const reto = await tomarReto(env, req, "registrar");
  if (!reto || reto.userId !== userId) return false;
  const { origin, rpID } = rp(req);
  try {
    const v = await verifyRegistrationResponse({ response: credential, expectedChallenge: reto.challenge, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: false });
    if (!v.verified || !v.registrationInfo) return false;
    const c = v.registrationInfo.credential;
    await env.DB.prepare("INSERT INTO passkeys (id, user_id, public_key, counter, transports, label, created_at, last_used_at) VALUES (?, ?, ?, ?, ?, ?, ?, NULL)")
      .bind(c.id, userId, b64url(c.publicKey), c.counter, JSON.stringify(c.transports ?? credential?.response?.transports ?? []), etiqueta.slice(0, 60) || "Passkey", now()).run();
    return true;
  } catch (e) {
    console.error("passkey registrar", e);
    return false;
  }
}

export async function listarPasskeys(env: AuthEnv, userId: string) {
  const { results } = await env.DB.prepare("SELECT id, label, created_at, last_used_at FROM passkeys WHERE user_id = ? ORDER BY created_at").bind(userId).all();
  return results;
}
export async function borrarPasskey(env: AuthEnv, userId: string, id: string): Promise<boolean> {
  const r = await env.DB.prepare("DELETE FROM passkeys WHERE id = ? AND user_id = ?").bind(id, userId).run();
  return (r.meta.changes ?? 0) > 0;
}
