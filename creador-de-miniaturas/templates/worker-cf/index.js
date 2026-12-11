// Worker para un sitio estático en Cloudflare Workers (cf CLI): los archivos salen tal cual de los assets
// y solo /og/* corre código, para servir los videos de las miniaturas con rangos (HTTP 206).
// Copia este archivo como src/index.js y templates/og-rangos.js como src/og-rangos.js. Ver cloudflare.config.ts.
import { onRequest } from "./og-rangos.js";

export default {
  fetch(request, env) {
    if (new URL(request.url).pathname.startsWith("/og/")) return onRequest({ request, env });
    return env.ASSETS.fetch(request);
  },
};
