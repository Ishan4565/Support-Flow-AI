import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  // Bind IPv4 so both localhost and 127.0.0.1 work on Windows. Fail if the port is taken.
  // The admin portal has its own dev server. Forwarding /admin matches production URLs.
  server: { host: "127.0.0.1", port: 5173, strictPort: true, proxy: {
    "/api": process.env.API_URL ?? "http://127.0.0.1:8000",
    "/admin": { target: "http://127.0.0.1:5174", ws: true },
  } },
  build: { chunkSizeWarningLimit: 700 },
  test: { environment: "jsdom", setupFiles: "./src/test-setup.ts", css: false, testTimeout: 15_000 },
});
