import { defineConfig } from "vite";

export default defineConfig({
  oxc: { jsx: { runtime: "automatic" } },
  build: {
    target: "es2018",
    outDir: "dist/web",
    rolldownOptions: {
      input: "dashboard.tsx",
      output: { format: "iife", entryFileNames: "dashboard.js", assetFileNames: "dashboard[extname]" },
    },
  },
});
