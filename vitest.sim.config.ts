import path from "node:path";
import { defineConfig } from "vitest/config";

// The tests of src/sim alone, without a browser page. Stryker runs them for every change it makes.
export default defineConfig({
  test: { environment: "node", globals: true, include: ["src/test/sim/**/*.test.ts"] },
  resolve: { alias: { "@": path.resolve(__dirname, "./src") } },
});
