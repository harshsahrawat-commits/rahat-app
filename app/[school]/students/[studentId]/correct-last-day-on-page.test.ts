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

describe("Correct beside a child's last day", () => {
  it("is offered to whoever admits this child, once the leaving is recorded, and not for an archived child or an admission entered in error", () => {
    expect(page).toMatch(/const mayCorrectLastDay = admitsChild && Boolean\(leaving\?\.leftOn\) && !takenBack && !student\.archived_at;/);
    expect(page).toMatch(/correct=\{mayCorrectLastDay \? \{ alreadyDone: alreadyDone\(\{ rows: packageRows, characters: certificates\.characters, udise, sends: packageSends, signings: certificates\.signings \}\) \} : null\}/);
    expect(page).toMatch(/const certificates = mayCorrectLastDay \? await readCertificatesOfThisStay\(/);
    expect(part).toMatch(/\{correct \? <CorrectLastDay /);
    expect(part.match(/<CorrectLastDay /g)).toHaveLength(1);
  });

  it("shows each correction with the day only to whoever may read the leaving itself", () => {
    expect(page).toMatch(/leaving\?\.leftOn && !takenBack \? await readLastDayCorrections\(/);
    expect(part).toMatch(/\{left \? \([\s\S]*corrections\.map[\s\S]*\) : mayRecord \? \(/);
  });
});
