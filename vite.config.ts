import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

// Fixed port: tauri.conf.json points devUrl at it.
export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    watch: { ignored: ["**/src-tauri/**"] },
  },
  build: {
    target: "es2023",
    sourcemap: false,
    // Mermaid, PDF.js and MuPDF are large but loaded lazily, never at startup.
    chunkSizeWarningLimit: 4000,
  },
  // MuPDF loads its wasm through import.meta.url and top-level await:
  // serve it as is rather than pre-bundled.
  optimizeDeps: {
    exclude: ["mupdf"],
  },
  worker: {
    format: "es",
  },
  test: {
    include: ["tests/unit/**/*.test.ts"],
    environment: "node",
    // Raw CSS is embedded by the HTML export: keep it in tests.
    css: true,
  },
});
