---
name: creador-de-miniaturas
description: Crea miniaturas con el diseño de cvltmag (tarjetas OG de «in the loop») — imágenes para compartir (og:image 1200×630), portadas cuadradas o de historia y miniaturas de archivos — como SVG dinámico en un Worker o PNG/JPG con Chrome sin ventana; también reduce fotos a WebP en el navegador antes de subirlas. Úsala cuando el usuario pida miniaturas, thumbnails, imagen OG o de vista previa, portadas para redes, o «miniaturas como las de cvltmag».
---

# Creador de miniaturas (diseño cvltmag)

La referencia es `Documents/cvltmag/public/newsletter/og.png` (fuente: `scripts/og-imagen.html`)
y la portada `cvltmag-home/site/assets/og-cvltmag.jpg`. Esta skill reproduce esa composición con
parámetros, para usarla en cualquier proyecto.

| Archivo | Qué hace |
|---|---|
| `templates/miniatura.ts` | `miniaturaSvg(datos)` → SVG. `miniaturaResponse(datos)` → Response para un Worker. Sin dependencias |
| `scripts/render.mjs` | SVG → PNG/JPG con Chrome sin ventana. Acepta un JSON o un lote |
| `templates/miniatura-imagen.js` | En el navegador: foto → WebP reducido y recortado, para subirlo junto al original |

## La composición (no la cambies sin motivo)

- Fondo `#0F0E12`, borde superior de 10 px en el color de acento (olivo `#7A8B3A` en cvltmag).
- Etiqueta mono en mayúsculas con tracking .18em, gris `#8F8F96`, precedida de un punto de acento claro.
- Título enorme en peso 300 con tracking negativo; el punto final va en el color de acento. Se reduce solo
  hasta caber en 2 líneas (3 en cuadrada/historia) y en el alto disponible.
- Arriba a la derecha, un número en matriz de puntos 5×7 (la fuente de `cvltmag/src/dots.ts`; acepta
  dígitos, `. : / -`, `v` y `x`): hora, fecha `03.12`, versión `v2`, número de edición `017`.
- Pie: línea `#3A393F`, cuadro de 56 px con iniciales o logo, firma mono y la marca en palabra a la derecha.
- Formatos: `og` 1200×630 · `tarjeta` 800×450 (miniatura de archivo) · `cuadrada` 1080×1080 · `historia` 1080×1920.
- Con `imagen` la foto va de fondo con un velo oscuro degradado, y el texto encima.

## Uso

**En un Worker** (miniaturas dinámicas por archivo, proyecto o edición):

```ts
import { miniaturaResponse } from "./miniatura";
return miniaturaResponse({ formato: "tarjeta", etiqueta: "pdf / olmo cerámica", titulo: "Ficha Taza Bruma final",
  esquina: "v2", pie: { chip: "OC", firma: "lucía · 26.11", marca: "polaris" }, tema: { acento: "#0A84FF" } });
```

Pon la versión del contenido en la URL (`/miniatura/f123?v=3`) para poder cachear un día o más.
Muchas redes no aceptan SVG en `og:image`: para eso genera PNG con el script y súbelo como estático.

**PNG/JPG en local:**

```bash
node ~/.claude/skills/creador-de-miniaturas/scripts/render.mjs '{"etiqueta":"resumen diario / 20:00 cdmx","titulo":"in the loop","esquina":"20:00","pie":{"chip":"cm","firma":"por jefté montenegro","marca":"cvltmag"}}' og.png
```

Un lote es un arreglo con `archivo` en cada elemento y una carpeta como salida.
Necesita Node ≥ 23 y Chrome (o `CHROME=/ruta`). Revisa siempre el PNG con la herramienta Read antes de entregarlo.

**Fotos subidas por el usuario:** llama a `miniaturaDeImagen(file, { ancho: 800, alto: 450 })` antes de subir y
manda el Blob junto al original; el servidor guarda ambos (p. ej. en R2 `…/original` y `…/miniatura.webp`).
Si devuelve `null` (HEIC fuera de Safari, archivo no imagen), usa la miniatura SVG.

## Adaptar a otra marca

Pasa `tema` con solo lo que cambia: `acento`, `acentoClaro`, `chipFondo`, `chipTexto` y las fuentes.
cvltmag usa Inter + Geist Mono; un proyecto con estilo Apple usa `"SF Pro Display"` y `"SF Mono"` (del sistema,
nunca descargadas). Mantén el fondo oscuro y la estructura: es lo que hace reconocible la familia.

## Reglas

- Textos en el idioma del proyecto; la etiqueta y la firma se ponen en mayúsculas solas.
- Nombres de archivo como título: quita la extensión y cambia `_` y `-` por espacios.
- Nada de datos privados en miniaturas públicas (OG): solo lo que ya es público en la página.
- Escapa todo texto del usuario (`miniaturaSvg` ya lo hace) y sirve el SVG con `X-Content-Type-Options: nosniff`.
