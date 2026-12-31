import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  worker: { format: "es" },
  // MapLibre is most of this, and the page is served from the player's own computer.
  build: { chunkSizeWarningLimit: 2000 },
  // For "npm run map:dev", which reloads as you edit. It needs "npm run map" running for the war itself.
  server: { proxy: { "/api": "http://127.0.0.1:3000" } },
});
