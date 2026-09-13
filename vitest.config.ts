import { defineConfig } from "vitest/config";
import path from "path";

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
      "@": path.resolve(__dirname, "."),
    },
  },
});
