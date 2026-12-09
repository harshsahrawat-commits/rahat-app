// The settings of the user journeys (docs/user-journeys.md): Claude walks
// Rahat's key journeys in a real browser, the way a person uses it, on the
// local stack with the made-up Dev School of supabase/seed.sql. Run them with
// `npm run journeys` once the stack and a production build are up.
//
// The rules the owner set for them (9 December 2026, "go as recommended" on
// the plan's three questions, and the testing rule of 8 December):
//   - a journey that fails is reported as failed and never run again to look
//     for a pass, so `retries` is 0 here and on GitHub (Playwright's own
//     default re-runs failures twice on CI);
//   - journeys run one at a time, at 1440 px wide, as Rahat is built for
//     laptops and desktops first;
//   - a failure keeps a picture and a short video of the moment it broke
//     (journeys/kit.ts records them for every person in the journey).
import { defineConfig } from "@playwright/test";
import { testLimit } from "../lib/test-time";

const BASE_URL = process.env.JOURNEY_BASE_URL ?? "http://localhost:3000";

export default defineConfig({
  testDir: ".",
  // Not `.test.ts`: those are Vitest's, and `npm test` would try to run these.
  testMatch: "**/*.journey.ts",
  globalSetup: "./school-day.ts",
  outputDir: "./results",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  forbidOnly: !!process.env.CI,
  // A journey signs in several people, each with a code from the test mailbox.
  timeout: testLimit(180_000),
  expect: { timeout: testLimit(15_000) },
  reporter: process.env.CI
    ? [["github"], ["list"], ["html", { outputFolder: "./report", open: "never" }]]
    : [["list"]],
  use: {
    baseURL: BASE_URL,
    viewport: { width: 1440, height: 900 },
    locale: "en-IN",
    timezoneId: "Asia/Kolkata",
    actionTimeout: testLimit(15_000),
    navigationTimeout: testLimit(30_000),
    trace: "off",
  },
  projects: [{ name: "chromium", use: { browserName: "chromium" } }],
});
