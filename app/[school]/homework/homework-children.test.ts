// @vitest-environment happy-dom
// "Not done" beside a child (docs/homework.md): each tap is kept at once, so
// what Rahat holds in the end is what the boxes show, also when Mrs Rao taps
// quickly, taps the wrong child, loses the connection for a moment, or leaves
// while a tap is still on its way.

import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Answer = { ok: true } | { ok: false; error: string };
const { refresh, changeHomework, deleteHomework } = vi.hoisted(() => ({ refresh: vi.fn(), changeHomework: vi.fn(), deleteHomework: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/app/actions/homework", () => ({ setHomework: vi.fn(), changeHomework, deleteHomework }));

import HomeworkChildren from "./HomeworkChildren";
import HomeworkForm from "./HomeworkForm";
import OneAtATime from "./OneAtATime";
import type { HomeworkChild } from "./read";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const DEV = { id: "dev", name: "Dev Nair", rollNo: "4", notDone: false, handedIn: null };
const RIYA = { id: "riya", name: "Riya Sharma", rollNo: "9", notDone: false, handedIn: null };
const PHOTO = { at: "2027-01-07T04:30:00Z", changedAt: null, files: [{ id: "g1", name: "Page 12.jpg" }] };
const NO_REACH = "Couldn't reach Rahat just now. Try again.";

/** The taps sent, in order, each answered by hand; `fail` is an answer that never came back. */
let sent: { url: string; keepalive: boolean; studentId: string; notDone: boolean; answer: (result: Answer) => void; fail: () => void }[];
let page: HTMLElement;
let root: ReturnType<typeof createRoot>;
/** Each test opens a page the server drew at a moment of its own. */
let drawnAt = Date.UTC(2027, 0, 7, 9);

const days = { first: "2027-01-08", yearAhead: false, last: "2027-03-31", closed: {} };
const SHEET = { fileId: "f-1", name: "Page 12.pdf" };
/** The page as the server drew it at a moment: the form on the left, the children on the right. */
const draw = (at: number, children: readonly HomeworkChild[] = [DEV, RIYA], id = "h-1", mayMark = true) =>
  act(async () =>
    root.render(
      createElement(
        OneAtATime,
        null,
        createElement(HomeworkForm, {
          slug: "sunrise",
          back: "/sunrise/homework",
          mode: "change",
          of: { id: "g-hindi-4a", label: "Hindi, 4-A", days },
          piece: { id, body: "Write page 12 again", dueOn: "2027-01-07", changedAt: null, files: [SHEET] },
          handedIn: 0,
        }),
        createElement(HomeworkChildren, { slug: "sunrise", homeworkId: id, childrenOfIt: children, drawnAt: at, mayMark }),
      ),
    ),
  );
async function open(at: number, children?: readonly HomeworkChild[], id?: string) {
  page = document.createElement("div");
  document.body.append(page);
  root = createRoot(page);
  await draw(at, children, id);
}
function leave() {
  act(() => root.unmount());
  page.remove();
}
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["setTimeout"] });
  sent = [];
  refresh.mockClear();
  changeHomework.mockReset();
  deleteHomework.mockReset();
  vi.stubGlobal("fetch", (url: string, init: RequestInit) => {
    const { studentId, notDone } = JSON.parse(String(init.body)) as { studentId: string; notDone: boolean };
    return new Promise<Response>((answer, reject) =>
      sent.push({
        url,
        keepalive: init.keepalive === true,
        studentId,
        notDone,
        // Rahat says when it held the mark: a moment after the page was drawn.
        answer: (result) => answer(Response.json(result.ok ? { ...result, at: drawnAt + sent.length } : result)),
        fail: () => reject(new TypeError("Failed to fetch")),
      }),
    );
  });
  await open((drawnAt += 60_000));
});
afterEach(() => {
  leave();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const box = (child: { name: string }) =>
  [...page.querySelectorAll("li")].find((li) => li.textContent!.includes(child.name))!.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
const tap = (child: { name: string }) => act(async () => box(child).click());
/** Rahat's answer to the tap sent as the nth, and everything that follows from it. */
const answers = (nth: number, result: Answer = { ok: true }) =>
  act(async () => {
    sent[nth]!.answer(result);
    await vi.advanceTimersByTimeAsync(0);
  });
/** No answer to the nth, and the pause before Rahat is asked again. */
const lost = (nth: number) =>
  act(async () => {
    sent[nth]!.fail();
    await vi.advanceTimersByTimeAsync(10_000);
  });
const says = () => [...page.querySelectorAll('[role="status"]')].at(-1)!.textContent;
const reasons = () => [...page.querySelectorAll('[role="alert"]')].map((p) => p.textContent);
const taps = () => sent.map((s) => [s.studentId, s.notDone]);
/** Types into a box as a person does, so React hears of it. */
const type = (field: HTMLInputElement | HTMLTextAreaElement, value: string) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), "value")!.set!.call(field, value);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
const words = () => page.querySelector("textarea")!;
const dueDay = () => page.querySelector<HTMLInputElement>('input[type="date"]')!;
const save = () => act(async () => page.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
const press = (label: string, within: ParentNode = page) =>
  act(async () => [...within.querySelectorAll("button")].find((b) => (b.getAttribute("aria-label") ?? b.textContent) === label)!.click());
/** Whether the browser asks before it leaves the page. */
const asksBeforeLeaving = () => !window.dispatchEvent(new Event("beforeunload", { cancelable: true }));

describe("Marking a child Not done", () => {
  it("Mrs Rao taps Dev by mistake and taps him again at once: he ends without a mark, on the screen and in Rahat", async () => {
    await tap(DEV);
    await tap(DEV);
    expect(box(DEV).checked).toBe(false);
    await answers(0);
    expect(taps()).toEqual([["dev", true], ["dev", false]]);
    await answers(1);
    expect(box(DEV).checked).toBe(false);
    expect(says()).toBe("Saved.");
  });

  it("she taps Dev by mistake and at once again, and the first answer is lost although Rahat kept the mark: the mark is taken back all the same", async () => {
    await tap(DEV);
    await tap(DEV);
    await lost(0);
    expect(taps()).toEqual([["dev", true], ["dev", false]]);
    await answers(1);
    expect(box(DEV).checked).toBe(false);
    expect([says(), reasons()]).toEqual(["Saved.", []]);
  });

  it("the connection drops for a moment as she marks Dev: Rahat is asked again, and he ends marked with nothing said", async () => {
    await tap(DEV);
    await lost(0);
    expect(says()).toBe("Saving…");
    await answers(1);
    expect(taps()).toEqual([["dev", true], ["dev", true]]);
    expect(box(DEV).checked).toBe(true);
    expect([says(), reasons()]).toEqual(["Saved.", []]);
  });

  it("while a mark is on its way the list says so and the browser asks before leaving; once all are kept it does neither, and every page reads the marks again", async () => {
    expect(asksBeforeLeaving()).toBe(false);
    await tap(DEV);
    await tap(RIYA);
    expect(says()).toBe("Saving…");
    expect(asksBeforeLeaving()).toBe(true);
    await answers(0);
    expect(says()).toBe("Saving…");
    expect(asksBeforeLeaving()).toBe(true);
    expect(refresh).not.toHaveBeenCalled();
    await answers(1);
    expect(says()).toBe("Saved.");
    expect(asksBeforeLeaving()).toBe(false);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("she marks both and presses Marks in the side menu while the list still says Saving: both reach Rahat, each to the homework's own address, also one that is lost at first", async () => {
    await tap(DEV);
    await tap(RIYA);
    leave();
    expect(sent.map((s) => [s.url, s.keepalive])).toEqual([
      ["/api/homework/h-1/not-done", true],
      ["/api/homework/h-1/not-done", true],
    ]);
    await answers(0);
    await lost(1);
    expect(taps()).toEqual([["dev", true], ["riya", true], ["riya", true]]);
    await answers(2);
    await open((drawnAt += 60_000));
  });

  it("Mrs Rao marks Dev, opens Marks and presses the browser's Back: the page comes back as it was first drawn, and Dev's box still shows the mark", async () => {
    await tap(DEV);
    await answers(0);
    leave();
    await open(drawnAt);
    expect([box(DEV).checked, box(RIYA).checked]).toEqual([true, false]);
    // So one tap takes it back, and is not sent as the same mark again.
    await tap(DEV);
    expect(sent.map((s) => s.notDone)).toEqual([true, false]);
    await answers(1);
    // A page drawn afresh shows what it was drawn with.
    leave();
    await open((drawnAt += 60_000));
    expect(box(DEV).checked).toBe(false);
  });

  describe("she leaves the page before Dev's mark has its answer, and comes back with the browser's Back", () => {
    it("the page goes on with the same tap: she takes it off, and nothing is sent after that, so his family reads no mark", async () => {
      await tap(DEV);
      // The answer is lost, and Rahat is asked again after a pause.
      await act(async () => {
        sent[0]!.fail();
        await vi.advanceTimersByTimeAsync(0);
      });
      leave();
      await open(drawnAt);
      expect([box(DEV).checked, says(), asksBeforeLeaving()]).toEqual([true, "Saving…", true]);
      await tap(DEV);
      await act(async () => void (await vi.advanceTimersByTimeAsync(10_000)));
      expect(taps()).toEqual([["dev", true], ["dev", false]]);
      await answers(1);
      await act(async () => void (await vi.advanceTimersByTimeAsync(10_000)));
      expect(taps()).toHaveLength(2);
      expect([box(DEV).checked, says()]).toEqual([false, "Saved."]);
    });

    it("no answer ever comes: the page she came back to turns his box back and says why", async () => {
      await tap(DEV);
      leave();
      await open(drawnAt);
      for (const nth of [0, 1, 2]) await lost(nth);
      expect(taps()).toHaveLength(3);
      expect(box(DEV).checked).toBe(false);
      expect(reasons()).toEqual([NO_REACH]);
    });

    it("she comes back only after Rahat gave up: his box is empty and the reason stands beside him, until she leaves again", async () => {
      await tap(DEV);
      leave();
      for (const nth of [0, 1, 2]) await lost(nth);
      await open(drawnAt);
      expect(box(DEV).checked).toBe(false);
      expect(reasons()).toEqual([NO_REACH]);
      leave();
      await open(drawnAt);
      expect(reasons()).toEqual([]);
    });

    it("she presses Save on the page she came back to: the words wait for the mark there too", async () => {
      changeHomework.mockResolvedValue({ ok: false, error: NO_REACH });
      await tap(DEV);
      leave();
      await open(drawnAt);
      await save();
      expect(changeHomework).not.toHaveBeenCalled();
      await answers(0);
      expect(changeHomework).toHaveBeenCalledTimes(1);
    });
  });

  it("a page Rahat drew just before it kept Dev's mark, which reaches her just after, does not take the mark off her screen", async () => {
    const before = drawnAt + 1;
    await tap(DEV);
    await tap(RIYA);
    await answers(0);
    leave();
    await open(before);
    expect(box(DEV).checked).toBe(true);
    await answers(1);
  });

  it("she opens the homework afresh while Dev's mark is still on its way: his box stays ticked, though the page was drawn without it", async () => {
    await tap(DEV);
    leave();
    await open((drawnAt += 60_000));
    expect([box(DEV).checked, says()]).toEqual([true, "Saving…"]);
    await answers(0);
    expect([box(DEV).checked, says()]).toEqual([true, "Saved."]);
  });

  it("a colleague took Dev's mark off since: a page drawn after that shows it, and one tap marks him again", async () => {
    await tap(DEV);
    await answers(0);
    await draw((drawnAt += 60_000));
    expect(box(DEV).checked).toBe(false);
    await tap(DEV);
    expect(taps()).toEqual([["dev", true], ["dev", true]]);
    await answers(1);
  });

  it("Riya's mother hands in a photo, which takes her mark off, while Mrs Rao marks Dev: once the page is read again Riya's box is clear beside her photo, and Dev's keeps the tap still on its way", async () => {
    await tap(RIYA);
    await answers(0);
    await tap(DEV);
    await draw((drawnAt += 60_000), [DEV, { ...RIYA, handedIn: PHOTO }]);
    expect([box(DEV).checked, box(RIYA).checked]).toEqual([true, false]);
    expect(page.textContent).toContain("Page 12.jpg");
    await answers(1);
    expect([box(DEV).checked, box(RIYA).checked]).toEqual([true, false]);
    // One tap marks her again, when the photo is of the wrong page.
    await tap(RIYA);
    expect(taps()).toEqual([["riya", true], ["dev", true], ["riya", true]]);
    await answers(2);
  });

  it("before the due day a child who handed in early is listed with the photo, and nobody can be marked", async () => {
    await draw((drawnAt += 60_000), [{ ...RIYA, handedIn: PHOTO }], "h-1", false);
    expect(page.textContent).toContain("Page 12.jpg");
    expect(page.querySelector('input[type="checkbox"]')).toBeNull();
  });

  it("the reason beside a child goes as soon as she taps that child again", async () => {
    await tap(DEV);
    await answers(0, { ok: false, error: "Couldn't save that. Try again." });
    expect(reasons()).toEqual(["Couldn't save that. Try again."]);
    await tap(DEV);
    expect(reasons()).toEqual([]);
    await answers(1);
  });

  describe("she has changed the homework and not saved it when a mark is kept", () => {
    it.each([
      ["the words", () => type(words(), "Write page 21 again"), () => type(words(), "Write page 12 again")],
      ["the due day", () => type(dueDay(), "2027-01-11"), () => type(dueDay(), "2027-01-07")],
    ])("the page is not read again, which would lose %s if that failed, until nothing is unsaved", async (_what, change, changeBack) => {
      await change();
      await tap(DEV);
      await answers(0);
      expect(says()).toBe("Saved.");
      expect(refresh).not.toHaveBeenCalled();
      await tap(RIYA);
      await answers(1);
      expect(refresh).not.toHaveBeenCalled();
      await changeBack();
      expect(refresh).toHaveBeenCalledTimes(1);
    });

    it("a worksheet taken off counts as well, and leaving without saving reads the pages again", async () => {
      await press("Remove Page 12.pdf");
      await tap(DEV);
      await answers(0);
      expect(refresh).not.toHaveBeenCalled();
      leave();
      expect(refresh).toHaveBeenCalledTimes(1);
      await open((drawnAt += 60_000));
    });

    it("the mark is answered only after she has gone to another piece and begun to type there: those words are kept too", async () => {
      await tap(DEV);
      leave();
      await open((drawnAt += 60_000), undefined, "h-2");
      await type(words(), "Read the poem");
      await answers(0);
      expect(refresh).not.toHaveBeenCalled();
    });
  });

  it("a mark that could not be kept turns back with the reason beside the child, and the list never says Saved", async () => {
    await tap(DEV);
    await tap(RIYA);
    await answers(0, { ok: false, error: "That homework was already deleted." });
    await answers(1);
    expect([box(DEV).checked, box(RIYA).checked]).toEqual([false, true]);
    expect(reasons()).toEqual(["That homework was already deleted."]);
    expect(says()).toBe("");
  });

  it("the school's wifi is down: after three tries the box turns back and says so, and the page is not read again, which would take the reason and her unsaved words with it", async () => {
    await tap(DEV);
    for (const nth of [0, 1, 2]) await lost(nth);
    expect(taps()).toEqual([["dev", true], ["dev", true], ["dev", true]]);
    expect(box(DEV).checked).toBe(false);
    expect(reasons()).toEqual([NO_REACH]);
    expect(refresh).not.toHaveBeenCalled();
  });

  it("the wifi comes back and it turns out Rahat had kept Dev's mark: the next time the page is read his box shows it, without the reason", async () => {
    await tap(DEV);
    for (const nth of [0, 1, 2]) await lost(nth);
    await draw(drawnAt + 1, [{ ...DEV, notDone: true }, RIYA]);
    expect(box(DEV).checked).toBe(true);
    expect(reasons()).toEqual([]);
    await tap(DEV);
    expect(taps().at(-1)).toEqual(["dev", false]);
    await answers(3);
  });

  /** Rahat's answer to a Save, given by hand. Each is given one: React holds back every later Save while one never ends. */
  let saveAnswered: (result: Answer) => void;
  beforeEach(() => {
    changeHomework.mockImplementation(() => new Promise<Answer>((answer) => (saveAnswered = answer)));
  });
  const saveRefused = () => act(async () => saveAnswered({ ok: false, error: NO_REACH }));
  it("she marks Dev and presses Save before he is kept: the words are saved after him, and meanwhile the boxes wait, so leaving after the save never asks about a mark", async () => {
    await tap(DEV);
    await save();
    expect(changeHomework).not.toHaveBeenCalled();
    await tap(RIYA);
    expect(box(RIYA).checked).toBe(false);
    await answers(0);
    expect(changeHomework).toHaveBeenCalledTimes(1);
    expect(taps()).toEqual([["dev", true]]);
    expect(asksBeforeLeaving()).toBe(false);
    // The save is refused, so the page stays, and the boxes take a tap again.
    await saveRefused();
    await tap(RIYA);
    expect(box(RIYA).checked).toBe(true);
    await answers(1);
  });

  it("she presses Save while Dev's mark is on its way and it can't be kept: the page stays, so she reads why beside him, and Save works again", async () => {
    await tap(DEV);
    await save();
    await answers(0, { ok: false, error: "That child was not in the class on the day it was due. Reload the page." });
    expect(changeHomework).not.toHaveBeenCalled();
    expect(reasons()).toEqual(["That child was not in the class on the day it was due. Reload the page."]);
    expect(page.querySelector('button[type="submit"]')!.textContent).toBe("Save");
    await save();
    expect(changeHomework).toHaveBeenCalledTimes(1);
    await saveRefused();
  });

  it("Dev was refused a while ago and she let it be: marking Riya and pressing Save sends the words, for that reason stood there to read", async () => {
    await tap(DEV);
    await answers(0, { ok: false, error: "Couldn't save that. Try again." });
    await tap(RIYA);
    await save();
    await answers(1);
    expect(changeHomework).toHaveBeenCalledTimes(1);
    await saveRefused();
  });

  it("Dev is refused while Riya's mark is on its way, and she taps him again and he is kept: the Save she pressed sends the words, for both are marked", async () => {
    await tap(DEV);
    await tap(RIYA);
    await answers(0, { ok: false, error: "Couldn't save that. Try again." });
    await tap(DEV);
    await answers(2);
    await save();
    expect(changeHomework).not.toHaveBeenCalled();
    await answers(1);
    expect([box(DEV).checked, box(RIYA).checked, says()]).toEqual([true, true, "Saved."]);
    expect(changeHomework).toHaveBeenCalledTimes(1);
    await saveRefused();
  });

  it("Dev is refused while Riya's mark is on its way; she reads why, leaves and comes back: the Save she presses then sends the words once Riya is kept, for no reason stands there any more", async () => {
    await tap(DEV);
    await tap(RIYA);
    await answers(0, { ok: false, error: "Couldn't save that. Try again." });
    expect(reasons()).toEqual(["Couldn't save that. Try again."]);
    leave();
    await open(drawnAt);
    expect(reasons()).toEqual([]);
    await type(words(), "Write page 21 again");
    await save();
    expect(changeHomework).not.toHaveBeenCalled();
    await answers(1);
    expect(changeHomework).toHaveBeenCalledTimes(1);
    await saveRefused();
  });

  it("Dev is refused only after she has left: she comes back, reads why, and the Save she presses then stops for it", async () => {
    await tap(DEV);
    await tap(RIYA);
    leave();
    await answers(0, { ok: false, error: "Couldn't save that. Try again." });
    await open(drawnAt);
    await save();
    await answers(1);
    expect(reasons()).toEqual(["Couldn't save that. Try again."]);
    expect(changeHomework).not.toHaveBeenCalled();
  });

  it("she deletes the homework while Dev's mark is on its way and it can't be kept: only a Save stops for that, so the homework goes", async () => {
    deleteHomework.mockResolvedValue({ ok: false, error: NO_REACH });
    await tap(DEV);
    await press("Delete this homework");
    await press("Delete", document);
    expect(deleteHomework).not.toHaveBeenCalled();
    await answers(0, { ok: false, error: "Couldn't save that. Try again." });
    expect(deleteHomework).toHaveBeenCalledTimes(1);
  });
});
