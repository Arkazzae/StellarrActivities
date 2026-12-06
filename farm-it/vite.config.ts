import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  server: { port: 5191 },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    assetsInlineLimit: 0,
  },
});
