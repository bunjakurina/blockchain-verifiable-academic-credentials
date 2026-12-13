import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// In development Vite serves the app and forwards the API and the RPC gateway to the backend.
// For testing from a phone on the same network: npm run frontend -- --host, and set
// KADIS_PUBLIC_URL in .env to http://<this computer's LAN IP>:5173 before issuing diplomas.
const backend = "http://127.0.0.1:3000";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
    proxy: { "/api": backend, "/rpc": backend, "/.well-known": backend },
  },
  build: { target: "es2022", chunkSizeWarningLimit: 600 },
});
