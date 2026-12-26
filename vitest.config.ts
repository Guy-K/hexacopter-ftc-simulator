import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "node:path";
import { realpathSync } from "node:fs";

export default defineConfig({
  plugins: [react()],
  // Dependencies may be symlinked outside the project in the development sandbox.
  server: {
    fs: { allow: [__dirname, realpathSync(path.resolve(__dirname, "node_modules"))] },
  },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
    coverage: {
      provider: "v8",
      include: ["src/**/*.{ts,tsx}"],
      // Generated files, and the tests themselves.
      exclude: ["src/components/ui/**", "src/routeTree.gen.ts", "src/test/**"],
      reporter: ["text", "html"],
      thresholds: { lines: 80, branches: 70 },
    },
  },
  resolve: {
    alias: { "@": path.resolve(__dirname, "./src") },
  },
});
