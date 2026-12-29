/** Builds the in-chat view into one HTML file (mcp-views/resource.ts serves it): `npm run build:views`. */
import path from "node:path";
import tailwindcss from "@tailwindcss/postcss";
import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

const here = import.meta.dirname;
const shim = (file: string) => path.join(here, "src/shims", file);

export default defineConfig({
  root: here,
  publicDir: false,
  resolve: {
    alias: [
      { find: "next/link", replacement: shim("next-link.tsx") },
      { find: "next/navigation", replacement: shim("next-navigation.ts") },
      { find: /^@\//, replacement: `${path.dirname(here)}/` },
    ],
  },
  oxc: { jsx: { runtime: "automatic" } },
  css: { postcss: { plugins: [tailwindcss({ base: here, optimize: true })] } },
  plugins: [viteSingleFile()],
  build: {
    outDir: "dist",
    emptyOutDir: true,
    // "use client" means nothing in a bundle with no server.
    rolldownOptions: { onwarn: (w, warn) => (w.code === "MODULE_LEVEL_DIRECTIVE" ? undefined : warn(w)) },
  },
});
