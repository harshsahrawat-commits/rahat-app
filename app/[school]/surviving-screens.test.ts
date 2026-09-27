// The screens that stay after the school rebuild: what the backlog decisions
// of 23 September 2026 fixed on them, held in place (PR C). SOURCE SCANS, as
// app/sign-up/page.test.ts explains: vitest here has no DOM. The class screens
// are not listed: step 5 rebuilds them, with these rules in its plan
// (docs/school-architecture.md part 13).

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
const TASKS = "app/[school]/tasks/page.tsx";
const TASK_GROUP = "app/[school]/tasks/TaskGroup.tsx";
const REVIEWED = "app/[school]/tasks/ReviewedTask.tsx";
const RERUN = "app/[school]/tasks/RerunCheck.tsx";
const RETRY = "app/[school]/tasks/RetryReading.tsx";
const DOCUMENTS = "app/[school]/documents/page.tsx";
const LOADING = "app/[school]/loading.tsx";

describe("the whole width (issue #94)", () => {
  for (const file of [REGISTER, STUDENT, TASKS, DOCUMENTS, LOADING]) {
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
    expect(code(TASKS)).toMatch(/xl:grid-cols-2/);
  });
});

describe("the hidden primary/secondary split stays hidden (issue #84)", () => {
  it("is not printed on the register, a student's page, or a matching child in Tasks", () => {
    expect(code(REGISTER)).not.toMatch(/\.division\b/);
    expect(code(STUDENT)).not.toMatch(/\.division\b/);
    expect(code(TASK_GROUP)).not.toMatch(/c\.division/);
  });
});

describe("no tag that can never clear (issue #106)", () => {
  it("shows no record-level 'unconfirmed' beside a child's name", () => {
    expect(code(REGISTER)).not.toMatch(/UnconfirmedChip/);
    expect(code(STUDENT)).not.toMatch(/verified_at/);
    expect(code("components/app/RosterRow.tsx")).not.toMatch(/UnconfirmedChip/);
  });

  it("keeps the tag beside single details that came from a form", () => {
    expect(code(STUDENT)).toMatch(/fieldMark\(field\) === "unconfirmed" \? \(\s*<UnconfirmedChip \/>/);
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
    TASKS,
    TASK_GROUP,
    REVIEWED,
    RETRY,
    "app/[school]/tasks/ScanCrop.tsx",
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
  for (const file of [TASK_GROUP, REVIEWED, RERUN, RETRY, "app/parent/ConfirmDialog.tsx", "app/parent/ConfirmationFlow.tsx"]) {
    it(`${file} never disables a button that may hold the focus`, () => {
      expect(code(file)).not.toMatch(NEVER_DISABLED);
    });
  }

  it("the scan's positive control: the pattern does catch a disabled button", () => {
    expect(NEVER_DISABLED.test("<button disabled={busy}>")).toBe(true);
    expect(NEVER_DISABLED.test("aria-disabled={busy}")).toBe(false);
  });

  it("moves the focus on before a resolved task leaves the list", () => {
    expect(code(TASK_GROUP)).toMatch(/focusAfterResolve\(rootRef\.current, NEXT_TASK\.group\)/);
    expect(code(REVIEWED)).toMatch(/focusAfterResolve\(rowRef\.current, NEXT_TASK\.review\)/);
    expect(code(RERUN)).toMatch(/focusAfterResolve\(rowRef\.current, NEXT_TASK\.rerun\)/);
    expect(code(RETRY)).toMatch(/focusAfterResolve\(rowRef\.current, NEXT_TASK\.unread\)/);
    expect(code(TASKS)).toMatch(/id=\{TASKS_HEADING_ID\}\s+tabIndex=\{-1\}/);
  });

  it("keeps a document that failed 'Try again' in the list: the wait counts from the save (issue #107)", () => {
    const tasks = code(TASKS);
    expect(tasks).toMatch(/\.in\("extraction_status", \["pending", "extracted"\]\)\s*\.lt\("uploaded_at", unreadCutoff\)/);
    expect(tasks).not.toMatch(/\.lt\("updated_at"/);
  });

  it("puts the focus back on the button that opened the parent's dialog", () => {
    const flow = code("app/parent/ConfirmationFlow.tsx");
    expect(flow).toMatch(/openerRef\.current\?\.focus\(\)/);
    expect(flow.match(/onClick=\{openDialog\}/g)).toHaveLength(2);
  });
});

describe("the header and the class tab bar", () => {
  it("gives every header link a 44px tap height (issue #123)", () => {
    const header = code("components/app/AppHeader.tsx");
    expect(header).toMatch(/linkClass =\s*"inline-flex items-center min-h-\[44px\]/);
    expect(header).toMatch(/aria-label="Rahat — dashboard"\s+className="inline-flex items-center min-h-\[44px\]/);
    expect(code("components/app/SignOutButton.tsx")).toMatch(/min-h-\[44px\]/);
  });

  it("names the class tab bar 'Class pages' and marks the page you are on (issue #105)", () => {
    const tabs = code("components/app/ClassTabs.tsx");
    expect(tabs).toMatch(/aria-label="Class pages"/);
    expect(tabs).not.toMatch(/Class sections/);
    expect(tabs).toMatch(/aria-current=\{isActive \? "page" : undefined\}/);
  });
});
