// The Rahat team's command line (scripts/team/team-member.mjs): what it reads
// from the command, and that it writes only to a database on this machine.
// What it does in a database is tested with the loading tools, on theirs
// (scripts/school-import/school-import.integration.test.ts).

import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parseTeamArgs } from "./team-member.mjs";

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
    ]) {
      expect(() => parseTeamArgs(argv), argv.join(" ")).toThrow();
    }
  });

  it("is what npm run team:add and team:end start", () => {
    expect(packageJson.scripts["team:add"]).toBe("node scripts/team/team-member.mjs add");
    expect(packageJson.scripts["team:end"]).toBe("node scripts/team/team-member.mjs end");
  });

  it("connects only through the loading tools' check, which refuses any database not on this machine", () => {
    expect(source).toMatch(/connectLocal\(process\.env\.DATABASE_URL\)/);
    expect(source).not.toMatch(/new pg\.Client|from "pg"/);
  });
});
