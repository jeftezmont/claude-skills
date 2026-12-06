#!/usr/bin/env node
// revision-testflight.mjs — después de subir un build: espera a que App Store Connect lo procese, le pone las notas
// («Qué hay de nuevo»), lo asigna a un grupo de TestFlight y lo manda a la revisión beta. Nunca a la App Store.
//
//   ASC_KEY_ID=… ASC_ISSUER_ID=… node revision-testflight.mjs --bundle org.ejemplo.app --grupo AMIGOS --build 15 --notas "Qué hay de nuevo"
//
// Opciones:
//   --bundle    bundle id de la app (obligatorio)
//   --build     número de build (CFBundleVersion) (obligatorio)
//   --grupo     nombre del grupo de TestFlight (por omisión: AMIGOS)
//   --notas     texto de «Qué hay de nuevo» (se pone en todas las localizaciones del build)
//   --plataformas  cuántos builds esperar con ese número (por omisión 2: iOS y Mac; usa 1 si solo subiste uno)
//   --sin-revision  asigna al grupo pero no lo manda a revisión (grupos internos no la necesitan)
//   --revisar   solo muestra en qué estado está, sin cambiar nada
//
// Credenciales (nunca se escriben en un repo ni se imprimen): ASC_KEY_ID y ASC_ISSUER_ID del entorno o de
// ~/.appstoreconnect/env, y la clave en ~/.appstoreconnect/private_keys/AuthKey_<ASC_KEY_ID>.p8 (o ASC_KEY_PATH).
// Es una clave de equipo: sirve para todas las apps de la cuenta.
// La clave necesita rol App Manager o Admin.
import { createPrivateKey, createSign } from "node:crypto";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? d : (process.argv[i + 1] ?? ""); };
const flag = (n) => process.argv.includes(`--${n}`);
const bundle = arg("bundle"), build = arg("build"), grupoNombre = arg("grupo", "AMIGOS"), notas = arg("notas");
const plataformas = Number(arg("plataformas", "2")), soloRevisar = flag("revisar"), sinRevision = flag("sin-revision");
if (!bundle || !build) { console.error("Uso: node revision-testflight.mjs --bundle <bundle id> --build <número> [--grupo AMIGOS] [--notas \"…\"]"); process.exit(2); }

// Si no vienen en el entorno, se leen de ~/.appstoreconnect/env (líneas «export ASC_KEY_ID=…»), junto a la clave.
try {
  for (const l of readFileSync(`${homedir()}/.appstoreconnect/env`, "utf8").split("\n")) {
    const m = l.match(/^\s*(?:export\s+)?(ASC_KEY_ID|ASC_ISSUER_ID|ASC_KEY_PATH)=["']?([^"'\s]+)["']?/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
} catch {}
const kid = process.env.ASC_KEY_ID, iss = process.env.ASC_ISSUER_ID;
if (!kid || !iss) { console.error("Faltan ASC_KEY_ID y ASC_ISSUER_ID: ponlos en el entorno o en ~/.appstoreconnect/env. El Issuer ID está en App Store Connect › Usuarios y acceso › Integraciones › API de App Store Connect."); process.exit(2); }
const llave = createPrivateKey(readFileSync(process.env.ASC_KEY_PATH || `${homedir()}/.appstoreconnect/private_keys/AuthKey_${kid}.p8`));

function token() {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const t = Math.floor(Date.now() / 1000);
  const cuerpo = `${b64({ alg: "ES256", kid, typ: "JWT" })}.${b64({ iss, iat: t, exp: t + 900, aud: "appstoreconnect-v1" })}`;
  return `${cuerpo}.${createSign("SHA256").update(cuerpo).sign({ key: llave, dsaEncoding: "ieee-p1363" }).toString("base64url")}`;
}
async function asc(metodo, ruta, datos) {
  const r = await fetch("https://api.appstoreconnect.apple.com" + ruta, {
    method: metodo, headers: { Authorization: `Bearer ${token()}`, "Content-Type": "application/json" }, body: datos ? JSON.stringify(datos) : undefined,
  });
  const txt = await r.text(); const j = txt ? JSON.parse(txt) : null;
  return { st: r.status, j, error: j?.errors?.map((e) => e.detail || e.title).join(" · ") };
}
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

// App y grupo por nombre: así no hay ids escritos en ningún lado.
const ra = await asc("GET", `/v1/apps?filter[bundleId]=${encodeURIComponent(bundle)}&fields[apps]=name`);
if (ra.st === 401) { console.error("Apple respondió 401: el Issuer ID o el Key ID no son correctos. Revisa ~/.appstoreconnect/env (el Issuer ID está en App Store Connect › Usuarios y acceso › Integraciones › API de App Store Connect)."); process.exit(1); }
if (ra.st === 403) { console.error("Apple respondió 403: la clave no tiene permiso (necesita rol App Manager o Admin)."); process.exit(1); }
const app = ra.j?.data?.[0];
if (!app) { console.error(`No encuentro la app ${bundle} (¿la clave tiene acceso?).`); process.exit(1); }
const grupos = (await asc("GET", `/v1/apps/${app.id}/betaGroups?limit=200&fields[betaGroups]=name,isInternalGroup`)).j?.data ?? [];
const grupo = grupos.find((g) => g.attributes.name.toLowerCase() === grupoNombre.toLowerCase());
if (!grupo) { console.error(`No hay un grupo «${grupoNombre}». Grupos: ${grupos.map((g) => g.attributes.name).join(", ")}`); process.exit(1); }
console.log(`${app.attributes.name} · build ${build} · grupo ${grupo.attributes.name}${grupo.attributes.isInternalGroup ? " (interno)" : ""}`);

const ruta = `/v1/builds?filter[app]=${app.id}&filter[version]=${encodeURIComponent(build)}&limit=10&include=preReleaseVersion,betaBuildLocalizations,buildBetaDetail&fields[builds]=processingState,preReleaseVersion,betaBuildLocalizations,buildBetaDetail&fields[preReleaseVersions]=platform&fields[buildBetaDetails]=externalBuildState`;
let res;
for (let i = 0; ; i++) {
  res = (await asc("GET", ruta)).j;
  const bs = res?.data ?? [];
  const listos = bs.length >= plataformas && bs.every((b) => b.attributes.processingState !== "PROCESSING");
  if (listos || soloRevisar) break;
  if (i >= 60) { console.error(`Pasaron 30 minutos y App Store Connect sigue procesando (${bs.length} de ${plataformas} builds).`); process.exit(1); }
  if (i === 0) console.log(`Esperando a que App Store Connect procese el build (${bs.length} de ${plataformas})…`);
  await espera(30_000);
}
const inc = new Map((res.included ?? []).map((x) => [`${x.type}/${x.id}`, x.attributes]));
const builds = res.data.map((b) => ({
  id: b.id, estado: b.attributes.processingState,
  plataforma: inc.get(`preReleaseVersions/${b.relationships.preReleaseVersion.data.id}`)?.platform ?? "?",
  externo: inc.get(`buildBetaDetails/${b.relationships.buildBetaDetail?.data?.id}`)?.externalBuildState ?? "?",
  locs: b.relationships.betaBuildLocalizations?.data ?? [],
}));
for (const b of builds) console.log(`  ${b.plataforma.padEnd(8)} ${b.estado.padEnd(10)} revisión: ${b.externo}`);
if (soloRevisar) process.exit(0);

const validos = builds.filter((b) => b.estado === "VALID");
if (!validos.length) { console.error("Ningún build quedó VALID; revisa el correo de App Store Connect."); process.exit(1); }

if (notas) for (const b of validos) for (const l of b.locs) {
  const r = await asc("PATCH", `/v1/betaBuildLocalizations/${l.id}`, { data: { type: "betaBuildLocalizations", id: l.id, attributes: { whatsNew: notas } } });
  console.log(`  notas ${b.plataforma}: ${r.st === 200 ? "listas" : r.error}`);
}

const a = await asc("POST", `/v1/betaGroups/${grupo.id}/relationships/builds`, { data: validos.map((b) => ({ type: "builds", id: b.id })) });
console.log(`  grupo ${grupo.attributes.name}: ${a.st === 204 ? "asignado" : a.error}`);

if (!sinRevision && !grupo.attributes.isInternalGroup) for (const b of validos) {
  if (["WAITING_FOR_BETA_REVIEW", "IN_BETA_REVIEW", "BETA_APPROVED", "IN_BETA_TESTING"].includes(b.externo)) { console.log(`  revisión ${b.plataforma}: ya estaba (${b.externo})`); continue; }
  const r = await asc("POST", "/v1/betaAppReviewSubmissions", { data: { type: "betaAppReviewSubmissions", relationships: { build: { data: { type: "builds", id: b.id } } } } });
  console.log(`  revisión ${b.plataforma}: ${r.st === 201 ? r.j.data.attributes.betaReviewState : r.error}`);
}
