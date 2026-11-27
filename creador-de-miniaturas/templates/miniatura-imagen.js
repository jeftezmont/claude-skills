// miniatura-imagen.js — reduce una foto en el navegador antes de subirla (sin librerías).
// Devuelve un Blob WebP (JPEG si el navegador no sabe WebP) recortado al formato pedido.
//
//   const thumb = await miniaturaDeImagen(file, { ancho: 800, alto: 450 });   // recorte 16:9
//   const thumb = await miniaturaDeImagen(file, { ancho: 640 });              // solo reduce
//
// HEIC solo se decodifica en Safari; en otros navegadores devuelve null y el servidor
// usa la miniatura SVG genérica (miniatura.ts).
export async function miniaturaDeImagen(file, { ancho = 800, alto = null, calidad = 0.82 } = {}) {
  if (!file || !/^image\//.test(file.type)) return null;
  let bmp;
  try { bmp = await createImageBitmap(file, { imageOrientation: "from-image" }); }
  catch (e) {
    try { bmp = await new Promise((ok, mal) => { const i = new Image(); i.onload = () => ok(i); i.onerror = mal; i.src = URL.createObjectURL(file); }); }
    catch (e2) { return null; }
  }
  const sw = bmp.width, sh = bmp.height;
  const w = Math.min(ancho, sw), h = alto ? Math.round(w * alto / ancho) : Math.round(sh * w / sw);
  // recorte centrado tipo «cover»
  const escala = Math.max(w / sw, h / sh), cw = w / escala, ch = h / escala;
  const canvas = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(w, h) : Object.assign(document.createElement("canvas"), { width: w, height: h });
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bmp, (sw - cw) / 2, (sh - ch) / 2, cw, ch, 0, 0, w, h);
  if (bmp.close) bmp.close();
  const tipo = "image/webp";
  if (canvas.convertToBlob) {
    const b = await canvas.convertToBlob({ type: tipo, quality: calidad });
    return b.type === tipo ? b : canvas.convertToBlob({ type: "image/jpeg", quality: calidad });
  }
  return new Promise((ok) => canvas.toBlob((b) => (b && b.type === tipo ? ok(b) : canvas.toBlob(ok, "image/jpeg", calidad)), tipo, calidad));
}
