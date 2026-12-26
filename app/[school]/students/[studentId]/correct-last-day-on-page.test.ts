import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// "Correct" beside a child's last day (#1871) is offered only to whoever may
// record that child's leaving, and only while a leaving stands. vitest here
// cannot render the page, so this reads the lines that decide it, as
// called-off-on-page.test.ts does. The database refuses anyone else either
// way (supabase/rls.integration.test.ts).

const here = path.dirname(fileURLToPath(import.meta.url));
const code = (file: string) =>
  readFileSync(path.join(here, file), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/[^\n]*/g, "");
const page = code("page.tsx");
const part = code("Leaving.tsx");
const box = code("CorrectLastDay.tsx");

describe("Correct beside a child's last day", () => {
  it("is offered to whoever admits this child, once the leaving is recorded, and not for an archived child or an admission entered in error", () => {
    expect(page).toMatch(/const mayCorrectLastDay = admitsChild && Boolean\(leaving\?\.leftOn\) && !takenBack && !student\.archived_at;/);
    expect(page).toMatch(/correct=\{mayCorrectLastDay \? \{ alreadyDone: alreadyDone\(\{ rows: packageRows, characters: certificates\.characters, udise, sends: packageSends, signings: certificates\.signings \}\) \} : null\}/);
    expect(page).toMatch(/const certificates = mayCorrectLastDay \? await readCertificatesOfThisStay\(/);
    expect(part).toMatch(/\{correct \? <CorrectLastDay /);
    expect(part.match(/<CorrectLastDay /g)).toHaveLength(1);
  });

  it("names the UDISE+ mark in the box also while the recorded last day is still to come; the reminder card waits for the day", () => {
    expect(page).toMatch(/const udiseDue = packageDay \? packageDay\.last_day <= today : false;/);
    expect(page).toMatch(/if \(packageDay\?\.recorded\) \{\s*const waiting = udiseDue \? /);
    expect(page).toMatch(/<TransferPackage [^>]*udise=\{udiseDue \? udise : null\}/);
  });

  it("a list that could not be read is read again by Try again, and only a day the school can't use holds Save", () => {
    expect(box).toMatch(/const notRead = shown && "error" in shown \? listNotRead\(shown\.error\) : null;/);
    expect(box).toMatch(/\[school, studentId, recorded, wanted, tries\]/);
    expect(box).toMatch(/disabled=\{why\.trim\(\) === "" \|\| lastDay === "" \|\| lastDay === recorded \|\| \(shown !== null && "error" in shown && !notRead\)\}/);
  });

  it("keeps the box open after Save when something was not given back, also when Rahat couldn't list what", () => {
    expect(box).toMatch(/if \(done\.change === null \|\| done\.change\.missing\.length > 0\) \{\s*setSaved\(\{ day: lastDay, notBack: done\.change \? \{ changes: \[\], missing: done\.change\.missing \} : null \}\);/);
    expect(box).toMatch(/\{saved\.notBack \? <Lines lines=\{changeLines\(saved\.notBack\)\} \/> : <p [^>]*>\{w\.notListed\(first\)\}<\/p>\}/);
  });

  it("shows each correction with the day only to whoever may read the leaving itself", () => {
    expect(page).toMatch(/leaving\?\.leftOn && !takenBack \? await readLastDayCorrections\(/);
    expect(part).toMatch(/\{left \? \([\s\S]*corrections\.map[\s\S]*\) : mayRecord \? \(/);
  });
});
