// cuadros.mjs — miniatura animada (og:video) e imagen fija (og:image) a partir de una página HTML con el diseño del sitio.
// Viene de jeftezmont/sesiones (scripts/og.mjs), sin depender de ese repositorio.
//
// La plantilla dibuja UN cuadro según #t=segundos (ver templates/og-cuadros.html). Este script la abre con Chrome
// sin ventana en cada instante del loop, junta los cuadros con ffmpeg en un MP4 H.264 y saca la imagen fija.
// Úsalo cuando la miniatura es HTML/CSS (terminal, tarjetas, texto que se escribe…); para fotos que se deslizan,
// loop.mjs + loop.swift.
//
// Uso:
//   node cuadros.mjs config.json [--si-cambian-los-datos]
//
// config.json (rutas relativas a la carpeta del config):
//   {
//     "salida": "public/og",                 carpeta publicada; ahí quedan <nombre>-<hash>.png/.mp4 y actual.json
//     "datos": "og-datos.json",              opcional: se inyecta como window.OG en cada plantilla
//     "loop": 8, "fps": 15,                  opcional (por omisión 8 s y 15 cuadros por segundo, que ffmpeg pasa a 30)
//     "miniaturas": [
//       { "nombre": "portada", "plantilla": "scripts/og-portada.html", "pagina": "public/index.html", "fija": 2.2 }
//     ]
//   }
//
// - El hash del nombre sale de la plantilla más los datos: si nada cambió, el nombre no cambia.
// - Borra las versiones anteriores de cada miniatura y reemplaza /og/<nombre>-<hash> en su página
//   (la primera vez, pon en las etiquetas un nombre de relleno como /og/portada-00000000).
// - Con --si-cambian-los-datos, no hace nada si los datos son los mismos que en actual.json (útil para un bot).
// Necesita Chrome (o CHROME=/ruta) y ffmpeg.

import { execFile, execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const configPath = resolve(process.argv[2] ?? "og.config.json");
const base = dirname(configPath);
const cfg = JSON.parse(readFileSync(configPath, "utf8"));
const ruta = (p) => resolve(base, p);
const LOOP = cfg.loop ?? 8, FPS = cfg.fps ?? 15, HILOS = cfg.hilos ?? 6;
const outDir = ruta(cfg.salida ?? "public/og");
const actualFile = join(outDir, "actual.json");
const datos = cfg.datos ? JSON.parse(readFileSync(ruta(cfg.datos), "utf8")) : {};
const firma = createHash("sha256").update(JSON.stringify(datos)).digest("hex").slice(0, 16);

const prev = existsSync(actualFile) ? JSON.parse(readFileSync(actualFile, "utf8")) : null;
if (process.argv.includes("--si-cambian-los-datos") && prev?.firma === firma && cfg.miniaturas.every((m) => prev.archivos?.[m.nombre])) {
  console.log("= Mismos datos que la última vez: no se regeneran las miniaturas.");
  process.exit(0);
}

const chrome = [process.env.CHROME, "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Chromium.app/Contents/MacOS/Chromium", "/usr/bin/google-chrome", "/usr/bin/chromium"].filter(Boolean).find((p) => existsSync(p));
if (!chrome) throw new Error("No encontré Chrome. Pon CHROME=/ruta/al/binario");
try { execFileSync("ffmpeg", ["-version"], { stdio: "ignore" }); } catch { throw new Error("Falta ffmpeg (brew install ffmpeg)"); }

mkdirSync(outDir, { recursive: true });
const tmp = mkdtempSync(join(tmpdir(), "cuadros-"));
const archivos = {};

for (const m of cfg.miniaturas) {
  const html = readFileSync(ruta(m.plantilla), "utf8").replace("<script>", `<script>window.OG = ${JSON.stringify(datos)};</script>\n<script>`);
  const name = `${m.nombre}-${createHash("sha256").update(html).digest("hex").slice(0, 8)}`;
  const page = join(tmp, `${m.nombre}.html`);
  writeFileSync(page, html);
  // Un perfil por proceso: varios Chrome sin ventana con el mismo perfil se estorban.
  const shot = (t, file, perfil) => run(chrome, ["--headless=new", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=1", `--user-data-dir=${perfil}`, "--window-size=1200,630", "--virtual-time-budget=3000", `--screenshot=${file}`, `file://${page}#t=${t.toFixed(3)}`]);

  await shot(m.fija ?? 0, join(outDir, `${name}.png`), join(tmp, "p0"));
  const fdir = join(tmp, `cuadros-${m.nombre}`); mkdirSync(fdir);
  const cola = Array.from({ length: FPS * LOOP }, (_, i) => i);
  await Promise.all(Array.from({ length: HILOS }, async (_, k) => {
    for (let i; (i = cola.shift()) !== undefined;) await shot(i / FPS, join(fdir, `f${String(i).padStart(4, "0")}.png`), join(tmp, "p" + (k + 1)));
  }));
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-framerate", String(FPS), "-i", join(fdir, "f%04d.png"), "-vf", "fps=30,format=yuv420p", "-c:v", "libx264", "-profile:v", "high", "-crf", "20", "-movflags", "+faststart", "-an", join(outDir, `${name}.mp4`)]);

  for (const f of readdirSync(outDir)) if (f.startsWith(m.nombre + "-") && !f.startsWith(name)) rmSync(join(outDir, f));
  if (m.pagina) {
    const p = ruta(m.pagina);
    writeFileSync(p, readFileSync(p, "utf8").replace(new RegExp(`/og/${m.nombre}-[0-9a-f]{8}`, "g"), "/og/" + name));
  }
  archivos[m.nombre] = name;
  console.log(`✓ ${name}.png y .mp4${m.pagina ? ` → ${m.pagina}` : ""}`);
}
rmSync(tmp, { recursive: true, force: true });
writeFileSync(actualFile, JSON.stringify({ archivos, firma, fecha: new Date().toISOString() }, null, 2) + "\n");
