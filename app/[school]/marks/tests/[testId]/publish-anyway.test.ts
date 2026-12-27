// @vitest-environment happy-dom
// "1 child has no mark. Publish anyway?" while the teacher keeps typing (#1757). Leaving a mark's box saves it, so a
// teacher who types the last mark and presses the button at once must still find that button under the mouse.

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { releaseTest, saveMark, voice } = vi.hoisted(() => ({
  releaseTest: vi.fn(),
  saveMark: vi.fn(),
  // What Speak marks calls with a mark it heard.
  voice: {} as { save?: (studentId: string, mark: string) => Promise<string | null> },
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/app/actions/marks", () => ({ deleteTest: vi.fn(), releaseTest, saveMark, saveMarkNote: vi.fn() }));
vi.mock("./SpeakMarks", () => ({
  default: (props: { save: (studentId: string, mark: string) => Promise<string | null> }) => {
    voice.save = props.save;
    return null;
  },
}));

import type { MarkValue } from "@/lib/marks/sheet";
import type { LeftOut } from "../../read";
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
function show(diya: MarkValue, { withDiya = true, sharedBefore = false, voiceOn = false, leftOut = [] as LeftOut[] } = {}) {
  act(() =>
    root.render(
      createElement(TestSheet, {
        slug: "dev-school",
        schoolId: "school-1",
        voiceOn,
        asksNames: false,
        testId: "test-7",
        maxMarks: 20,
        state: "working",
        mine: true,
        sharedBefore,
        everPublished: false,
        testName: "Unit test 7",
        afterDelete: "/dev-school/marks",
        rows: [child("aarav", "Aarav Test", { kind: "marks", value: 12 }), ...(withDiya ? [child("diya", "Diya Test", { ...diya })] : [])],
        elsewhere: leftOut.length,
        leftOut,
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
    expect(page.textContent).toContain("No child is left without a mark.");
    await act(async () => anyway.click());
    expect(releaseTest).toHaveBeenCalledWith("dev-school", { testId: "test-7", action: "publish", confirmedBlanks: 0 });
  });

  it("with Meera Nair left off the sheet, because someone else enters her marks, it says only that every child listed has a mark (#1672)", async () => {
    show({ kind: "none" }, { leftOut: [{ studentId: "meera", name: "Meera Nair", rollNo: "2" }] });
    act(() => button("Publish").click());
    await typeAndLeave("14");
    expect(page.textContent).toContain("Every child listed has a mark.");
    expect(page.textContent).not.toContain("No child is left without a mark.");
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

describe("Publish while a mark's box holds a refused value (#1782)", () => {
  const notPublished = "Not published. Diya Test's mark was not taken: correct it first.";

  it("Tarun types 25 out of 20 in Diya's box and presses Publish anyway: nothing is published, and 14 then publishes", async () => {
    show({ kind: "none" });
    act(() => button("Publish").click());
    await typeAndLeave("25");
    await act(async () => button("Publish anyway").click());
    expect(releaseTest).not.toHaveBeenCalled();
    expect(page.textContent).toContain(notPublished);

    await typeAndLeave("14");
    expect(page.textContent).not.toContain("was not taken");
    await act(async () => button("Publish anyway").click());
    expect(releaseTest).toHaveBeenCalledWith("dev-school", { testId: "test-7", action: "publish", confirmedBlanks: 0 });
  });

  it("A refused 25 typed over Diya's 14: Publish does not publish the old mark behind it, and putting 14 back does", async () => {
    show({ kind: "marks", value: 14 });
    await typeAndLeave("25");
    await act(async () => button("Publish").click());
    expect(releaseTest).not.toHaveBeenCalled();
    expect(page.textContent).toContain(notPublished);

    await typeAndLeave("14");
    await act(async () => button("Publish").click());
    expect(releaseTest).toHaveBeenCalledTimes(1);
  });

  it("With a child still blank and a refused value in the box, Publish does not ask: it says which mark to correct", async () => {
    show({ kind: "none" });
    await typeAndLeave("-3");
    await act(async () => button("Publish").click());
    expect(page.textContent).not.toContain("Publish anyway?");
    expect(page.textContent).toContain(notPublished);
  });

  it("Another child's save refreshes the sheet while Diya's box holds 25: the 25 stays, and nothing is published without it", async () => {
    show({ kind: "none" });
    act(() => button("Publish").click());
    await typeAndLeave("25");
    show({ kind: "none" });
    expect(box().value).toBe("25");
    await act(async () => button("Publish anyway").click());
    expect(releaseTest).not.toHaveBeenCalled();
  });

  it("Tarun puts Diya's saved 14 back after a refused 25: the line about her mark goes at once", async () => {
    show({ kind: "marks", value: 14 });
    await typeAndLeave("25");
    await act(async () => button("Publish").click());
    await typeAndLeave("14");
    expect(page.textContent).not.toContain("was not taken");
  });

  it("A child with a refused value who leaves the sheet no longer holds up Publish", async () => {
    show({ kind: "none" });
    await typeAndLeave("25");
    show({ kind: "none" }, { withDiya: false });
    await act(async () => button("Publish").click());
    expect(releaseTest).toHaveBeenCalledTimes(1);
  });
});

describe("A mark corrected while its first save is still going (#1784)", () => {
  /** Types in Diya's box and presses Enter, the box keeping the keyboard. */
  async function typeAndEnter(value: string) {
    await act(async () => {
      box().focus();
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(box(), value);
      box().dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => box().dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })));
  }

  it("Tarun types 14, changes it to 15 while the 14 is saving and presses Publish: the 15 is sent, and sent before Publish", async () => {
    saveMark.mockReturnValueOnce(new Promise(() => {}));
    show({ kind: "none" });
    await typeAndEnter("14");
    await typeAndLeave("15");
    await act(async () => button("Publish").click());
    expect(saveMark.mock.calls.map((call) => call[1].mark)).toEqual(["14", "15"]);
    expect(saveMark.mock.invocationCallOrder[1]).toBeLessThan(releaseTest.mock.invocationCallOrder[0]!);
    expect(box().value).toBe("15");
  });

  it("The 14 is refused after the 15 was sent: the box keeps 15 with no refusal left under it", async () => {
    let first!: (answer: unknown) => void;
    let second!: (answer: unknown) => void;
    // One server action at a time, in the order sent: the 14 is always answered first.
    saveMark.mockReturnValueOnce(new Promise((done) => (first = done)));
    saveMark.mockReturnValueOnce(new Promise((done) => (second = done)));
    show({ kind: "none" });
    await typeAndEnter("14");
    await typeAndLeave("15");
    await act(async () => first({ ok: false, error: "That did not save." }));
    await act(async () => second({ ok: true }));
    expect(box().value).toBe("15");
    expect(page.textContent).not.toContain("That did not save.");
  });

  it("A mark typed as 14.0, with Enter and then leaving the box before it has saved, is sent once", async () => {
    saveMark.mockReturnValueOnce(new Promise(() => {}));
    show({ kind: "none" });
    await typeAndEnter("14.0");
    await act(async () => box().blur());
    expect(saveMark).toHaveBeenCalledTimes(1);
  });
});

describe("Absent pressed while a typed mark is still saving (#1792)", () => {
  const absent = () => [...page.querySelectorAll<HTMLButtonElement>("button[aria-pressed]")].at(-1)!;

  it("Tarun types 14 and presses Absent before it has saved: Absent is sent after it, and a second press does not undo it", async () => {
    saveMark.mockReturnValueOnce(new Promise(() => {}));
    saveMark.mockReturnValueOnce(new Promise(() => {}));
    show({ kind: "none" });
    await typeAndLeave("14");
    await act(async () => absent().click());
    await act(async () => absent().click());
    expect(saveMark.mock.calls.map((call) => call[1].mark)).toEqual(["14", "absent"]);
    expect(absent().getAttribute("aria-pressed")).toBe("true");
  });

  it("Once Absent has saved, pressing it again takes it off", async () => {
    show({ kind: "none" });
    await act(async () => absent().click());
    await act(async () => absent().click());
    expect(saveMark.mock.calls.map((call) => call[1].mark)).toEqual(["absent", ""]);
  });

  it("Absent taken off, a mark typed before that saved: once the first answers, Absent can be pressed again while the mark saves", async () => {
    let first!: (answer: unknown) => void;
    saveMark.mockReturnValueOnce(new Promise((done) => (first = done)));
    saveMark.mockReturnValueOnce(new Promise(() => {}));
    show({ kind: "absent" });
    await act(async () => absent().click());
    await typeAndLeave("14");
    await act(async () => first({ ok: true }));
    await act(async () => absent().click());
    expect(saveMark.mock.calls.map((call) => call[1].mark)).toEqual(["", "14", "absent"]);
  });
});

const absentButton = () => [...page.querySelectorAll<HTMLButtonElement>("button[aria-pressed]")].at(-1)!;
const aaravBox = () => page.querySelector<HTMLInputElement>("#mark-aarav")!;
async function type(into: HTMLInputElement, value: string) {
  await act(async () => {
    into.focus();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(into, value);
    into.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
/** A mouse press on the question's button from inside a box, in a browser's order: the press begins, the box is left, then the click. */
async function pressFrom(from: HTMLInputElement, value: string) {
  await type(from, value);
  const at = button("Publish");
  await act(async () => {
    at.dispatchEvent(new Event("pointerdown", { bubbles: true }));
  });
  await act(async () => from.blur());
  await act(async () => {
    at.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }));
  });
}

describe("A mark cleared just before the press (part 59's review of #1799)", () => {
  it("Tarun clears Diya's mark and presses Publish from inside the box: nothing is published, and the question says a child has no mark", async () => {
    show({ kind: "none" });
    act(() => button("Publish").click());
    await typeAndLeave("14");
    await pressFrom(box(), "");
    expect(releaseTest).not.toHaveBeenCalled();
    expect(page.textContent).toContain("1 child has no mark. Publish anyway?");
  });

  it("The question says 1 and he clears another mark as he presses: it asks about 2, and the next press publishes", async () => {
    show({ kind: "none" });
    act(() => button("Publish").click());
    await pressFrom(aaravBox(), "");
    expect(releaseTest).not.toHaveBeenCalled();
    expect(page.textContent).toContain("2 children have no mark. Publish anyway?");
    await pressFrom(box(), "14");
    expect(releaseTest).toHaveBeenCalledWith("dev-school", { testId: "test-7", action: "publish", confirmedBlanks: 1 });
  });
});

describe("What the teacher sees and presses after a refused value (part 59's review of #1799)", () => {
  it("Tarun says the 14 Diya already has after typing 25: the box shows 14 again and Publish goes", async () => {
    show({ kind: "marks", value: 14 }, { voiceOn: true });
    await typeAndLeave("25");
    await act(async () => {
      await voice.save!("diya", "14");
    });
    expect(box().value).toBe("14");
    await act(async () => button("Publish").click());
    expect(releaseTest).toHaveBeenCalledTimes(1);
  });

  it("After one stopped Publish is put right, typing a half mark does not bring Not published back", async () => {
    show({ kind: "marks", value: 14 });
    await typeAndLeave("25");
    await act(async () => button("Publish").click());
    await typeAndLeave("14");
    await type(aaravBox(), "14.");
    expect(page.textContent).not.toContain("Not published");
  });

  it("Diya's saved 14 typed back as 14.0 after a refused 25 takes the red line away", async () => {
    show({ kind: "marks", value: 14 });
    await typeAndLeave("25");
    await typeAndLeave("14.0");
    expect(page.querySelectorAll("[role=alert]")).toHaveLength(0);
  });

  it("Tarun takes Absent off, types 14 and presses Absent again before any answer: all three are sent, Absent last", async () => {
    saveMark.mockReturnValueOnce(new Promise(() => {}));
    saveMark.mockReturnValueOnce(new Promise(() => {}));
    show({ kind: "absent" });
    await act(async () => absentButton().click());
    await typeAndLeave("14");
    await act(async () => absentButton().click());
    expect(saveMark.mock.calls.map((call) => call[1].mark)).toEqual(["", "14", "absent"]);
  });

  it("A second Absent press after the typed mark has answered, but before Absent has, does not take Absent off", async () => {
    let first!: (answer: unknown) => void;
    saveMark.mockReturnValueOnce(new Promise((done) => (first = done)));
    saveMark.mockReturnValueOnce(new Promise(() => {}));
    show({ kind: "none" });
    await typeAndLeave("14");
    await act(async () => absentButton().click());
    await act(async () => first({ ok: true }));
    await act(async () => absentButton().click());
    expect(saveMark.mock.calls.map((call) => call[1].mark)).toEqual(["14", "absent"]);
  });

  it("Absent pressed over a refused 25 no longer holds up Publish", async () => {
    show({ kind: "none" });
    await typeAndLeave("25");
    await act(async () => absentButton().click());
    await act(async () => button("Publish").click());
    expect(releaseTest).toHaveBeenCalledTimes(1);
  });

  it("A test parents saw before: Publish & share does not go over a refused value", async () => {
    show({ kind: "marks", value: 14 }, { sharedBefore: true });
    await typeAndLeave("25");
    await act(async () => button("Publish & share").click());
    expect(releaseTest).not.toHaveBeenCalled();
  });

  it("A test parents saw before: with no child left blank the question's button still says Publish & share", async () => {
    show({ kind: "none" }, { sharedBefore: true });
    act(() => button("Publish & share").click());
    await typeAndLeave("14");
    expect(button("Publish").querySelector("span > span:not([aria-hidden])")!.textContent).toBe("Publish & share");
  });
});
