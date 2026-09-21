// "Remember this device" holds only if EVERY writer of Supabase's session
// cookies gives them the life the device was allowed (session-cookies.ts). One
// writer left on the library's default would, at the next token refresh, hand a
// shared staff-room computer a 400-day session and nobody would notice. So the
// list of writers is pinned here: adding a fifth place that builds a cookie-
// backed client fails this test until it is wired to the policy, or shown not to
// write at all.

import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
}

const tracked = execFileSync("git", ["ls-files", "--", "*.ts", "*.tsx"], { cwd: repoRoot, encoding: "utf8" })
  .split("\n")
  .filter((file) => file && !/\.test\.tsx?$/.test(file));

const builders = tracked.filter((file) =>
  /\bcreate(Server|Browser)Client\s*[<(]/.test(stripComments(readFileSync(path.join(repoRoot, file), "utf8"))),
);

const source = (file: string) => stripComments(readFileSync(path.join(repoRoot, file), "utf8"));

describe("who writes Supabase's session cookies", () => {
  it("is exactly these four files", () => {
    expect(builders.sort()).toEqual([
      "lib/supabase/api-session.ts",
      "lib/supabase/client.ts",
      "lib/supabase/middleware.ts",
      "lib/supabase/server.ts",
    ]);
  });

  it.each(["lib/supabase/client.ts", "lib/supabase/middleware.ts", "lib/supabase/server.ts"])(
    "%s gives every cookie it writes the device's allowed life",
    (file) => {
      const code = source(file);
      expect(code).toMatch(/import \{[^}]*\bapplySessionPolicy\b[^}]*\} from "\.\/session-cookies"/);
      // Inside setAll, and nothing is written except what the policy returned.
      const setAll = code.slice(code.indexOf("setAll("));
      expect(setAll).toMatch(/applySessionPolicy\(cookiesToSet,/);
      expect(setAll).not.toMatch(/cookiesToSet\s*\.forEach/);
    },
  );

  it("api-session.ts's own client (a phone app's bearer token) writes no cookies at all", () => {
    const code = source("lib/supabase/api-session.ts");
    expect(code).toMatch(/setAll:\s*\(\)\s*=>\s*\{\s*\}/);
  });

  it("the browser reads the choice when it WRITES, because the client outlives the tick box", () => {
    const code = source("lib/supabase/client.ts");
    expect(code).toMatch(/choice:\s*rememberChoice/);
    expect(code).toMatch(/rememberChoice\s*=\s*undefined/);
  });
});
