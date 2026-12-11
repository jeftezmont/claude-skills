import { defineConfig } from "vite";
import { cloudflare } from "@cloudflare/vite-plugin";

// public/ se copia tal cual como assets; src/index.js es el Worker.
export default defineConfig({ plugins: [cloudflare()] });
