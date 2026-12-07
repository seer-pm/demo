import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/index.ts"],
  format: ["cjs", "esm"],
  dts: true,
  clean: true,
  external: ["react", "react-dom"],
  // The components use hooks; this keeps them usable from React Server Component trees
  banner: { js: '"use client";' },
});
