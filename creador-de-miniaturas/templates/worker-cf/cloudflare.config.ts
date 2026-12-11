// Sitio estático + Worker solo para /og/* (rangos para og:video), publicado con `cf deploy` (sin directorio).
// cloudflare.config.ts no tiene campo para la carpeta de assets: la pone Vite (publicDir, `public/` por omisión).
// Instala: npm install --save-dev cf @cloudflare/vite-plugin@rc vite   y copia vite.config.js de esta carpeta.
import { bindings, defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: "mi-sitio",
    compatibilityDate: "2026-11-01",
    entrypoint: "./src/index.js",
    domains: ["mi-sitio.ejemplo.com"],
    env: { ASSETS: bindings.assets() },     // va en `env`, no en `bindings`
    assets: { runWorkerFirst: ["/og/*"] },  // lo demás no pasa por el Worker
  },
});
