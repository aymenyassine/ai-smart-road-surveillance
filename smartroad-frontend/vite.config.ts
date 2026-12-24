import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

export default defineConfig({
  envDir: "..",
  plugins: [react(), tailwindcss()],
  css: { postcss: { plugins: [] } },
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      "/api": { target: "http://localhost:8080", changeOrigin: true },
      "/ws": { target: "ws://localhost:8080", ws: true },
      "/ai": {
        target: "http://localhost:8001",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/ai/, ""),
      },
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes("node_modules")) {
            return undefined;
          }
          if (
            id.includes("/node_modules/react/") ||
            id.includes("/node_modules/react-dom/") ||
            id.includes("/node_modules/react-router/") ||
            id.includes("/node_modules/react-router-dom/") ||
            id.includes("/node_modules/scheduler/")
          ) {
            return "react-vendor";
          }
          if (
            id.includes("/node_modules/recharts/") ||
            id.includes("/node_modules/victory-vendor/") ||
            id.includes("/node_modules/d3-")
          ) {
            return "charts";
          }
          if (
            id.includes("/node_modules/leaflet/") ||
            id.includes("/node_modules/react-leaflet/") ||
            id.includes("/node_modules/@react-leaflet/")
          ) {
            return "maps";
          }
          if (id.includes("/node_modules/keycloak-js/")) {
            return "auth";
          }
          if (id.includes("/node_modules/@tanstack/")) {
            return "query";
          }
          return undefined;
        },
      },
    },
  },
});
