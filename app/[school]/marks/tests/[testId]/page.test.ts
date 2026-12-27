// What a test's own page hands its mark sheet about the children left out of it (#1672): how many they are, for the
// line that says so, and who they are, for every reader of names on the sheet. This calls the page as Next.js would,
// with its reads answered here.

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LeftOut, TestPage } from "../../read";

const TEST = "3f0c6b1e-6a53-4c7a-9f0e-0d6b8a1c2e4f";
const { read, sheet } = vi.hoisted(() => ({ read: vi.fn(), sheet: vi.fn(() => null) }));
vi.mock("../../read", () => ({ readTestPage: read }));
vi.mock("./TestSheet", () => ({ default: sheet }));
vi.mock("./ChangeDetails", () => ({ default: () => null }));
vi.mock("@/lib/school/staff-actor", () => ({ staffForPage: async () => ({ schoolId: "school-1", role: "teacher" }) }));
vi.mock("../../../calendar-reads", () => ({ schoolCalendars: async () => [] }));

const { default: Page } = await import("./page");

const MEERA: LeftOut = { studentId: "meera", name: "Meera Nair", rollNo: "2" };
const NAIR: LeftOut = { studentId: "nair", name: "Aarav Nair", rollNo: "12" };

/** Mrs Sharma's Unit Test 2 with Aarav Mehta listed, `elsewhere` children counted as left out and `leftOut` of them named. */
const page = (elsewhere: number | undefined, leftOut: LeftOut[], publishedAt: string | null = null) =>
  ({
    test: {
      id: TEST, name: "Unit Test 2", conductedOn: "2026-12-04", maxMarks: 20, marksDueOn: null, termId: null, component: null, publishedAt, sharedAt: null,
      counts: { marked: 1, absent: 0, missing: 0, total: 1, ...(elsewhere ? { elsewhere } : {}) },
    },
    group: { id: "g1", label: "Mathematics, 4-A", classLevelIds: [], sections: [] },
    mine: true,
    rows: [{ studentId: "aarav", name: "Aarav Mehta", rollNo: "1", mark: { kind: "marks", value: 14 }, note: null, blank: false }],
    leftOut, steps: [], average: { entered: 1, value: null }, terms: [], parts: [],
  }) as unknown as TestPage;

/** What the page hands the sheet. */
async function handed(shown: TestPage) {
  read.mockResolvedValue(shown);
  renderToStaticMarkup(createElement("div", null, await Page({ params: Promise.resolve({ school: "sunrise", testId: TEST }), searchParams: Promise.resolve({}) })));
  const props = (sheet.mock.calls as unknown as [Pick<TestPage, "rows" | "leftOut"> & { elsewhere: number }][]).at(-1)![0];
  return { rows: props.rows.map((r) => r.name), elsewhere: props.elsewhere, leftOut: props.leftOut };
}

beforeEach(() => {
  read.mockReset();
  sheet.mockClear();
});

describe("a test's page with children whose marks someone else enters (#1672)", () => {
  it("hands Mrs Sharma's sheet how many aren't listed and their names, and none of them as a row", async () => {
    expect(await handed(page(2, [MEERA, NAIR]))).toEqual({ rows: ["Aarav Mehta"], elsewhere: 2, leftOut: [MEERA, NAIR] });
  });

  it("hands the number alone once the test is published, and 0 when every child is listed", async () => {
    expect(await handed(page(2, [], "2026-12-20T10:00:00Z"))).toEqual({ rows: ["Aarav Mehta"], elsewhere: 2, leftOut: [] });
    expect(await handed(page(undefined, []))).toEqual({ rows: ["Aarav Mehta"], elsewhere: 0, leftOut: [] });
  });
});
