import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const api = "http://localhost:8000";
export default defineConfig({
  plugins: [react()],
  // In development React runs on 5173 and passes these paths to Express.
  server: { proxy: { "/api": api, "/ws": { target: api, ws: true } } },
});
