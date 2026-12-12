import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// In development Vite serves the app and forwards the API, the read-only RPC gateway
// and the DID document to the Fastify backend.
const backend = "http://localhost:3000";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      "/api": backend,
      "/rpc": backend,
      "/.well-known": backend,
    },
  },
  build: { target: "es2022" },
});
