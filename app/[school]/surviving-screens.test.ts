// The screens that stay after the school rebuild: what the backlog decisions
// of 23 September 2026 fixed on them, held in place (PR C). SOURCE SCANS, as
// app/sign-up/page.test.ts explains: vitest here has no DOM. The old class
// screens went in step 5a; step 5b rebuilds them on Sections, with these rules
// (and #105's named tab bar) in its plan (docs/school-architecture.md part 13).

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

function code(file: string): string {
  return readFileSync(path.join(ROOT, file), "utf8")
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/[^\n]*/g, "");
}

const REGISTER = "app/[school]/students/page.tsx";
const STUDENT = "app/[school]/students/[studentId]/page.tsx";
const LOADING = "app/[school]/loading.tsx";

describe("the whole width (issue #94)", () => {
  for (const file of [REGISTER, STUDENT, LOADING]) {
    it(`${file} sits in the shared page frame, not a centred column`, () => {
      const src = code(file);
      expect(src).toMatch(/PAGE_GUTTER/);
      expect(src).not.toMatch(/max-w-\[(820|960|1080|1200)px\]/);
      expect(src).not.toMatch(/\bmx-auto\b/);
    });
  }

  it("spends the width on columns: the register and a student's details", () => {
    expect(code(REGISTER)).toMatch(/lg:grid-cols-2 2xl:grid-cols-3/);
    expect(code(STUDENT)).toMatch(/lg:grid-cols-3 2xl:grid-cols-4/);
  });
});

describe("the school comes from the address (#209)", () => {
  it("the register and a student's page read the school named in the address, not the person's first staff record", () => {
    for (const file of [REGISTER, STUDENT]) {
      expect(code(file), file).toMatch(/staffForPage\(school\)/);
      expect(code(file), file).not.toMatch(/currentSchoolId|currentSchool\(/);
    }
  });
});

describe("the hidden primary/secondary split stays hidden (issue #84)", () => {
  it("is not printed on the register or a student's page", () => {
    expect(code(REGISTER)).not.toMatch(/\.division\b/);
    expect(code(STUDENT)).not.toMatch(/\.division\b/);
  });
});

describe("no tag that can never clear (issue #106)", () => {
  it("shows no record-level 'unconfirmed' beside a child's name", () => {
    expect(code(REGISTER)).not.toMatch(/UnconfirmedChip/);
    expect(code(STUDENT)).not.toMatch(/verified_at/);
  });

  it("reads nothing the parked paperwork pipeline wrote (#210)", () => {
    expect(code(STUDENT)).not.toMatch(/student_claims|UnconfirmedChip|"document"/);
  });
});

describe("error text and links in the darker wine (issue #120)", () => {
  // `text-primary` alone; hover:, border-, bg-, outline- and -hover are fine.
  const FAINT = /(?<![\w:-])text-primary(?![\w-])/;
  const FILES = [
    "components/auth/AuthForm.tsx",
    "app/sign-up/page.tsx",
    "components/marketing/TermsContent.tsx",
    "components/marketing/PrivacyContent.tsx",
    "app/parent/ConfirmDialog.tsx",
    "app/parent/ConfirmationFlow.tsx",
    "app/parent/AttendanceSection.tsx",
  ];
  for (const file of FILES) {
    it(`${file} has no text in the everyday wine`, () => {
      expect(code(file)).not.toMatch(FAINT);
    });
  }

  it("the parent register shows no faded grey day numbers", () => {
    expect(code("app/parent/AttendanceSection.tsx")).not.toMatch(/text-muted\/\d/);
  });

  it("the scan's positive control: the pattern does catch the everyday wine", () => {
    expect(FAINT.test('className="mt-3 text-primary"')).toBe(true);
    expect(FAINT.test('className="text-primary-hover hover:text-primary"')).toBe(false);
  });
});

describe("the keyboard keeps its place (issue #121)", () => {
  const NEVER_DISABLED = /(?<![-\w])disabled=\{/;
  for (const file of ["app/parent/ConfirmDialog.tsx", "app/parent/ConfirmationFlow.tsx"]) {
    it(`${file} never disables a button that may hold the focus`, () => {
      expect(code(file)).not.toMatch(NEVER_DISABLED);
    });
  }

  it("the scan's positive control: the pattern does catch a disabled button", () => {
    expect(NEVER_DISABLED.test("<button disabled={busy}>")).toBe(true);
    expect(NEVER_DISABLED.test("aria-disabled={busy}")).toBe(false);
  });

  it("puts the focus back on the button that opened the parent's dialog", () => {
    const flow = code("app/parent/ConfirmationFlow.tsx");
    expect(flow).toMatch(/openerRef\.current\?\.focus\(\)/);
    expect(flow.match(/onClick=\{openDialog\}/g)).toHaveLength(2);
  });
});

describe("the side menu", () => {
  it("gives every row, the Rahat name and the collapse button a 44px tap height (issue #123)", () => {
    expect(code("components/app/side-menu.ts")).toMatch(/"group\/row relative flex min-h-\[44px\]/);
    const menu = code("components/app/MenuFrame.tsx");
    expect(menu).toMatch(/aria-label=\{MENU_COPY\.wordmark\}\s+className="inline-flex min-h-\[44px\]/);
    expect(menu).toMatch(/className="inline-flex size-11 /);
    expect(code("components/app/SignOutButton.tsx")).toMatch(/min-h-\[44px\]/);
  });
});
