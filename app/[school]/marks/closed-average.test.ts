// What each screen says when there is no class average (#1713). Five marks or
// more in and still none means it is closed to the person, and saying "once 5
// marks are in" would have Mrs Sharma (teacher) wait for marks already there.
// Whom it is closed to is the database's answer (test_average), proven in the
// tenant-isolation suite.

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const { readTestPage } = vi.hoisted(() => ({ readTestPage: vi.fn() }));
vi.mock("./read", () => ({ readTestPage }));
vi.mock("@/lib/school/staff-actor", () => ({ staffForPage: async () => ({ schoolId: "s1", slug: "dev-school" }) }));
vi.mock("../calendar-reads", () => ({ schoolCalendars: async () => ({ school: [], levels: [] }) }));
vi.mock("./tests/[testId]/ChangeDetails", () => ({ default: () => null }));
vi.mock("./tests/[testId]/TestSheet", () => ({ default: () => null }));
vi.mock("@/lib/marks/sheet", async (original) => ({ ...(await original<typeof import("@/lib/marks/sheet")>()), marksCalendar: () => [], dueOn: () => null }));

import ChildMarks from "./ChildMarks";
import { MARKS_COPY } from "./copy";
import type { ChildResult, SectionResults } from "./results";
import SectionResultsView from "./SectionResultsView";
import TestPage from "./tests/[testId]/page";

const TEST = "00000000-0000-4000-8000-000000000001";

async function testPageSays(entered: number) {
  readTestPage.mockResolvedValue({
    group: { id: "g1", label: "Remedial English", sections: [], classLevelIds: [] },
    test: { id: TEST, name: "Reading test", conductedOn: "2026-12-10", maxMarks: 20, publishedAt: "2026-12-12T06:00:00Z", sharedAt: null, marksDueOn: null, termId: null, component: null, archivedAt: null },
    mine: false,
    rows: [],
    steps: [],
    average: { entered, value: null },
    terms: [],
    parts: [],
  });
  const html = renderToStaticMarkup(await TestPage({ params: Promise.resolve({ school: "dev-school", testId: TEST }), searchParams: Promise.resolve({}) }));
  return html.replaceAll("&#x27;", "'");
}

const test = (averageClosed?: boolean): ChildResult => ({
  id: "t1",
  name: "Reading test",
  conductedOn: "2026-12-10",
  maxMarks: 20,
  average: null,
  ...(averageClosed ? { averageClosed } : {}),
  termId: null,
  subjectId: "sub1",
  subject: "English",
  mark: { kind: "marks", value: 10 },
});

describe("A test with no class average", () => {
  it("says on the test's page that Mrs Sharma can't see it once five marks are in", async () => {
    for (const entered of [5, 6]) {
      const html = await testPageSays(entered);
      expect(html).toContain(MARKS_COPY.test.averageClosed);
      expect(html).not.toContain(MARKS_COPY.test.averageLater);
    }
  });

  it("says on the test's page that it waits for five marks while four are in", async () => {
    const html = await testPageSays(4);
    expect(html).toContain(MARKS_COPY.test.averageLater);
    expect(html).not.toContain(MARKS_COPY.test.averageClosed);
  });

  it("reads Not shown in a child's results when closed, and After 5 marks when not", () => {
    const of = (closed: boolean) => renderToStaticMarkup(createElement(ChildMarks, { school: "dev-school", results: [test(closed)] }));
    expect(of(true)).toContain("Not shown");
    expect(of(true)).not.toContain("After 5 marks");
    expect(of(false)).toContain("After 5 marks");
    expect(of(false)).not.toContain("Not shown");
  });

  it("reads Not shown in a Section's results when closed, and After 5 marks when not", () => {
    const of = (closed: boolean) => {
      const results: SectionResults = {
        sectionId: "sec3a",
        label: "3-A",
        children: [{ studentId: "c1", name: "Aarav", rollNo: "1" }],
        subjects: [{ subject: "English", tests: [test(closed)] }],
        marks: new Map(),
      };
      return renderToStaticMarkup(createElement(SectionResultsView, { school: "dev-school", results }));
    };
    expect(of(true)).toContain("Not shown");
    expect(of(true)).not.toContain("After 5 marks");
    expect(of(false)).toContain("After 5 marks");
    expect(of(false)).not.toContain("Not shown");
  });
});
