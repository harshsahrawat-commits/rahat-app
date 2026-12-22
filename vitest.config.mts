// The test runner's configuration. An ES module (`.mts`) on purpose: Vite's
// native configuration loader, planned to become the default, does not load
// ES-module syntax from a file Node treats as CommonJS (#158). So `__dirname`
// is worked out from `import.meta.url`.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { configDefaults, defineConfig } from "vitest/config";

const ROOT = path.dirname(fileURLToPath(import.meta.url));

// Vitest's default limits (5 s a test, 10 s a hook), multiplied by
// TEST_TIME_SCALE, which only the owner's Mac runner sets. Read here as
// lib/test-time.ts reads it for a test's own limit; kept in this file so the
// configuration imports nothing of the application.
const scale = Number(process.env.TEST_TIME_SCALE);
const TIME_SCALE = Number.isFinite(scale) && scale >= 1 ? scale : 1;

export default defineConfig({
  test: {
    testTimeout: 5_000 * TIME_SCALE,
    hookTimeout: 10_000 * TIME_SCALE,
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
  // tsconfig.json leaves JSX to Next.js ("preserve"); a test that draws a
  // screen's part (app/parent/details-section.test.ts) needs it turned into
  // plain calls here.
  oxc: { jsx: { runtime: "automatic" } },
  resolve: {
    alias: {
      "@": ROOT,
    },
  },
});
