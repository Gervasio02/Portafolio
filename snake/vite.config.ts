import { defineConfig } from "vite";

const api = process.env.API_LOCAL || "http://localhost:3001";
export default defineConfig({
  base: "./",
  // En desarrollo la API se ve en el mismo origen, igual que en producción.
  server: { proxy: { "/api": api } },
});
