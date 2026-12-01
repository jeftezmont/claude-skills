// Vistas previas al compartir (/og/*): sirve los loops y sus imágenes fijas con soporte de rangos (HTTP 206).
//
// Cloudflare Pages ignora la cabecera Range en sus archivos estáticos y siempre responde 200 con el archivo completo.
// El reproductor de Apple (y LinkPresentation, que arma las vistas previas de Mensajes) pide primero `bytes=0-1` y, si
// no recibe un 206, descarta el video y deja solo la imagen fija. Aquí se pide el archivo estático sin Range, se
// recorta y se responde como un servidor de video normal.
//
// Cópiala como functions/og/[[path]].js: Pages solo la ejecuta para /og/* y lo demás sigue estático.
// `wrangler pages deploy` lee functions/ desde el directorio donde se corre: publica desde la raíz del repositorio.
// En un Worker con assets, llama a onRequest({ request, env }) para las rutas /og/* desde tu fetch.
// Viene de TheElectroclassics/angelesq-2027 (functions/og/[[path]].js).

export async function onRequest({ request, env }) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
  }
  const asset = await env.ASSETS.fetch(new Request(request.url));
  if (!asset.ok) return asset;

  const body = await asset.arrayBuffer();
  const size = body.byteLength;
  const headers = new Headers(asset.headers);
  headers.delete("Content-Encoding");
  headers.set("Accept-Ranges", "bytes");
  // Los nombres llevan el hash de su contenido: nunca cambian.
  headers.set("Cache-Control", "public, max-age=31536000, immutable");

  // HEAD: solo las cabeceras. Workers no admite un Content-Length explícito en una respuesta sin cuerpo.
  if (request.method === "HEAD") {
    headers.delete("Content-Length");
    return new Response(null, { status: 200, headers });
  }
  const range = parseRange(request.headers.get("Range"), size);
  if (range === null) {
    headers.set("Content-Length", String(size));
    return new Response(body, { status: 200, headers });
  }
  if (range === "invalid") {
    return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}`, "Accept-Ranges": "bytes" } });
  }
  const [start, end] = range;
  headers.set("Content-Range", `bytes ${start}-${end}/${size}`);
  headers.set("Content-Length", String(end - start + 1));
  return new Response(body.slice(start, end + 1), { status: 206, headers });
}

/** `bytes=a-b`, `bytes=a-` o `bytes=-n` → [inicio, fin]; null sin rango (o con varios); "invalid" si no cabe. */
function parseRange(header, size) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header?.trim() ?? "");
  if (!m || (m[1] === "" && m[2] === "")) return null;
  let start, end;
  if (m[1] === "") {
    start = Math.max(0, size - Number(m[2]));
    end = size - 1;
  } else {
    start = Number(m[1]);
    end = m[2] === "" ? size - 1 : Math.min(Number(m[2]), size - 1);
  }
  return start > end || start >= size ? "invalid" : [start, end];
}
