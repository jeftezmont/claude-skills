// miniatura.ts — genera miniaturas SVG con el diseño de las tarjetas de cvltmag
// (og.png de «in the loop»): fondo casi negro, borde superior de acento, etiqueta mono
// en mayúsculas con punto de color, título grande y ligero con punto final de acento,
// número en matriz de puntos arriba a la derecha y pie con logo, firma y marca.
//
// Sin dependencias. Funciona en Cloudflare Workers, en el navegador y en Node ≥ 23
// (que ejecuta .ts directo). Para PNG usa scripts/render.mjs.

export type Formato = "og" | "tarjeta" | "cuadrada" | "historia";

export interface Miniatura {
  formato?: Formato;          // og 1200×630 (por defecto) · tarjeta 800×450 · cuadrada 1080 · historia 1080×1920
  etiqueta?: string;          // «resumen diario / 20:00 cdmx» (se pasa a mayúsculas)
  titulo: string;             // «in the loop» · el punto final se pinta con el acento
  punto?: string | false;     // carácter final de acento; "." por defecto, false para quitarlo
  subtitulo?: string;
  esquina?: string;           // texto en matriz de puntos: dígitos, . : / - v x
  imagen?: string;            // URL o data: de una foto para el fondo (se oscurece)
  pie?: {
    chip?: string;            // iniciales en un cuadro de color («cm»)
    chipImagen?: string;      // o una imagen (logo) en su lugar, sobre chipFondo
    chipRelleno?: number;     // margen interno del logo (0–0.4, por defecto 0.2)
    firma?: string;           // «por jefté montenegro»
    marca?: string;           // palabra a la derecha («cvltmag»)
  } | false;
  tema?: Partial<Tema>;
}

export interface Tema {
  fondo: string; texto: string; gris: string; suave: string; linea: string;
  acento: string; acentoClaro: string; chipFondo: string; chipTexto: string;
  fuente: string; fuenteMono: string; fuenteMarca: string;
}

// Valores medidos de cvltmag (scripts/og-imagen.html y public/newsletter/og.png).
export const TEMA_CVLTMAG: Tema = {
  fondo: "#0F0E12", texto: "#F5F5F5", gris: "#8F8F96", suave: "#C4C4C4", linea: "#3A393F",
  acento: "#7A8B3A", acentoClaro: "#A9BC5C", chipFondo: "#1E5A46", chipTexto: "#B5E655",
  fuente: "Inter, 'SF Pro Display', -apple-system, 'Helvetica Neue', Helvetica, Arial, sans-serif",
  fuenteMono: "'Geist Mono', 'SF Mono', ui-monospace, Menlo, Consolas, monospace",
  fuenteMarca: "Inter, 'SF Pro Display', -apple-system, 'Helvetica Neue', Arial, sans-serif",
};

const MEDIDAS: Record<Formato, { w: number; h: number; s: number; label: number; title: number; sub: number; pad: [number, number]; foot: number; dots: number }> = {
  og:       { w: 1200, h: 630,  s: 1,    label: 22, title: 150, sub: 30, pad: [56, 72], foot: 1,    dots: 250 },
  tarjeta:  { w: 800,  h: 450,  s: 0.8,  label: 26, title: 118, sub: 30, pad: [44, 52], foot: 1.15, dots: 190 },
  cuadrada: { w: 1080, h: 1080, s: 1,    label: 26, title: 170, sub: 36, pad: [72, 80], foot: 1.2,  dots: 300 },
  historia: { w: 1080, h: 1920, s: 1.1,  label: 30, title: 190, sub: 40, pad: [120, 88], foot: 1.3, dots: 340 },
};

// Matriz 5×7 de cvltmag (src/dots.ts) + v, x y guion.
const GLIFOS: Record<string, string[]> = {
  "0": [" ### ", "#   #", "#  ##", "# # #", "##  #", "#   #", " ### "],
  "1": ["  #  ", " ##  ", "  #  ", "  #  ", "  #  ", "  #  ", " ### "],
  "2": [" ### ", "#   #", "    #", "   # ", "  #  ", " #   ", "#####"],
  "3": ["#####", "   # ", "  #  ", "   # ", "    #", "#   #", " ### "],
  "4": ["   # ", "  ## ", " # # ", "#  # ", "#####", "   # ", "   # "],
  "5": ["#####", "#    ", "#### ", "    #", "    #", "#   #", " ### "],
  "6": ["  ## ", " #   ", "#    ", "#### ", "#   #", "#   #", " ### "],
  "7": ["#####", "    #", "   # ", "  #  ", " #   ", " #   ", " #   "],
  "8": [" ### ", "#   #", "#   #", " ### ", "#   #", "#   #", " ### "],
  "9": [" ### ", "#   #", "#   #", " ####", "    #", "   # ", " ##  "],
  ".": [" ", " ", " ", " ", " ", " ", "#"],
  ":": [" ", " ", "#", " ", " ", "#", " "],
  "/": ["    #", "   # ", "   # ", "  #  ", " #   ", " #   ", "#    "],
  "-": ["   ", "   ", "   ", "###", "   ", "   ", "   "],
  "v": ["     ", "     ", "#   #", "#   #", "#   #", " # # ", "  #  "],
  "x": ["     ", "     ", "#   #", " # # ", "  #  ", " # # ", "#   #"],
  " ": ["  ", "  ", "  ", "  ", "  ", "  ", "  "],
};

export function esc(s: string): string {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/** Puntos en una caja de ancho `ancho`; devuelve el grupo SVG y su alto. */
export function puntos(texto: string, x: number, y: number, ancho: number, color: string): { svg: string; alto: number } {
  const cs: Array<[number, number]> = []; let cx = 0;
  for (const ch of texto.toLowerCase()) {
    const g = GLIFOS[ch]; if (!g) continue;
    g.forEach((fila, fy) => [...fila].forEach((c, dx) => { if (c === "#") cs.push([cx + dx + 0.5, fy + 0.5]); }));
    cx += g[0].length + 1;
  }
  const w = Math.max(cx - 1, 1); const k = Math.min(ancho / w, (ancho * 0.3) / 7);
  const svg = `<g fill="${color}" transform="translate(${(x - w * k).toFixed(1)} ${y}) scale(${k.toFixed(3)})">${cs.map(([a, b]) => `<circle cx="${a}" cy="${b}" r=".4"/>`).join("")}</g>`;
  return { svg, alto: 7 * k };
}

/** Parte el texto en líneas que caben en `max` caracteres (sin cortar palabras si se puede). */
function partir(texto: string, max: number): string[] {
  const out: string[] = []; let linea = "";
  for (const p of texto.split(/\s+/).filter(Boolean)) {
    if (!linea) linea = p;
    else if ((linea + " " + p).length <= max) linea += " " + p;
    else { out.push(linea); linea = p; }
  }
  if (linea) out.push(linea);
  return out.flatMap((l) => (l.length > max + 2 ? (l.match(new RegExp(`.{1,${max}}`, "g")) ?? [l]) : [l]));
}

// Ancho medio de un carácter de la fuente ligera, en «em». Inter Light ≈ 0.5.
const EM = 0.52;

export function miniaturaSvg(m: Miniatura): string {
  const f = MEDIDAS[m.formato ?? "og"]; const t = { ...TEMA_CVLTMAG, ...(m.tema ?? {}) };
  const { w, h } = f; const [py, px] = f.pad; const s = f.s;
  const parts: string[] = [];
  parts.push(`<rect width="${w}" height="${h}" fill="${t.fondo}"/>`);
  if (m.imagen) {
    parts.push(`<image href="${esc(m.imagen)}" x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="xMidYMid slice"/>`);
    parts.push(`<rect width="${w}" height="${h}" fill="url(#velo)"/>`);
  }
  parts.push(`<rect width="${w}" height="${Math.round(10 * s)}" fill="${t.acento}"/>`);

  let y = py + Math.round(10 * s) + Math.round(f.label * 0.9);
  // Etiqueta
  if (m.etiqueta) {
    const ls = f.label;
    parts.push(`<circle cx="${px + ls * 0.3}" cy="${y + ls * 0.62}" r="${ls * 0.27}" fill="${t.acentoClaro}"/>`);
    parts.push(`<text x="${px + ls * 2.3}" y="${y + ls * 0.95}" font-family="${esc(t.fuenteMono)}" font-weight="500" font-size="${ls}" letter-spacing="${(ls * 0.18).toFixed(1)}" fill="${t.gris}">${esc(m.etiqueta.toUpperCase())}</text>`);
  }
  // Esquina en puntos
  let altoEsquina = 0;
  if (m.esquina) { const d = puntos(m.esquina, w - px, y - f.label * 0.9, f.dots, t.texto); parts.push(d.svg); altoEsquina = d.alto; }

  // Título: reduce el tamaño hasta que quepa en 2 líneas (3 en cuadrada/historia).
  const maxLineas = m.formato === "cuadrada" || m.formato === "historia" ? 3 : 2;
  const anchoTitulo = w - px * 2;
  const punto = m.punto === false ? "" : (m.punto ?? ".");
  const titulo = m.titulo.trim().replace(/[.。]$/, "");
  const sub = m.subtitulo ? partir(m.subtitulo, Math.floor(anchoTitulo * (m.formato === "og" || !m.formato ? 0.58 : 0.85) / (f.sub * 0.5))).slice(0, 3) : [];
  const pieAlto = m.pie === false ? 0 : Math.round((56 + 52 + 26) * s * f.foot);
  const altoSub = sub.length ? 22 * s + sub.length * f.sub * 1.3 : 0;
  const zonaTop = Math.max(y + f.label * 2.2, y - f.label * 0.9 + altoEsquina + 12 * s);
  const zonaBottom = h - py - pieAlto;
  let size = f.title, lineas: string[] = [];
  for (; size >= f.title * 0.3; size -= 4) {
    lineas = partir(titulo + punto, Math.floor(anchoTitulo / (size * EM)));
    if (lineas.length <= maxLineas && lineas.length * size * 0.98 + altoSub <= zonaBottom - zonaTop) break;
  }
  if (lineas.length > maxLineas) { lineas = lineas.slice(0, maxLineas); lineas[maxLineas - 1] = lineas[maxLineas - 1].replace(/.{2}$/, "…"); }
  const bloque = lineas.length * size * 0.98 + altoSub;
  // En og el título queda en el tercio central como en cvltmag; si no cabe, se pega arriba.
  let ty = Math.max(zonaTop, zonaTop + (zonaBottom - zonaTop - bloque) * 0.55);
  lineas.forEach((l, i) => {
    const base = ty + size * 0.8 + i * size * 0.98;
    const conPunto = punto && i === lineas.length - 1 && l.endsWith(punto);
    const cuerpo = conPunto ? l.slice(0, -punto.length) : l;
    parts.push(`<text x="${px - size * 0.04}" y="${base.toFixed(1)}" font-family="${esc(t.fuente)}" font-weight="300" font-size="${size}" letter-spacing="${(-size * 0.04).toFixed(1)}" fill="${t.texto}">${esc(cuerpo)}${conPunto ? `<tspan fill="${t.acento}">${esc(punto)}</tspan>` : ""}</text>`);
  });
  ty += lineas.length * size * 0.98;
  sub.forEach((l, i) => {
    parts.push(`<text x="${px}" y="${(ty + 22 * s + f.sub * (1 + i * 1.3)).toFixed(1)}" font-family="${esc(t.fuente)}" font-weight="400" font-size="${f.sub}" fill="${t.suave}">${esc(l)}</text>`);
  });

  // Pie
  if (m.pie !== false) {
    const p = m.pie ?? {}; const k = s * f.foot;
    const yl = h - py - Math.round((56 + 26) * k) + 8 * k;
    parts.push(`<rect x="${px}" y="${yl.toFixed(1)}" width="${w - px * 2}" height="1" fill="${t.linea}"/>`);
    const cy = yl + 26 * k; const cs = 56 * k;
    let xf = px;
    if (p.chipImagen) {
      // Logo sobre su cuadro de color (chipFondo), con aire alrededor; usa chipRelleno: 0 para foto a sangre.
      const pad = cs * (p.chipRelleno ?? 0.2);
      parts.push(`<rect x="${px}" y="${cy}" width="${cs}" height="${cs}" rx="${10 * k}" fill="${t.chipFondo}"/><clipPath id="chip"><rect x="${px}" y="${cy}" width="${cs}" height="${cs}" rx="${10 * k}"/></clipPath><image href="${esc(p.chipImagen)}" x="${px + pad}" y="${cy + pad}" width="${cs - pad * 2}" height="${cs - pad * 2}" clip-path="url(#chip)" preserveAspectRatio="xMidYMid ${pad ? "meet" : "slice"}"/>`);
      xf += cs + 18 * k;
    } else if (p.chip) {
      parts.push(`<rect x="${px}" y="${cy}" width="${cs}" height="${cs}" rx="${10 * k}" fill="${t.chipFondo}"/><text x="${px + cs / 2}" y="${cy + cs * 0.66}" text-anchor="middle" font-family="${esc(t.fuenteMarca)}" font-weight="700" font-size="${cs * 0.46}" letter-spacing="${(-cs * 0.02).toFixed(1)}" fill="${t.chipTexto}">${esc(p.chip.slice(0, 3))}</text>`);
      xf += cs + 18 * k;
    }
    if (p.firma) parts.push(`<text x="${xf}" y="${cy + cs * 0.63}" font-family="${esc(t.fuenteMono)}" font-weight="500" font-size="${20 * k}" letter-spacing="${(20 * k * 0.14).toFixed(1)}" fill="${t.gris}">${esc(p.firma.toUpperCase())}</text>`);
    if (p.marca) parts.push(`<text x="${w - px}" y="${cy + cs * 0.7}" text-anchor="end" font-family="${esc(t.fuenteMarca)}" font-weight="600" font-size="${40 * k}" letter-spacing="${(-40 * k * 0.03).toFixed(1)}" fill="${t.texto}">${esc(p.marca)}</text>`);
  }

  const defs = m.imagen ? `<defs><linearGradient id="velo" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${t.fondo}" stop-opacity=".55"/><stop offset=".55" stop-color="${t.fondo}" stop-opacity=".7"/><stop offset="1" stop-color="${t.fondo}" stop-opacity=".92"/></linearGradient></defs>` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(m.titulo)}">${defs}${parts.join("")}</svg>`;
}

/** Respuesta lista para un Worker, con caché larga (la URL debe cambiar si cambia el contenido). */
export function miniaturaResponse(m: Miniatura, maxAge = 86_400): Response {
  return new Response(miniaturaSvg(m), {
    headers: { "Content-Type": "image/svg+xml; charset=utf-8", "Cache-Control": `public, max-age=${maxAge}`, "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; img-src data: https:; style-src 'unsafe-inline'" },
  });
}
