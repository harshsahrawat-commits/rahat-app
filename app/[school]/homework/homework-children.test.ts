// @vitest-environment happy-dom
// "Not done" beside a child (docs/homework.md): each tap is kept at once, so
// what Rahat holds in the end is what the boxes show, also when Mrs Rao taps
// quickly, taps the wrong child, loses the connection for a moment, or leaves
// while a tap is still on its way.

import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Answer = { ok: true } | { ok: false; error: string };
const { refresh, changeHomework } = vi.hoisted(() => ({ refresh: vi.fn(), changeHomework: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/app/actions/homework", () => ({ setHomework: vi.fn(), changeHomework, deleteHomework: vi.fn() }));

import HomeworkChildren from "./HomeworkChildren";
import HomeworkForm from "./HomeworkForm";
import OneAtATime from "./OneAtATime";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const DEV = { id: "dev", name: "Dev Nair", rollNo: "4", notDone: false };
const RIYA = { id: "riya", name: "Riya Sharma", rollNo: "9", notDone: false };
const NO_REACH = "Couldn't reach Rahat just now. Try again.";

/** The taps sent, in order, each answered by hand; `fail` is an answer that never came back. */
let sent: { url: string; keepalive: boolean; studentId: string; notDone: boolean; answer: (result: Answer) => void; fail: () => void }[];
let page: HTMLElement;
let root: ReturnType<typeof createRoot>;
/** Each test opens a page the server drew at a moment of its own. */
let drawnAt = Date.UTC(2027, 0, 7, 9);

const days = { first: "2027-01-08", yearAhead: false, last: "2027-03-31", closed: {} };
/** The page as the server drew it at a moment: the form on the left, the children on the right. */
const draw = (at: number, children = [DEV, RIYA]) =>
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
          piece: { id: "h-1", body: "Write page 12 again", dueOn: "2027-01-07", changedAt: null, files: [] },
        }),
        createElement(HomeworkChildren, { slug: "sunrise", homeworkId: "h-1", childrenOfIt: children, drawnAt: at }),
      ),
    ),
  );
async function open(at: number, children?: (typeof DEV)[]) {
  page = document.createElement("div");
  document.body.append(page);
  root = createRoot(page);
  await draw(at, children);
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
  vi.stubGlobal("fetch", (url: string, init: RequestInit) => {
    const { studentId, notDone } = JSON.parse(String(init.body)) as { studentId: string; notDone: boolean };
    return new Promise<Response>((answer, reject) =>
      sent.push({
        url,
        keepalive: init.keepalive === true,
        studentId,
        notDone,
        answer: (result) => answer(Response.json(result)),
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
  const save = () => act(async () => page.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));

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
});
