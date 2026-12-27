// What a test's mark sheet says about the children left out of it (#1672):
// "Add tests and enter marks" taken away from Mrs Sharma for 3-B, in her group
// of 3-A and 3-B.

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { TestState } from "@/lib/marks/sheet";
import type { SheetRow } from "../../read";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock("@/app/actions/marks", () => ({ releaseTest: vi.fn(), saveMark: vi.fn(), saveMarkNote: vi.fn(), deleteTest: vi.fn() }));

const { default: TestSheet } = await import("./TestSheet");

const AARAV: SheetRow = { studentId: "aarav", name: "Aarav Mehta", rollNo: "1", mark: { kind: "marks", value: 14 }, note: null, blank: false };

type Over = { rows?: SheetRow[]; elsewhere?: number; mine?: boolean; state?: TestState };

function markup(over: Over = {}): string {
  const props = { slug: "sunrise", schoolId: "s1", voiceOn: false, asksNames: false, testId: "t1", maxMarks: 20, state: "working" as TestState, mine: true, sharedBefore: false, everPublished: false, testName: "Reading test", afterDelete: "/sunrise/marks/groups/g1", rows: [AARAV], elsewhere: 0, leftOut: [], ...over };
  return renderToStaticMarkup(createElement(TestSheet, props)).replace(/&#x27;/g, "'");
}

const sheet = (over: Over = {}) => markup(over).replace(/<[^>]*>/g, "\n");
/** The button of that name, as the page writes it. */
const button = (html: string, name: string) => html.match(/<button[^>]*>[^<]*<\/button>/g)?.find((b) => b.endsWith(`>${name}</button>`));

describe("a mark sheet with children left out", () => {
  it("tells Mrs Sharma that 1 child of the class isn't listed, why, and that they stay blank if they have no mark when she publishes", () => {
    const text = sheet({ elsewhere: 1 });
    expect(text).toContain("1 marked · everyone listed done");
    expect(text).toContain("1 child of this class isn't listed, because you don't enter their marks.");
    expect(text).toContain("If they have no mark when you publish the test, they stay blank.");
    expect(text).not.toContain("Meera");
  });

  it("says nothing of the kind when every child is listed", () => {
    expect(sheet()).toContain("1 marked · everyone done");
    expect(sheet()).not.toContain("listed");
  });

  it("with every child left out it doesn't say that no children were in the class, leaves the publishing to whoever enters the marks, and still lets her delete the test", () => {
    const text = sheet({ rows: [], elsewhere: 2 });
    expect(text).toContain("2 children of this class aren't listed");
    expect(text).not.toContain("No children were in this class");
    expect(text).not.toContain("when you publish");
    const none = markup({ rows: [], elsewhere: 2 });
    expect(button(none, "Publish")).toMatch(/ (aria-)?disabled=/);
    expect(button(markup({ elsewhere: 2 }), "Publish")).not.toMatch(/ (aria-)?disabled=/);
    expect(button(none, "Delete")).toBeDefined();
    expect(sheet({ rows: [] })).toContain("No children were in this class on the day of the test.");
  });

  it("once Mrs Sharma has published the test, says who isn't listed and nothing more about publishing it", () => {
    const text = sheet({ state: "published", elsewhere: 1 });
    expect(text).toContain("1 child of this class isn't listed, because you don't enter their marks.");
    expect(text).not.toContain("when you publish");
  });

  it("tells someone who reads the published test that they don't see those marks, and nothing about Publish", () => {
    const text = sheet({ mine: false, state: "published", elsewhere: 1 });
    expect(text).toContain("1 child of this class isn't listed, because you don't see their marks. If that's wrong");
    expect(text).not.toContain("when you publish");
  });
});
