// @vitest-environment happy-dom
// Speak marks on the page: what the teacher reads when a mark was not caught whole (#1863), and which mark or question
// a half cut off by a pause takes back. The words come as the Speak control hands them over; no microphone is opened.

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { saveMark, askMeant, control } = vi.hoisted(() => ({
  saveMark: vi.fn(),
  askMeant: vi.fn(),
  control: { state: "on", onWords: (() => false) as (words: string) => boolean },
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/app/actions/marks", () => ({ deleteTest: vi.fn(), releaseTest: vi.fn(), saveMark, saveMarkNote: vi.fn() }));
vi.mock("@/lib/speech/ask-meant", () => ({ askMeant }));
vi.mock("@/components/speech/useSpeak", () => ({
  useSpeak: ({ onWords }: { onWords: (words: string) => boolean }) => {
    control.onWords = onWords;
    return { state: control.state, problem: null, start: vi.fn(), stop: vi.fn() };
  },
}));

import type { MarkValue } from "@/lib/marks/sheet";
import TestSheet from "./TestSheet";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let page: HTMLDivElement;

const ROWS = ["Aadhya Menon", "Bikash Gogoi", "Harsh Verma", "Aarav Sharma", "Aarav Gupta"].map((name, i) => ({ studentId: `child-${i + 1}`, name, rollNo: String(i + 1), mark: { kind: "none" } as MarkValue, note: null, blank: false }));
const draw = (rows = ROWS) =>
  act(async () =>
    root.render(
      createElement(TestSheet, {
        slug: "dev-school",
        schoolId: "school-1",
        voiceOn: true,
        asksNames: true,
        testId: "test-7",
        maxMarks: 50,
        state: "working",
        mine: true,
        sharedBefore: false,
        everPublished: false,
        testName: "Unit test 7",
        afterDelete: "/dev-school/marks",
        rows,
      }),
    ),
  );

beforeEach(async () => {
  page = document.createElement("div");
  document.body.append(page);
  root = createRoot(page);
  control.state = "on";
  saveMark.mockResolvedValue({ ok: true });
  askMeant.mockResolvedValue(null);
  await draw();
});

afterEach(() => {
  act(() => root.unmount());
  page.remove();
  vi.resetAllMocks();
});

/** She says each piece, with a pause after it. */
async function say(...pieces: string[]) {
  for (const words of pieces) await act(async () => void control.onWords(words));
}
/** The rows as the server sends them once these marks are saved. */
const sends = (saved: Record<string, number>) => draw(ROWS.map((r) => (r.name in saved ? { ...r, mark: { kind: "marks", value: saved[r.name]! } } : r)));
/** "Speak marks" pressed again: the control opens the microphone, then listens. */
async function pressAgain() {
  for (const state of ["off", "starting", "on"]) {
    control.state = state;
    await draw();
  }
}
const boxOf = (name: string) => page.querySelector<HTMLInputElement>(`#mark-${ROWS.find((r) => r.name === name)!.studentId}`)!;
async function type(name: string, value: string) {
  await act(async () => {
    boxOf(name).focus();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(boxOf(name), value);
    boxOf(name).dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => boxOf(name).blur());
}
const press = (words: string, nth = 0) => act(async () => [...page.querySelectorAll("button")].filter((b) => b.textContent === words)[nth]!.click());
/** What Rahat wrote beside the sheet, newest first. */
const lines = () => [...page.querySelectorAll('ul[aria-live="polite"] li p')].map((p) => p.textContent);

describe("Speak marks on the page", () => {
  it("leaves the box empty and says which words it did not catch whole", async () => {
    await say("Harsh twenty three quarters");
    expect(boxOf("Harsh Verma").value).toBe("");
    expect(lines()).toEqual([`Harsh Verma: Didn't catch the whole mark in "twenty three quarters". Say the name and the mark again.`]);
  });

  it("takes a mark back when a pause cut its half off, and says so", async () => {
    await say("Harsh twenty");
    expect(boxOf("Harsh Verma").value).toBe("20");
    await say("and a half");
    expect(boxOf("Harsh Verma").value).toBe("");
    expect(lines()).toEqual([`Harsh Verma: Didn't catch the whole mark in "and a half". Say the name and the mark again.`, "Took back Harsh Verma's mark.", "Harsh Verma: 20"]);
  });

  it("leaves a mark typed over since as she typed it", async () => {
    await say("Harsh twenty");
    await type("Harsh Verma", "20.5");
    await say("and a half");
    expect(boxOf("Harsh Verma").value).toBe("20.5");
  });

  it("joins no half to a mark from before she pressed the button again", async () => {
    await say("roll order", "twenty");
    await pressAgain();
    await say("three quarters");
    expect([boxOf("Aadhya Menon").value, boxOf("Bikash Gogoi").value]).toEqual(["20", "0.75"]);
  });

  it("leaves Harsh's saved 18 when his 20 never reached Rahat", async () => {
    await say("Harsh 18, Bikash 30");
    await sends({ "Harsh Verma": 18, "Bikash Gogoi": 30 });
    saveMark.mockRejectedValueOnce(new Error("offline"));
    await say("Harsh twenty");
    expect(boxOf("Harsh Verma").value).toBe("18");
    await say("and a half");
    expect(boxOf("Harsh Verma").value).toBe("18");
  });

  it("takes Harsh's 20 back when it was the 18 said before it that never reached Rahat", async () => {
    let fail = () => {};
    saveMark.mockReturnValueOnce(new Promise((resolve) => (fail = () => resolve({ ok: false, error: "Couldn't reach Rahat just now. Try again." }))));
    await say("Harsh 18", "Harsh twenty");
    await sends({ "Harsh Verma": 20 });
    await act(async () => fail());
    expect(boxOf("Harsh Verma").value).toBe("20");
    await say("and a half");
    // As after "undo": the box goes back to what it held before the 20.
    expect(boxOf("Harsh Verma").value).toBe("18");
    expect(lines()).toContain("Took back Harsh Verma's mark.");
  });

  describe("with two Aaravs, after \"Aarav ten\" and \"Aarav twenty\"", () => {
    const choices = () => [...page.querySelectorAll('ul[aria-live="polite"] button')].length;

    it("clears the question that holds the 20 when she taps a child for the ten and then says \"and a half\"", async () => {
      await say("Aarav ten", "Aarav twenty");
      // The newest question comes first: the ten's children are the second pair.
      await press("Aarav Sharma, roll 4", 1);
      await say("and a half");
      expect(choices()).toBe(0);
      expect([boxOf("Aarav Sharma").value, boxOf("Aarav Gupta").value]).toEqual(["10", ""]);
    });

    it("takes the 20 back when she tapped for both first", async () => {
      await say("Aarav ten", "Aarav twenty");
      await press("Aarav Sharma, roll 4", 1);
      await press("Aarav Gupta, roll 5");
      expect(boxOf("Aarav Gupta").value).toBe("20");
      await say("and a half");
      expect([boxOf("Aarav Sharma").value, boxOf("Aarav Gupta").value]).toEqual(["10", ""]);
    });

    it("takes back the 22 she tapped for, and no other line, when \"quarters\" comes after \"twenty two and three\"", async () => {
      await say("Harsh sixty", "Aarav twenty two and three");
      await press("Aarav Sharma, roll 4");
      expect(boxOf("Aarav Sharma").value).toBe("22");
      await say("quarters");
      expect([boxOf("Aarav Sharma").value, boxOf("Aarav Gupta").value]).toEqual(["", ""]);
      expect(lines()[0]).toBe(`Aarav Sharma: Didn't catch the whole mark in "quarters". Say the name and the mark again.`);
      expect(lines().filter((l) => l?.startsWith("Harsh Verma"))).toHaveLength(1);
    });

    it("leaves a mark she tapped for from an older question when \"quarters\" belongs to a newer one", async () => {
      await say("Aarav ten", "Aarav twenty two and three");
      await press("Aarav Sharma, roll 4", 1);
      await say("quarters");
      expect([boxOf("Aarav Sharma").value, boxOf("Aarav Gupta").value, choices()]).toEqual(["10", "", 0]);
    });

    it("leaves the mark she tapped for when \"quarters\" belongs to the same mark of another child", async () => {
      await say("Aarav twenty two", "Harsh twenty two and three");
      await press("Aarav Sharma, roll 4");
      await say("quarters");
      expect([boxOf("Aarav Sharma").value, boxOf("Harsh Verma").value]).toEqual(["22", ""]);
    });

    it("leaves the mark she tapped for from one question when \"quarters\" belongs to another with the same mark", async () => {
      await say("Aarav twenty two", "Aarav twenty two and three");
      // The newest question comes first: the first "twenty two" is the second pair.
      await press("Aarav Sharma, roll 4", 1);
      await say("quarters");
      expect([boxOf("Aarav Sharma").value, boxOf("Aarav Gupta").value, choices()]).toEqual(["22", "", 0]);
      expect(lines()).not.toContain("Took back Aarav Sharma's mark.");
    });

    it("takes back the mark she tapped for from the newer of two questions with the same mark, and leaves the older one", async () => {
      await say("Aarav twenty two", "Aarav twenty two and three");
      await press("Aarav Sharma, roll 4");
      await say("quarters");
      expect([boxOf("Aarav Sharma").value, boxOf("Aarav Gupta").value, choices()]).toEqual(["", "", 2]);
    });

    it("keeps the line that says another child's mark was not saved when \"quarters\" clears the question before it", async () => {
      let fail = () => {};
      saveMark.mockReturnValueOnce(new Promise((resolve) => (fail = () => resolve({ ok: false, error: "Couldn't reach Rahat just now. Try again." }))));
      await say("Harsh 40", "Aarav twenty two and three");
      await act(async () => fail());
      await say("quarters");
      expect(choices()).toBe(0);
      expect(lines()).toContain("Harsh Verma's mark wasn't saved. Couldn't reach Rahat just now. Try again.");
    });

    it("clears the line \"quarters\" belongs to when it says a name is not on the sheet, a mark is too high, or a figure was not placed", async () => {
      for (const [heard, line] of [
        ["Swavik twenty two and three", /swavik/],
        ["Aarav sixty, three", /sixty/],
        ["Aarav twenty two and three, two", /"three"/],
      ] as const) {
        await say(heard);
        expect([heard, lines().filter((l) => line.test(l!)).length]).toEqual([heard, 1]);
        await say("quarters");
        expect([heard, lines().filter((l) => line.test(l!)).length]).toEqual([heard, 0]);
      }
    });

    it("clears no other child's line when the question before \"quarters\" has already left the page", async () => {
      const fails: (() => void)[] = [];
      saveMark.mockImplementation(() => new Promise((resolve) => fails.push(() => resolve({ ok: false, error: "Couldn't reach Rahat just now. Try again." }))));
      // Eight lines stay on the page: these push the question off it.
      await say(...["31", "32", "33", "34", "35", "36"].map((mark) => `Harsh ${mark}`), "Bikash 40", "Aadhya 41", "Aarav twenty two and three");
      for (const fail of fails) await act(async () => fail());
      expect(choices()).toBe(0);
      await say("quarters");
      expect(lines()).toContain("Bikash Gogoi's mark wasn't saved. Couldn't reach Rahat just now. Try again.");
    });

    it("clears the question, not a line about another child's mark that came in after it", async () => {
      let fail = () => {};
      saveMark.mockReturnValueOnce(new Promise((resolve) => (fail = () => resolve({ ok: false, error: "Couldn't reach Rahat just now. Try again." }))));
      await say("Harsh 18", "Aarav twenty");
      await act(async () => fail());
      await say("and a half");
      expect(choices()).toBe(0);
      expect(lines()).toContain("Harsh Verma's mark wasn't saved. Couldn't reach Rahat just now. Try again.");
    });
  });
});
