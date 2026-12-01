// loop.mjs — vista previa animada para compartir (og:video) con su imagen fija.
// Viene de TheElectroclassics/angelesq-2027 (tools/loop.mjs), sin depender de ese repositorio.
//
// En un build:
//   import { makeLoop } from "~/.claude/skills/creador-de-miniaturas/scripts/loop.mjs";
//   const p = await makeLoop({ slides, title, subtitle, typewriter, posterSource, fonts }, "build/og", "portada");
//   → { video: "portada-1a2b3c4d.mp4", poster: "portada-1a2b3c4d.jpg" }   (dentro de build/og)
//
// Desde la terminal:
//   node loop.mjs spec.json carpeta nombre
//
// Lo dibuja templates/loop.swift (1200 × 630, 60 fps, H.264, sin audio); se compila solo la primera vez.
// El resultado se guarda en .cache/loops/ (del directorio actual) según el contenido de las fotos, el texto y
// loop.swift: solo se regenera lo que cambió. El mismo hash va en el nombre publicado, para que Mensajes y las demás
// apps no se queden con una versión vieja.

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, statSync } from "node:fs";
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const skill = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const swift = path.join(skill, "templates", "loop.swift");
const bin = path.join(os.homedir(), ".cache", "creador-de-miniaturas", "loop");

export const LOOP_SIZE = { width: 1200, height: 630 };

function compile() {
  if (existsSync(bin) && statSync(bin).mtimeMs >= statSync(swift).mtimeMs) return;
  execFileSync("mkdir", ["-p", path.dirname(bin)]);
  execFileSync("swiftc", ["-O", swift, "-o", bin], { stdio: "pipe" });
}

export async function makeLoop(spec, dir, name, cache = path.join(process.cwd(), ".cache", "loops")) {
  const files = [...(spec.slides ?? []), spec.posterSource].filter(Boolean);
  const hash = createHash("sha256")
    .update(await readFile(swift))
    .update(JSON.stringify(spec))
    .update(Buffer.concat(await Promise.all(files.map((f) => readFile(f)))))
    .digest("hex")
    .slice(0, 8);
  const cached = { video: path.join(cache, `${hash}.mp4`), poster: path.join(cache, `${hash}.jpg`) };
  if (!existsSync(cached.video) || !existsSync(cached.poster)) {
    compile();
    // Se genera en una carpeta temporal y se mueve al final: una interrupción no deja un archivo a medias en la caché.
    const tmp = await mkdtemp(path.join(os.tmpdir(), "loop-"));
    try {
      const out = { video: path.join(tmp, "loop.mp4"), poster: path.join(tmp, "loop.jpg") };
      await writeFile(path.join(tmp, "spec.json"), JSON.stringify({ slides: [], ...spec, ...out }));
      try {
        execFileSync(bin, [path.join(tmp, "spec.json")], { stdio: "pipe" });
      } catch (error) {
        throw new Error(`loop falló para «${spec.title ?? name}»: ${String(error.stderr || error.message).trim()}`);
      }
      await mkdir(cache, { recursive: true });
      await copyFile(out.poster, cached.poster);
      await copyFile(out.video, cached.video);
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  }
  await mkdir(dir, { recursive: true });
  const video = `${name}-${hash}.mp4`, poster = `${name}-${hash}.jpg`;
  await copyFile(cached.video, path.join(dir, video));
  await copyFile(cached.poster, path.join(dir, poster));
  return { video, poster };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const [specFile, dir, name] = process.argv.slice(2);
  if (!specFile || !dir || !name) { console.error("uso: node loop.mjs spec.json carpeta nombre"); process.exit(1); }
  const spec = JSON.parse(await readFile(specFile, "utf8"));
  const base = path.dirname(path.resolve(specFile));
  spec.slides = (spec.slides ?? []).map((f) => path.resolve(base, f));
  if (spec.posterSource) spec.posterSource = path.resolve(base, spec.posterSource);
  console.log(await makeLoop(spec, dir, name));
}
