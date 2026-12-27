// @vitest-environment happy-dom
// Speak marks on the page: what the teacher reads when a mark was not caught whole (#1863), and which mark or question
// a half cut off by a pause takes back. The words come as the Speak control hands them over; no microphone is opened.

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { saveMark, askMeant, control } = vi.hoisted(() => ({
  saveMark: vi.fn(),
  askMeant: vi.fn(),
  // `names` is what the Speak control is given to send with each piece.
  control: { state: "on", onWords: (() => false) as (words: string) => boolean, names: [] as string[] },
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/app/actions/marks", () => ({ deleteTest: vi.fn(), releaseTest: vi.fn(), saveMark, saveMarkNote: vi.fn() }));
vi.mock("@/lib/speech/ask-meant", () => ({ askMeant }));
vi.mock("@/components/speech/useSpeak", () => ({
  useSpeak: ({ onWords, names }: { onWords: (words: string) => boolean; names: string[] }) => {
    control.onWords = onWords;
    control.names = names;
    return { state: control.state, problem: null, start: vi.fn(), stop: vi.fn() };
  },
}));

import type { MarkValue } from "@/lib/marks/sheet";
import type { LeftOut } from "../../read";
import TestSheet from "./TestSheet";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let page: HTMLDivElement;

const ROWS = ["Aadhya Menon", "Bikash Gogoi", "Harsh Verma", "Aarav Sharma", "Aarav Gupta"].map((name, i) => ({ studentId: `child-${i + 1}`, name, rollNo: String(i + 1), mark: { kind: "none" } as MarkValue, note: null, blank: false }));
const draw = (rows = ROWS, leftOut: LeftOut[] = []) =>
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
        elsewhere: leftOut.length,
        leftOut,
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
/** The row marked "Next", which roll order fills with the next mark said. */
const nextRow = () => page.querySelector('li[aria-current="step"]');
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

  // "Add tests and enter marks" taken away from Mrs Sharma for 3-B, in her group of 3-A and 3-B: these are 3-B's.
  describe("with children of the class whose marks someone else enters (#1672)", () => {
    const [AADHYA, , HARSH] = ROWS;
    const NAIR = { studentId: "nair", name: "Harsh Nair", rollNo: "9" };
    const MEERA = { studentId: "meera", name: "Meera Nair", rollNo: "10" };
    const STOPPED = `Roll order has stopped, because a child is no longer on this sheet. Say "roll order" to start it again.`;
    const buttons = () => [...page.querySelectorAll('ul[aria-live="polite"] button')].map((b) => b.textContent);
    beforeEach(() => draw([AADHYA!, HARSH!], [NAIR, MEERA]));

    it("asks which Harsh when Harsh Nair isn't listed, saves nothing, offers only Harsh Verma and says why", async () => {
      await say("Harsh eighteen");
      expect(saveMark).not.toHaveBeenCalled();
      expect(boxOf("Harsh Verma").value).toBe("");
      expect(lines()).toEqual([`Which child is "harsh eighteen"? Choose, or say the full name and the mark again. You don't enter Harsh Nair's marks.`]);
      expect(buttons()).toEqual(["Harsh Verma, roll 3"]);
      await press("Harsh Verma, roll 3");
      expect(boxOf("Harsh Verma").value).toBe("18");
    });

    it("says that she doesn't enter Meera Nair's marks, saves nothing and asks no model who was meant", async () => {
      await say("Meera eighteen");
      expect(lines()).toEqual(["Nothing was saved. You don't enter Meera Nair's marks."]);
      await say("Nair twenty");
      expect(lines()[0]).toBe("Nothing was saved. You don't enter Harsh Nair's or Meera Nair's marks.");
      expect(buttons()).toEqual([]);
      expect(saveMark).not.toHaveBeenCalled();
      expect(askMeant).not.toHaveBeenCalled();
    });

    it("names Harsh Nair beside the offer when the model thinks a misheard name may be his or Harsh Verma's, and never offers him", async () => {
      askMeant.mockResolvedValue([[{ id: "child-3", name: "Harsh Verma" }, { id: "nair", name: "Harsh Nair" }]]);
      await say("Hashik eighteen");
      expect(lines()).toEqual([`Did you mean Harsh Verma? Rahat heard "hashik eighteen". You don't enter Harsh Nair's marks.`]);
      expect(buttons()).toEqual(["Harsh Verma, roll 3"]);
      askMeant.mockResolvedValue([[{ id: "child-3", name: "Harsh Verma" }]]);
      await say("Hashik nineteen");
      expect(lines()[0]).toBe(`Did you mean Harsh Verma? Rahat heard "hashik nineteen".`);
      askMeant.mockResolvedValue([[{ id: "nair", name: "Harsh Nair" }]]);
      await say("Hashik twenty");
      expect(lines()[0]).toBe(`No child on this sheet matches "hashik twenty". Say the name again.`);
      expect(saveMark).not.toHaveBeenCalled();
    });

    it("goes past them in roll order, and says every child has a mark when the listed ones do", async () => {
      await say("roll order", "eighteen");
      expect(lines().slice(0, 2)).toEqual(["Aadhya Menon: 18", "Next in roll order: Aadhya Menon."]);
      await say("nineteen");
      expect([boxOf("Aadhya Menon").value, boxOf("Harsh Verma").value]).toEqual(["18", "19"]);
      await say("roll order");
      expect(lines()[0]).toBe("Every child in roll order has a mark.");
    });

    it("in roll order gives Harsh Verma's mark to nobody else once his marks are taken away from her while she speaks", async () => {
      // Aadhya has no paper: typing her mark and clearing it again leaves the place at Harsh.
      await say("roll order");
      await type("Aadhya Menon", "30");
      await type("Aadhya Menon", "");
      expect(nextRow()).toBe(boxOf("Harsh Verma").closest("li"));
      await draw([AADHYA!], [HARSH!, NAIR, MEERA]);
      expect(nextRow()).toBeNull();
      expect(lines()[0]).toBe(STOPPED);
      await draw([AADHYA!], [NAIR, MEERA]);
      expect(lines().filter((l) => l === STOPPED)).toHaveLength(1);
      saveMark.mockClear();
      await say("eighteen");
      expect(lines()[0]).toBe(`Didn't catch whose mark "eighteen" is. Say the name and the mark.`);
      expect(boxOf("Aadhya Menon").value).toBe("");
      expect(saveMark).not.toHaveBeenCalled();
      // "Roll order" again starts from the top of the sheet as it is now.
      await say("roll order");
      expect(nextRow()).toBe(boxOf("Aadhya Menon").closest("li"));
    });

    it("says that roll order has stopped also when the place was past the last child, and nothing when it was never started", async () => {
      await draw([AADHYA!, HARSH!], [NAIR, MEERA]);
      await say("Aadhya eighteen");
      await draw([AADHYA!], [HARSH!, NAIR, MEERA]);
      expect(lines()).toEqual(["Aadhya Menon: 18"]);
      await draw([AADHYA!, HARSH!], [NAIR, MEERA]);
      // Harsh Verma, the last, first: Aadhya still needs her mark, and roll order has no next child.
      await say("roll order", "Harsh Verma nineteen");
      expect(nextRow()).toBeNull();
      await draw([AADHYA!], [HARSH!, NAIR, MEERA]);
      expect(lines()[0]).toBe(STOPPED);
    });

    it("says that roll order has stopped when \"undo\" took it back to a child who had left the sheet", async () => {
      await draw([AADHYA!, HARSH!], [NAIR, MEERA]);
      await say("roll order", "eighteen", "nineteen");
      await draw([AADHYA!], [HARSH!, NAIR, MEERA]);
      await say("roll order", "undo");
      saveMark.mockClear();
      await say("seventeen");
      expect(lines().slice(0, 2)).toEqual(["Nothing was saved. You don't enter Harsh Verma's marks.", STOPPED]);
      expect(saveMark).not.toHaveBeenCalled();
    });

    it("says \"Vijay\" matches no child when only Vinay Rao, who isn't listed, has a name like it, and asks who was meant", async () => {
      await draw([AADHYA!, HARSH!], [NAIR, { studentId: "vinay", name: "Vinay Rao", rollNo: "11" }]);
      await say("Vijay eighteen");
      expect(lines()).toEqual([`No child on this sheet matches "vijay eighteen". Say the name again.`]);
      expect(askMeant).toHaveBeenCalled();
      expect(saveMark).not.toHaveBeenCalled();
    });

    it("sends their names with what she says too, so they are heard as they are written", () => {
      expect(control.names).toEqual(["Aadhya Menon", "Harsh Verma", "Harsh Nair", "Meera Nair"]);
    });
  });
});
