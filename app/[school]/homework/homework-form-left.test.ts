// @vitest-environment happy-dom
// A Save can take a few seconds: it waits for a mark still on its way beside a
// child, or for a slow connection. Mrs Rao may press another page in the side
// menu meanwhile. It opens once her words are saved, and Rahat leaves her
// there, or whatever she had begun on it would be gone (#1959). It is read once
// more then, because it may have been read before her words were kept.

import { Suspense, act, createElement, startTransition, use, useInsertionEffect, useState, type ComponentProps } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { changeHomework, deleteHomework, marks, router } = vi.hoisted(() => ({ changeHomework: vi.fn(), deleteHomework: vi.fn(), marks: { kept: vi.fn() }, router: { refresh: vi.fn() } }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/app/actions/homework", () => ({ setHomework: vi.fn(), changeHomework, deleteHomework }));

vi.mock("./marks", () => ({ marksKept: marks.kept }));

import HomeworkForm from "./HomeworkForm";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const HOMEWORK = "/sunrise/homework/h-1";
const REGISTER = "/sunrise/attendance";
const days = { first: "2027-01-05", yearAhead: false, last: "2027-03-31", closed: {} };
const FORM: ComponentProps<typeof HomeworkForm> = {
  slug: "sunrise",
  back: "/sunrise/homework",
  mode: "change",
  of: { id: "g-hindi-4a", label: "Hindi, 4-A", days },
  piece: { id: "h-1", body: "Write page 12 again", dueOn: "2027-01-07", changedAt: null, files: [] },
  // Nothing handed in yet: the hand-in (#1948) made the count a part of the page.
  handedIn: 0,
};
let page: HTMLElement;
let root: ReturnType<typeof createRoot>;
let answer: (result: { ok: true }) => void;
let loaded: ReturnType<typeof vi.spyOn>;
let openRegister: () => void;
let drawWithoutPiece: () => void;
/** The attendance register, on its way from Rahat. */
let register: Promise<string>;

const Register = () => use(register);

/** Rahat's pages as Next.js changes them: in a transition, with the address changed as the new page is drawn. */
function Pages() {
  const [address, setAddress] = useState(HOMEWORK);
  const [gone, setGone] = useState(false);
  openRegister = () => startTransition(() => setAddress(REGISTER));
  drawWithoutPiece = () => startTransition(() => setGone(true));
  useInsertionEffect(() => window.history.replaceState(null, "", address), [address]);
  const shown = address === REGISTER ? createElement(Register) : gone ? "This page isn't here" : createElement(HomeworkForm, FORM);
  return createElement(Suspense, null, shown);
}

const press = (words: string, where: ParentNode = page) =>
  act(async () => [...where.querySelectorAll("button")].find((b) => b.textContent === words)!.click());

beforeEach(async () => {
  loaded = vi.spyOn(window.location, "assign").mockImplementation(() => {});
  router.refresh.mockReset();
  marks.kept.mockReset().mockResolvedValue(true);
  register = Promise.resolve("Attendance register");
  (window as { navigation?: EventTarget }).navigation = new EventTarget();
  for (const save of [changeHomework, deleteHomework]) save.mockReset().mockImplementation(() => new Promise((resolve) => (answer = resolve)));
  page = document.createElement("div");
  document.body.append(page);
  root = createRoot(page);
  await act(async () => root.render(createElement(Pages)));
});
afterEach(async () => {
  // A page held back would hold back the next test's pages too.
  await act(async () => void vi.runAllTimers());
  vi.useRealTimers();
  act(() => root.unmount());
  page.remove();
  vi.restoreAllMocks();
});

describe("Homework whose Save is still on its way", () => {
  beforeEach(async () => {
    vi.useFakeTimers();
    await press("Save");
    expect(changeHomework).toHaveBeenCalledTimes(1);
  });

  it("Mrs Rao waits on the page: the Homework page opens once her words are saved, and not before", async () => {
    expect(loaded).not.toHaveBeenCalled();
    await act(async () => answer({ ok: true }));
    expect(loaded.mock.calls).toEqual([["/sunrise/homework"]]);
    expect(router.refresh).not.toHaveBeenCalled();
  });

  it("Mrs Rao presses Attendance meanwhile: her attendance register opens once her words are saved, and she stays there", async () => {
    await act(async () => openRegister());
    await act(async () => answer({ ok: true }));
    expect(page.textContent).toBe("Attendance register");
    expect(window.location.pathname).toBe(REGISTER);
    expect(loaded).not.toHaveBeenCalled();
  });

  it("the page she opened was read before her words were kept: it is read once more after", async () => {
    await act(async () => openRegister());
    expect(router.refresh).not.toHaveBeenCalled();
    await act(async () => answer({ ok: true }));
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it("Mrs Rao presses Attendance when her words are saved and the Homework page is already loading: no register opens that the Homework page would then take away", async () => {
    await act(async () => answer({ ok: true }));
    await act(async () => openRegister());
    expect(page.querySelector("form")).not.toBeNull();
  });

  it.each([
    ["stops the load", () => (window as { navigation?: EventTarget }).navigation!.dispatchEvent(new Event("navigateerror"))],
    ["goes Back", () => window.dispatchEvent(new Event("popstate"))],
  ])("the Homework page is slow to load and she %s: the register she presses opens at once", async (_how, leave) => {
    await act(async () => answer({ ok: true }));
    await act(async () => void leave());
    await act(async () => openRegister());
    expect(page.textContent).toBe("Attendance register");
  });

  it("the Homework page never comes: the register she pressed opens after half a minute", async () => {
    await act(async () => answer({ ok: true }));
    await act(async () => openRegister());
    await act(async () => void vi.advanceTimersByTime(30_000));
    expect(page.textContent).toBe("Attendance register");
  });
});

describe("Mrs Rao presses Attendance first, and Save before it has come", () => {
  it("her Save waits for a tap on Not done, so it is kept when the register is already open: the register is read once more", async () => {
    vi.useFakeTimers();
    let come: (words: string) => void;
    let tapKept: (kept: true) => void;
    register = new Promise((resolve) => (come = resolve));
    marks.kept.mockImplementation(() => new Promise((resolve) => (tapKept = resolve)));
    await act(async () => openRegister());
    expect(page.querySelector("form")).not.toBeNull();
    await press("Save");
    await act(async () => come("Attendance register"));
    expect(page.textContent).toBe("Attendance register");
    await act(async () => tapKept(true));
    expect(changeHomework).toHaveBeenCalledTimes(1);
    expect(router.refresh).not.toHaveBeenCalled();
    await act(async () => answer({ ok: true }));
    expect(router.refresh).toHaveBeenCalledTimes(1);
    expect(loaded).not.toHaveBeenCalled();
  });
});

describe("Homework whose delete is still on its way", () => {
  beforeEach(async () => {
    vi.useFakeTimers();
    await press("Delete");
    await press("Delete", page.querySelector("dialog")!);
    expect(deleteHomework).toHaveBeenCalledTimes(1);
  });

  it("Mrs Rao presses Attendance meanwhile: she stays on her attendance register", async () => {
    await act(async () => openRegister());
    await act(async () => answer({ ok: true }));
    expect(page.textContent).toBe("Attendance register");
    expect(loaded).not.toHaveBeenCalled();
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it("the Homework page opens also when the answer has already drawn the page without the piece", async () => {
    await act(async () => drawWithoutPiece());
    await act(async () => answer({ ok: true }));
    expect(page.textContent).toBe("This page isn't here");
    expect(loaded.mock.calls).toEqual([["/sunrise/homework"]]);
  });
});
