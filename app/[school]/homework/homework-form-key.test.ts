// @vitest-environment happy-dom
// Homework sent again must not be set twice: when Mrs Rao's connection drops
// after the server took it, she presses Set again, and only the key the form
// sent the first time tells set_homework() that it is the same homework
// (docs/homework.md, "A repeated press sets it once"). Changed homework is new
// homework, so it must not travel under the old key, or it would be dropped.

import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { setHomework } = vi.hoisted(() => ({ setHomework: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/app/actions/homework", () => ({ setHomework, changeHomework: vi.fn(), deleteHomework: vi.fn() }));

import HomeworkForm from "./HomeworkForm";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const days = { first: "2027-01-05", yearAhead: false, last: "2027-03-31", closed: { "2027-01-10": "Sunday" } };
let page: HTMLElement;
let root: ReturnType<typeof createRoot>;
beforeEach(async () => {
  // Every answer is lost on the way back.
  setHomework.mockReset().mockRejectedValue(new TypeError("Failed to fetch"));
  page = document.createElement("div");
  document.body.append(page);
  root = createRoot(page);
  await act(async () =>
    root.render(
      createElement(HomeworkForm, {
        slug: "sunrise",
        back: "/sunrise/homework",
        mode: "set",
        classes: [
          { id: "hindi-4a", label: "Hindi, 4-A", days },
          { id: "hindi-4b", label: "Hindi, 4-B", days },
        ],
      }),
    ),
  );
});
afterEach(() => {
  act(() => root.unmount());
  page.remove();
});

const tick = (label: string) =>
  act(async () => [...page.querySelectorAll("label")].find((l) => l.textContent?.includes(label))!.querySelector("input")!.click());
/** Types into a box as a person does, so React hears of it. */
const type = (box: HTMLInputElement | HTMLTextAreaElement, value: string) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(box), "value")!.set!.call(box, value);
    box.dispatchEvent(new Event("input", { bubbles: true }));
  });
const words = () => page.querySelector("textarea")!;
const day = () => page.querySelector<HTMLInputElement>('input[type="date"]')!;
const press = () => act(async () => page.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
const keys = () => setHomework.mock.calls.map(([, sent]) => (sent as { key: string }).key);

describe("The form that sets homework, sent again after a lost connection", () => {
  it("Mrs Rao presses Set again after her connection dropped: the same homework goes with the same key, so 4-A and 4-B get it once", async () => {
    await tick("Hindi, 4-A");
    await tick("Hindi, 4-B");
    await type(words(), "Write page 12 again");
    await press();
    expect(page.textContent).toContain("Couldn't reach Rahat just now. Try again.");
    await press();
    // Taken off and ticked again, they are the same classes.
    await tick("Hindi, 4-A");
    await tick("Hindi, 4-A");
    await press();
    expect(setHomework).toHaveBeenCalledTimes(3);
    expect(keys()[0]).toMatch(/^[0-9a-f-]{36}$/);
    expect(new Set(keys()).size).toBe(1);
  });

  it("other words, another day or other classes are new homework, each with a key of its own", async () => {
    await tick("Hindi, 4-A");
    await type(words(), "Write page 12 again");
    await press();
    await type(words(), "Write page 21 again");
    await press();
    await type(day(), "2027-01-07");
    await press();
    await tick("Hindi, 4-B");
    await press();
    expect(setHomework).toHaveBeenCalledTimes(4);
    expect(new Set(keys()).size).toBe(4);
  });

  it("with Sunday 10 January picked, Set sends nothing and the reason stays under the day", async () => {
    await tick("Hindi, 4-A");
    await type(words(), "Write page 12 again");
    await type(day(), "2027-01-10");
    await press();
    expect(setHomework).not.toHaveBeenCalled();
    expect(day().getAttribute("aria-invalid")).toBe("true");
    expect(page.textContent).toMatch(/Sunday/);
  });
});
