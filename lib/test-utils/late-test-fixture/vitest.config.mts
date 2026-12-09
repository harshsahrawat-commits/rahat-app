// Runs only the fixture beside it. lib/test-utils/shared-connection.test.ts starts it in a Vitest of its own,
// so that the fixture's first test, which fails on purpose, fails that run and never the main one (#1268).
import { defineConfig } from "vitest/config";

// Vitest's default limits multiplied by TEST_TIME_SCALE, as the root vitest.config.mts does, so the owner's Mac
// runner gives this run the same room as every other.
const scale = Number(process.env.TEST_TIME_SCALE);
const TIME_SCALE = Number.isFinite(scale) && scale >= 1 ? scale : 1;

export default defineConfig({
  test: {
    testTimeout: 5_000 * TIME_SCALE,
    hookTimeout: 10_000 * TIME_SCALE,
    include: ["late-test.fixture.ts"],
    environment: "node",
    globals: false,
    // Nothing of the run is kept, so it leaves no cache folder in the repository.
    cache: false,
  },
});
