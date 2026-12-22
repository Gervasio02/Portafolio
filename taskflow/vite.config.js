import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: { proxy: { "/api": process.env.API_URL ?? "http://localhost:3001" } },
  test: {
    environment: "jsdom",
    include: ["src/**/*.test.jsx"],
    testTimeout: 20_000,
  },
});
