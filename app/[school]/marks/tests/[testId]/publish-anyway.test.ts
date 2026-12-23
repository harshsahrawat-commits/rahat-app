// @vitest-environment happy-dom
// "1 child has no mark. Publish anyway?" while the teacher keeps typing (#1757). Leaving a mark's box saves it, so a
// teacher who types the last mark and presses the button at once must still find that button under the mouse.

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { releaseTest, saveMark } = vi.hoisted(() => ({ releaseTest: vi.fn(), saveMark: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/app/actions/marks", () => ({ deleteTest: vi.fn(), releaseTest, saveMark, saveMarkNote: vi.fn() }));

import type { MarkValue } from "@/lib/marks/sheet";
import TestSheet from "./TestSheet";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let page: HTMLDivElement;

beforeEach(() => {
  page = document.createElement("div");
  document.body.append(page);
  root = createRoot(page);
  saveMark.mockResolvedValue({ ok: true });
  releaseTest.mockResolvedValue({ ok: true });
});

afterEach(() => {
  act(() => root.unmount());
  page.remove();
  vi.resetAllMocks();
});

const child = (studentId: string, name: string, mark: MarkValue) => ({ studentId, name, rollNo: null, mark, note: null, blank: false });
function show(diya: MarkValue) {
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
        testName: "Unit test 7",
        afterDelete: "/dev-school/marks",
        rows: [child("aarav", "Aarav Test", { kind: "marks", value: 12 }), child("diya", "Diya Test", diya)],
      }),
    ),
  );
}

const button = (words: string) => [...page.querySelectorAll("button")].find((b) => (b.textContent ?? "").includes(words))!;
const box = () => page.querySelector<HTMLInputElement>("#mark-diya")!;
/** Types in Diya's box and leaves it, as a press elsewhere does: the box's own blur saves the mark. */
async function typeAndLeave(value: string) {
  await act(async () => {
    box().focus();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(box(), value);
    box().dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => box().blur());
}

describe("Publish anyway while the teacher keeps typing (#1757)", () => {
  it("Tarun types the last missing mark and presses the button at once: the same button is still there, and one press publishes", async () => {
    show({ kind: "none" });
    act(() => button("Publish").click());
    const anyway = button("Publish anyway");
    expect(page.textContent).toContain("1 child has no mark. Publish anyway?");

    await typeAndLeave("14");

    expect(anyway.isConnected).toBe(true);
    expect(page.textContent).not.toContain("has no mark");
    await act(async () => anyway.click());
    expect(releaseTest).toHaveBeenCalledWith("dev-school", { testId: "test-7", action: "publish", confirmedBlanks: 0 });
  });

  it("A mark refused while Publish is on its way, then typed again: the question no longer says a child has no mark", async () => {
    let refuse!: (answer: unknown) => void;
    let answer!: (answer: unknown) => void;
    saveMark.mockReturnValueOnce(new Promise((done) => (refuse = done)));
    releaseTest.mockReturnValueOnce(new Promise((done) => (answer = done)));
    show({ kind: "none" });
    await typeAndLeave("14");
    await act(async () => button("Publish").click());
    await act(async () => refuse({ ok: false, error: "That did not save." }));
    await act(async () => answer({ ok: false, error: "", blanks: 1 }));
    expect(page.textContent).toContain("1 child has no mark. Publish anyway?");

    await typeAndLeave("15");

    expect(page.textContent).not.toContain("1 child has no mark");
  });
});
