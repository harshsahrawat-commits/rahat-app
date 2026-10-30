// NextGen's own local stack: its config is the everyday one with its own
// project id, every port moved up and no everyday seed, so the two stacks
// never meet (scripts/nextgen/stack.mjs).
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { APP_PORT, PROJECT_ID, nextgenConfig, setEnv } from "./stack.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const everyday = readFileSync(path.join(ROOT, "supabase", "config.toml"), "utf8");

describe("NextGen's stack config", () => {
  const config = nextgenConfig(everyday);
  const ports = (text: string) =>
    [...text.matchAll(/^\s*(?:port|shadow_port|inspector_port) = (\d+)/gm)].map((m) => Number(m[1]));

  it("has its own project id, so its containers and volumes have their own names", () => {
    expect(config).toMatch(new RegExp(`^project_id = "${PROJECT_ID}"$`, "m"));
  });

  it("uses none of the everyday stack's ports", () => {
    const mine = ports(config);
    expect(mine.length).toBeGreaterThanOrEqual(8);
    for (const p of ports(everyday)) expect(mine).not.toContain(p);
    expect(mine).toContain(54422);
  });

  it("loads the documents bucket but not the everyday seed's school", () => {
    expect(config).toMatch(/^sql_paths = \["\.\/storage\/documents_bucket\.sql"\]$/m);
    expect(config).not.toContain("seed.sql\"");
  });

  it("sends sign-in links to NextGen's app on its own port", () => {
    expect(config).toMatch(new RegExp(`^site_url = "http://127\\.0\\.0\\.1:${APP_PORT}"$`, "m"));
    expect(config).toMatch(new RegExp(`^additional_redirect_urls = .*:${APP_PORT}/\\*\\*`, "m"));
    expect(config).not.toMatch(/^(site_url|additional_redirect_urls) = .*:3000/m);
  });

  it("refuses a config that has changed shape, rather than guess", () => {
    expect(() => nextgenConfig(everyday.replace(/^project_id = .*$/m, ""))).toThrow(/changed shape/);
  });
});

describe("setEnv", () => {
  it("replaces the named lines, keeps the rest and adds what is missing", () => {
    const before = "# keys\nANTHROPIC_API_KEY=x\nNEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321\n";
    expect(setEnv(before, { NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54421", NEXT_PUBLIC_SITE_URL: "http://localhost:3100" })).toBe(
      "# keys\nANTHROPIC_API_KEY=x\nNEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54421\nNEXT_PUBLIC_SITE_URL=http://localhost:3100\n",
    );
  });
});
