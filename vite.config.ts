/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    // When running `npm run dev`, proxy API calls to `wrangler pages dev` (port 8788).
    proxy: {
      "/api": "http://127.0.0.1:8788",
    },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
  },
});
