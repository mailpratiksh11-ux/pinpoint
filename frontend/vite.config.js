import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";

const page = (path) => fileURLToPath(new URL(path, import.meta.url));

// In development the frontend runs on 5173 and passes /api to the backend.
// BASE_PATH is the folder the site is served from, e.g. /pinpoint/ on
// GitHub Pages. VITE_API_URL and VITE_STATIC are read in src/api.js.
export default defineConfig({
  plugins: [react()],
  base: process.env.BASE_PATH ?? "/",
  server: {
    port: 5173,
    // shared/query.js sits beside frontend/, so the dev server may read it.
    fs: { allow: [".."] },
    proxy: {
      "/api": process.env.API_PROXY_TARGET ?? "http://localhost:4000",
    },
  },
  build: {
    outDir: "dist",
    chunkSizeWarningLimit: 800,
    // Pages: the landing page at /, the job map at /map/ and the privacy policy at /privacy/.
    rollupOptions: {
      input: { landing: page("./index.html"), map: page("./map/index.html"), privacy: page("./privacy/index.html") },
    },
  },
});
