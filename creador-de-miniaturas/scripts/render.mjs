#!/usr/bin/env node
// render.mjs — genera una miniatura en SVG y, si se pide, en PNG/JPG con Chrome sin ventana.
//
//   node render.mjs datos.json salida.png            # PNG (o .jpg / .svg según la extensión)
//   node render.mjs '{"titulo":"in the loop"}' og.png
//   node render.mjs lote.json carpeta/               # lote: [{ "archivo": "a.png", ...miniatura }]
//
// Requiere Node ≥ 23 (ejecuta TypeScript directo). Para PNG usa Google Chrome o Chromium;
// cambia la ruta con CHROME=/ruta/al/binario. Las fuentes deben estar instaladas en el sistema
// (Inter y Geist Mono para el look de cvltmag; si faltan, usa SF Pro / Helvetica y SF Mono).
import { readFileSync, writeFileSync, mkdtempSync, rmSync, existsSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname, extname, resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const { miniaturaSvg } = await import(join(here, "../templates/miniatura.ts"));

const [entrada, salida] = process.argv.slice(2);
if (!entrada || !salida) { console.error("Uso: node render.mjs <datos.json | 'json'> <salida.png|.jpg|.svg | carpeta/>"); process.exit(1); }
const datos = JSON.parse(existsSync(entrada) ? readFileSync(entrada, "utf8") : entrada);

const CHROMES = [process.env.CHROME, "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Chromium.app/Contents/MacOS/Chromium", "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser"].filter(Boolean);
const chrome = () => { const c = CHROMES.find((p) => existsSync(p)); if (!c) throw new Error("No encontré Chrome. Pon CHROME=/ruta/al/binario o pide .svg"); return c; };

function rasterizar(svg, archivo) {
  const w = +svg.match(/width="(\d+)"/)[1], h = +svg.match(/height="(\d+)"/)[1];
  const dir = mkdtempSync(join(tmpdir(), "miniatura-"));
  try {
    const html = join(dir, "m.html");
    writeFileSync(html, `<!doctype html><meta charset="utf-8"><style>html,body{margin:0;width:${w}px;height:${h}px;overflow:hidden;background:#000}</style>${svg}`);
    const png = join(dir, "m.png");
    execFileSync(chrome(), ["--headless=new", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=1", `--window-size=${w},${h}`, `--screenshot=${png}`, "file://" + html], { stdio: "ignore" });
    if (extname(archivo).toLowerCase() === ".jpg" || extname(archivo).toLowerCase() === ".jpeg") {
      execFileSync("sips", ["-s", "format", "jpeg", "-s", "formatOptions", "88", png, "--out", archivo], { stdio: "ignore" });
    } else writeFileSync(archivo, readFileSync(png));
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

function una(m, archivo) {
  const svg = miniaturaSvg(m);
  mkdirSync(dirname(resolve(archivo)), { recursive: true });
  if (extname(archivo).toLowerCase() === ".svg") writeFileSync(archivo, svg); else rasterizar(svg, archivo);
  console.log(archivo);
}

if (Array.isArray(datos)) for (const m of datos) una(m, join(salida, m.archivo));
else una(datos, salida);
