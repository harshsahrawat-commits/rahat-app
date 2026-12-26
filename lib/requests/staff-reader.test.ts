import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Who is reading a conversation decides its side: a member of staff whose
 * own family asked a question reads it as its asker, on their parent side,
 * only when the read knows their children (#934). Before #934 every staff
 * page built that reader with no children (`childIds: new Set()`), so Mrs
 * Iyer (office clerk; Aarav's mother) was offered Decline on her own
 * family's question. The reader is built in two places only, staffMe() for
 * the staff side and familyMe() for the parent side; this scan fails when any
 * other source file builds one by hand, which is how that mistake came back.
 */

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

/** Where a reader may be built: staffMeFrom() and familyMe(). */
const BUILDERS = ["lib/requests/read.ts", "lib/requests/family.ts"];

/** A reader's children written out as a fresh set, the shape of the mistake. */
const BUILT_BY_HAND = /childIds\s*:\s*new\s+Set\b/;

function sourceFiles(): string[] {
  const out = execFileSync("git", ["ls-files", "--", "app", "lib", "components"], { cwd: REPO_ROOT, encoding: "utf8" });
  return out
    .split("\n")
    .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f));
}

describe("every staff page and Rahat read a member of staff's own children before showing their messages (#934)", () => {
  it("builds the person who reads a conversation only in staffMe() and familyMe(), never by hand with no children", () => {
    const files = sourceFiles();
    const byHand = files.filter((f) => BUILT_BY_HAND.test(readFileSync(path.join(REPO_ROOT, f), "utf8")));
    // The scan saw the two builders, so an empty list of files cannot pass it by accident.
    expect(byHand.filter((f) => BUILDERS.includes(f)).sort()).toEqual([...BUILDERS].sort());
    expect(byHand.filter((f) => !BUILDERS.includes(f))).toEqual([]);
  });
});
