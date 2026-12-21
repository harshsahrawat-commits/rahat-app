// The Rahat team's command line (scripts/team/team-member.mjs): what it reads
// from the command, and that it writes only to a database on this machine.
// What it does in a database is tested with the loading tools, on theirs
// (scripts/school-import/school-import.integration.test.ts).

import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { PASSWORD_MIN_CHARACTERS, parseTeamArgs, passwordProblem } from "./team-member.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const source = readFileSync(path.join(HERE, "team-member.mjs"), "utf8");
const packageJson = JSON.parse(readFileSync(path.join(HERE, "../../package.json"), "utf8")) as { scripts: Record<string, string> };

describe("team:add and team:end — the command line", () => {
  it("reads who to add, with the address in lower case and the name trimmed", () => {
    expect(parseTeamArgs(["add", "--email", " Harsh@Rahat.Test ", "--name", "  Harsh S  "])).toEqual({
      action: "add",
      email: "harsh@rahat.test",
      name: "Harsh S",
    });
    expect(parseTeamArgs(["end", "--email", "harsh@rahat.test"])).toEqual({ action: "end", email: "harsh@rahat.test" });
    expect(parseTeamArgs(["password", "--email", "Harsh@Rahat.Test"])).toEqual({ action: "password", email: "harsh@rahat.test" });
    expect(parseTeamArgs(["reset-app", "--email", "Harsh@Rahat.Test"])).toEqual({ action: "reset-app", email: "harsh@rahat.test" });
  });

  it("refuses a command it does not know, a missing or odd address, a missing or over-long name and a stray flag", () => {
    for (const argv of [
      [],
      ["remove", "--email", "a@b.test"],
      ["add"],
      ["add", "--name", "Harsh"],
      ["add", "--email", "not-an-address", "--name", "Harsh"],
      ["add", "--email", "a@b.test"],
      ["add", "--email", "a@b.test", "--name", "   "],
      ["add", "--email", "a@b.test", "--name", "x".repeat(201)],
      ["add", "--email", "a@b.test", "--name", "Harsh", "--school", "dev-school"],
      ["add", "--email"],
      ["add", "a@b.test"],
      ["end", "--email", "a@b.test", "--name", "Harsh"],
      ["password"],
      ["password", "--email", "not-an-address"],
      // The password is asked for in the Terminal, never taken on the command
      // line, where the shell's history would keep it.
      ["password", "--email", "a@b.test", "--password", "a long enough secret"],
      ["password", "--email", "a@b.test", "--name", "Harsh"],
      ["reset-app"],
      ["reset-app", "--email", "a@b.test", "--name", "Harsh"],
    ]) {
      expect(() => parseTeamArgs(argv), argv.join(" ")).toThrow();
    }
  });

  it("is what npm run team:add, team:password, team:reset-app and team:end start", () => {
    expect(packageJson.scripts["team:add"]).toBe("node scripts/team/team-member.mjs add");
    expect(packageJson.scripts["team:password"]).toBe("node scripts/team/team-member.mjs password");
    expect(packageJson.scripts["team:end"]).toBe("node scripts/team/team-member.mjs end");
    expect(packageJson.scripts["team:reset-app"]).toBe("node scripts/team/team-member.mjs reset-app");
  });

  it("connects only through the loading tools' check, which refuses any database not on this machine", () => {
    expect(source).toMatch(/connectLocal\(process\.env\.DATABASE_URL\)/);
    expect(source).not.toMatch(/new pg\.Client|from "pg"/);
  });
});

describe("team:password — the password it takes", () => {
  it("takes a password of at least twelve characters, Hindi included", () => {
    expect(PASSWORD_MIN_CHARACTERS).toBe(12);
    expect(passwordProblem("twelve chars")).toBeNull();
    expect(passwordProblem("राहत टीम पासवर्ड")).toBeNull();
    expect(passwordProblem("x".repeat(72))).toBeNull();
  });

  it("refuses a short one, one longer than the 72 bytes Supabase Auth reads, and a space at either end", () => {
    expect(passwordProblem("")).toMatch(/at least 12 characters/);
    expect(passwordProblem("eleven char")).toMatch(/at least 12 characters/);
    expect(passwordProblem("x".repeat(73))).toMatch(/at most 72 bytes/);
    // 25 Devanagari letters are 75 bytes.
    expect(passwordProblem("क".repeat(25))).toMatch(/at most 72 bytes/);
    expect(passwordProblem(" twelve chars")).toMatch(/start or end with a space/);
    expect(passwordProblem("twelve chars ")).toMatch(/start or end with a space/);
  });

  it("asks for it in the Terminal without showing it, and stores only Supabase Auth's bcrypt hash", () => {
    expect(source).toMatch(/askHidden\("Password: "\)/);
    expect(source).toMatch(/process\.stdin\.isTTY/);
    expect(source).toMatch(/extensions\.crypt\(\$2, extensions\.gen_salt\('bf', 10\)\)/);
    // Nothing prints it.
    expect(source).not.toMatch(/console\.\w+\([^)]*\b(first|again|password)\b\s*[,)]/);
  });
});
