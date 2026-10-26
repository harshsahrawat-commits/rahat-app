// The test runner's configuration. An ES module (`.mts`) on purpose: Vite's
// native configuration loader, planned to become the default, does not load
// ES-module syntax from a file Node treats as CommonJS (#158). So `__dirname`
// is worked out from `import.meta.url`.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { configDefaults, defineConfig } from "vitest/config";

const ROOT = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  test: {
    // Match `<file>.test.ts` next to the source file. We don't want a separate
    // `__tests__/` directory — colocated tests are faster to navigate and
    // make it obvious which file owns which behavior.
    include: ["**/*.test.ts"],
    // Setting `exclude` replaces Vitest's defaults, so they are spread back
    // in (every `node_modules`, at any depth, and `.git`). `.claude/` holds
    // Claude Code's worktrees, each a second copy of the repository with its
    // own `node_modules`; without this line a checkout that holds one runs
    // that copy's tests and its packages' tests as well (#294).
    exclude: [...configDefaults.exclude, ".next", "dist", ".claude/**"],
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
