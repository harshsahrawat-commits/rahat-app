// @vitest-environment happy-dom
// Delete on a test never published (Harsh, 22 December 2026, audit F-268): once Rahat has deleted it, the
// teacher goes back to the group's tests by a full page load. A move inside the page made right after a save
// can stall on the old page in Next.js 15.5, showing a test that is gone (#252).

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { blockFocusBehindModals } from "@/lib/test-utils/modal-focus";

const { push, deleteTest } = vi.hoisted(() => ({
  push: vi.fn(),
  deleteTest: vi.fn(async () => ({ ok: true as const, marks: 0 })),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, replace: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/app/actions/marks", () => ({
  deleteTest,
  releaseTest: vi.fn(),
  saveMark: vi.fn(),
  saveMarkNote: vi.fn(),
}));

import TestSheet from "./TestSheet";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let page: HTMLDivElement;
let unblock: () => void;
const assign = vi.fn();

beforeEach(() => {
  unblock = blockFocusBehindModals();
  page = document.createElement("div");
  document.body.append(page);
  root = createRoot(page);
  vi.stubGlobal("location", { ...window.location, assign });
});

afterEach(() => {
  act(() => root.unmount());
  page.remove();
  unblock();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

const button = (scope: ParentNode, words: string) => [...scope.querySelectorAll("button")].find((b) => b.textContent === words)!;

describe("Deleting a test that was never published", () => {
  it("Tarun deletes Unit test 6 of 4-A Mathematics and lands on the group's tests by a full page load, not a move inside the page that can stall", async () => {
    act(() =>
      root.render(
        createElement(TestSheet, {
          slug: "dev-school",
          schoolId: "school-1",
          voiceOn: false,
          asksNames: false,
          testId: "test-6",
          maxMarks: 25,
          state: "working",
          mine: true,
          sharedBefore: false,
          everPublished: false,
          testName: "Unit test 6",
          afterDelete: "/dev-school/marks/groups/group-4a-maths",
          rows: [{ studentId: "aarav", name: "Aarav Test", rollNo: "1", mark: { kind: "none" }, note: null, blank: false }],
          elsewhere: 0,
          leftOut: [],
        }),
      ),
    );
    act(() => button(page, "Delete").click());
    const box = page.querySelector("dialog")!;
    await act(async () => {
      button(box, "Delete forever").click();
      await new Promise((done) => setTimeout(done, 20));
    });
    expect(deleteTest).toHaveBeenCalledWith("dev-school", { testId: "test-6" });
    expect(assign).toHaveBeenCalledWith("/dev-school/marks/groups/group-4a-maths");
    expect(push).not.toHaveBeenCalled();
  });

  it("before Mrs Sharma deletes the Reading test, the box says that any mark of Meera of 3-B, who isn't listed, goes with it too (#1672)", () => {
    act(() =>
      root.render(
        createElement(TestSheet, {
          slug: "dev-school",
          schoolId: "school-1",
          voiceOn: false,
          asksNames: false,
          testId: "test-7",
          maxMarks: 20,
          state: "working",
          mine: true,
          sharedBefore: false,
          everPublished: false,
          testName: "Reading test",
          afterDelete: "/dev-school/marks/groups/group-remedial",
          rows: [{ studentId: "aarav", name: "Aarav Test", rollNo: "1", mark: { kind: "marks", value: 14 }, note: null, blank: false }],
          elsewhere: 1,
          leftOut: [],
        }),
      ),
    );
    act(() => button(page, "Delete").click());
    expect(page.querySelector("dialog")!.textContent).toContain("The 1 mark listed here goes with it, for good, and so does any mark of the child who isn't listed.");
  });
});
