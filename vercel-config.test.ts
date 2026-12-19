import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const vercelJson = JSON.parse(readFileSync(path.join(ROOT, "vercel.json"), "utf8")) as {
  git?: { deploymentEnabled?: Record<string, boolean> | boolean };
};

// Vercel's free plan stores every deployment's packaged server code and gives
// 10 GB for it. A Preview cannot sign in or read any data (every variable is
// scoped to Production, docs/operations.md, "Deployments"), so it proves only
// what the Quality gates check already proves, and most of the deployments
// Vercel was keeping when the 10 GB ran out (19 December 2026) were Previews
// of pull request branches.
// So only `main` deploys. Vercel reads `git.deploymentEnabled` as minimatch
// patterns, where `**` matches any branch name (even one with a slash, as in
// `fix/…` or `dependabot/…`) and a branch that matches any `true` rule still
// deploys, so `main` keeps building Production beside the catch-all `false`
// (vercel.com/docs/project-configuration/git-configuration, checked on
// 19 December 2026).
describe("vercel.json: which branches Vercel builds a deployment for", () => {
  it("builds Production from main and builds nothing for any other branch", () => {
    expect(vercelJson.git?.deploymentEnabled).toEqual({ "**": false, main: true });
  });
});
