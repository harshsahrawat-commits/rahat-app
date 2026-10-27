// The attendance register and the home page that leads to it, held to the
// owner's decisions of 1 October 2026 and to the rules every rebuilt staff
// screen follows (docs/school-architecture.md, part 13). SOURCE SCANS, as
// app/[school]/surviving-screens.test.ts explains: vitest here has no DOM.

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../..");

function code(file: string): string {
  return readFileSync(path.join(ROOT, file), "utf8")
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/[^\n]*/g, "");
}

const PAGE = "app/[school]/sections/[sectionId]/attendance/page.tsx";
const REGISTER = "app/[school]/sections/[sectionId]/attendance/AttendanceRegister.tsx";
const HOME = "app/[school]/page.tsx";
const HOME_COPY = "app/[school]/home-copy.ts";
const REGISTER_ITEM = "lib/waiting/register-item.ts";
const ACTIONS = "app/actions/attendance.ts";

describe("the school comes from the address (#34)", () => {
  it("the register, the home page and the attendance actions never use the person's first school", () => {
    for (const file of [PAGE, HOME, ACTIONS]) {
      const src = code(file);
      expect(src, file).not.toMatch(/currentSchoolId|currentSchool\(|actorForAction/);
      expect(src, file).toMatch(/staffFor(Page|Action)\(/);
    }
  });
});

describe("the whole width (#94)", () => {
  it("the register and the home page sit in the shared page frame, not a centred column", () => {
    for (const file of [PAGE, HOME]) {
      const src = code(file);
      expect(src, file).toMatch(/PAGE_GUTTER/);
      expect(src, file).not.toMatch(/\bmx-auto\b/);
    }
  });
});

describe("the owner's decisions of 1 October 2026", () => {
  it("has no button that marks everyone present: a teacher calls each child", () => {
    const src = code(REGISTER).toLowerCase();
    expect(src).not.toMatch(/all present|everyone present|mark the rest|markall/);
  });

  it("only someone who takes the Section's attendance reaches its register, as the database answers (#64)", () => {
    expect(code(PAGE)).toMatch(/codesForSection\(actor, sectionId\)\)\.includes\("attendance\.mark"\)/);
  });

  it("the home page says 'Your class: 8-B' and knows no co-class teacher", () => {
    // Today's register is an item of "Waiting for you" on the home page, named
    // with the owner's heading (the owner, 26 October 2026).
    expect(code(REGISTER_ITEM)).toMatch(/`Your class: \$\{section\}`/);
    for (const file of [HOME, HOME_COPY, REGISTER_ITEM]) expect(code(file), file).not.toMatch(/co_class_teacher|co-class|coClass/i);
  });

  it("never sends who marked a child: the database records it", () => {
    expect(code(ACTIONS)).not.toMatch(/marked_by|marked_at/);
  });
});

describe("keeping the keyboard's place (#121)", () => {
  it("a saving button ignores presses instead of being disabled", () => {
    const src = code(REGISTER);
    expect(src).toMatch(/aria-disabled=\{pending/);
    expect(src).not.toMatch(/(?<![-\w])disabled=\{/);
  });
});
