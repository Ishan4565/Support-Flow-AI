import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  // The backend serves this app under /admin, next to the customer portal at /.
  base: "/admin/",
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  // Bind IPv4 so both localhost and 127.0.0.1 work on Windows. Fail if the port is taken.
  server: { host: "127.0.0.1", port: 5174, strictPort: true, proxy: { "/api": process.env.API_URL ?? "http://127.0.0.1:8000" } },
  build: { chunkSizeWarningLimit: 700 },
  test: { environment: "jsdom", setupFiles: "./src/test-setup.ts", css: false, testTimeout: 15_000 },
});
