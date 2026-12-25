import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { petRedirects } from "./server/pet-redirects";

// The web app talks to the API through a same-origin `/api` proxy so the httpOnly session cookie is
// first-party (SameSite=Lax) and no CORS configuration is needed. Production must serve both under one origin.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, "../..", "VITE_");
  const apiUrl = env.VITE_API_PROXY_TARGET || "http://localhost:3001";
  return {
    envDir: "../..",
    // Servers running at the same time (development and E2E) must not share it: one rebuilding it breaks the other.
    cacheDir: process.env.VITE_CACHE_DIR || "node_modules/.vite",
    plugins: [react(), petRedirects(apiUrl)],
    server: {
      port: 5173,
      strictPort: true,
      proxy: {
        "/api": { target: apiUrl, changeOrigin: false, xfwd: false },
      },
    },
  };
});
