---
name: creador-de-miniaturas
description: Crea miniaturas e imágenes para compartir (og:image 1200×630, portadas cuadradas o de historia, miniaturas de archivos) tomando como referencia el diseño del sitio del proyecto — sus colores, fuentes, logo y componentes —, como SVG dinámico en un Worker o PNG/JPG con Chrome sin ventana; también reduce fotos a WebP en el navegador antes de subirlas. El diseño de cvltmag solo se usa en cvltmag o cuando se pide explícitamente. Úsala cuando el usuario pida miniaturas, thumbnails, imagen OG o de vista previa, o portadas para redes.
---

# Creador de miniaturas

## Primero: el diseño del sitio es la referencia

Cada miniatura debe verse como **el sitio del proyecto**, no como otra marca. Antes de diseñar:

1. Abre el sitio (o su portada y su CSS) y toma de ahí: fondo, colores de acento, fuentes, logo,
   radios, sombras y los componentes que lo hacen reconocible (tarjetas, carpetas, chips, etc.).
2. Escribe la miniatura como una página HTML con esos mismos estilos (por ejemplo `scripts/og-<proyecto>.html`)
   y genera el PNG con Chrome sin ventana. Si hay varias páginas para compartir (portada, ayuda, demo…),
   haz variantes del mismo HTML (con `#hash`) para que todas sean de la misma familia.
3. Usa el nombre y los textos actuales del producto. Revisa que no quede un nombre anterior (logo, título, pie).
4. Nada de elementos ajenos al sitio: ni la matriz de puntos, ni el estilo teenage engineering, ni la composición
   de cvltmag, salvo que el proyecto sea cvltmag o el usuario lo pida.

Ejemplo: Kimá (kima.isnom.dev) usa fondo claro `#F5F5F7`, SF Pro Display, punto azul `#0066CC`, etiqueta mono y
carpetas de pila con hojas; su fuente es `scripts/og-kima.html` en el repo de Kimá.

### Al reemplazar una imagen para compartir

- **Ponle un nombre nuevo** (`og-kima.png`, `og-ayuda.png`…) y actualiza `og:image` y `twitter:image`.
  iMessage, WhatsApp, Slack y las redes guardan la vista previa por URL: si el archivo conserva el nombre,
  siguen mostrando la vieja aunque el servidor ya sirva la nueva.
- Agrega `og:image:width` y `og:image:height` (1200 y 630) y revisa que cada página que se comparte tenga la suya.
- Después de desplegar, comprueba con `curl` que cada página apunta a su imagen y que la imagen responde 200.

## Miniaturas animadas (og:video)

Para que Mensajes (iPhone y Mac) reproduzca un loop dentro de la burbuja, en vez de una imagen fija. Viene de
`TheElectroclassics/angelesq-2027` (galerías, www, invitación y recaps), donde ya funciona en producción.

| Archivo | Qué hace |
|---|---|
| `templates/loop.swift` | Dibuja el loop: MP4 H.264 de 1200 × 630 a 60 fps, sin audio, y su imagen fija (Core Graphics + AVFoundation, solo macOS) |
| `scripts/loop.mjs` | `makeLoop(spec, carpeta, nombre)`: compila `loop.swift` la primera vez, guarda en caché por contenido y publica con hash en el nombre |
| `templates/og-rangos.js` | Sirve `/og/*` con rangos (HTTP 206). Sin eso, Mensajes descarta el video y deja solo la imagen |

**Qué anima** (en `spec`):
- `slides`: con varias fotos, cada una se desliza despacio y se funde con la siguiente (`hold` 2 s, `fade` 0.6 s); con una, se acerca y se aleja.
- `title` y `subtitle` encima, sobre un degradado; con `typewriter: true`, el título se escribe, se queda y se borra.
- `posterSource`: la imagen fija para `og:image` (por ejemplo, la miniatura estática del sitio); si falta, el primer cuadro.
- `fonts`: `{ "titulo", "sub", "mono" }` con los nombres PostScript de las fuentes **del sitio** (por omisión Geist).
  Como en las fijas, el loop debe verse como el sitio: sus fotos o capturas, su tipografía y su texto.
- El último cuadro empata con el primero: no hay corte visible.

```bash
node ~/.claude/skills/creador-de-miniaturas/scripts/loop.mjs spec.json build/og portada
# → build/og/portada-1a2b3c4d.mp4 y portada-1a2b3c4d.jpg
```

**En el HTML** (URLs absolutas):

```html
<meta property="og:image" content="https://sitio/og/portada-1a2b3c4d.jpg">
<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta property="og:video" content="https://sitio/og/portada-1a2b3c4d.mp4">
<meta property="og:video:secure_url" content="https://sitio/og/portada-1a2b3c4d.mp4">
<meta property="og:video:type" content="video/mp4">
<meta property="og:video:width" content="1200"><meta property="og:video:height" content="630">
```

**Servirlo con rangos.** El reproductor de Apple pide primero `bytes=0-1`; si no recibe 206, ignora el video.
Cloudflare Pages no atiende rangos en archivos estáticos: copia `templates/og-rangos.js` como
`functions/og/[[path]].js` y publica desde la raíz del repo. En un Worker, llama a `onRequest` para `/og/*`.
Comprueba siempre después de desplegar:

```bash
curl -s -o /dev/null -D - -r 0-1 https://sitio/og/portada-1a2b3c4d.mp4   # debe decir 206
```

- El hash del nombre cambia con el contenido: nunca hay que pelear con la caché de Mensajes.
- La caché local queda en `.cache/loops/` del proyecto (fuera de Git) y el binario en `~/.cache/creador-de-miniaturas/`.
- Fotos individuales o páginas sin movimiento: basta la imagen fija.

## Composición cvltmag (solo para cvltmag o si la piden)

La referencia es `Documents/cvltmag/public/newsletter/og.png` (fuente: `scripts/og-imagen.html`)
y la portada `cvltmag-home/site/assets/og-cvltmag.jpg`. Las plantillas de abajo reproducen esa composición con
parámetros.

| Archivo | Qué hace |
|---|---|
| `templates/miniatura.ts` | `miniaturaSvg(datos)` → SVG. `miniaturaResponse(datos)` → Response para un Worker. Sin dependencias |
| `scripts/render.mjs` | SVG → PNG/JPG con Chrome sin ventana. Acepta un JSON o un lote |
| `templates/miniatura-imagen.js` | En el navegador: foto → WebP reducido y recortado, para subirlo junto al original |

### La composición de cvltmag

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

## Adaptar las plantillas a otra marca

Si usas las plantillas en otro proyecto, cambia todo lo que no sea del sitio: colores, fuentes, fondo y pie.

Pasa `tema` con solo lo que cambia: `acento`, `acentoClaro`, `chipFondo`, `chipTexto` y las fuentes.
cvltmag usa Inter + Geist Mono; un proyecto con estilo Apple usa `"SF Pro Display"` y `"SF Mono"` (del sistema,
nunca descargadas). No conserves el fondo oscuro ni la matriz de puntos si el sitio no los usa: la familia la define el sitio, no cvltmag.

## Reglas

- Textos en el idioma del proyecto; la etiqueta y la firma se ponen en mayúsculas solas.
- Nombres de archivo como título: quita la extensión y cambia `_` y `-` por espacios.
- Nada de datos privados en miniaturas públicas (OG): solo lo que ya es público en la página.
- Escapa todo texto del usuario (`miniaturaSvg` ya lo hace) y sirve el SVG con `X-Content-Type-Options: nosniff`.
