// The test runner's configuration. An ES module (`.mts`) on purpose: Vite's
// native configuration loader, planned to become the default, does not load
// ES-module syntax from a file Node treats as CommonJS (#158). So `__dirname`
// is worked out from `import.meta.url`.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const ROOT = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  test: {
    // Match `<file>.test.ts` next to the source file. We don't want a separate
    // `__tests__/` directory — colocated tests are faster to navigate and
    // make it obvious which file owns which behavior.
    include: ["**/*.test.ts"],
    exclude: ["node_modules", ".next", "dist"],
    environment: "node",
    globals: false,
    reporters: ["default"],
  },
  resolve: {
    alias: {
      "@": ROOT,
    },
  },
});
