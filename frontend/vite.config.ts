import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  // Rutas relativas: el sistema funciona dentro del portal (lotoclik.net/<nombre>/) y por su URL de Azure
  base: "./",
  plugins: [react(), tailwindcss()],
  server: {
    proxy: { "/api": "http://localhost:3002" },
  },
});
