// Where the focus goes when a task is done (issue #121). No DOM here, so the
// rows are small stand-ins with just the three things the helper touches.

import { afterEach, describe, expect, it, vi } from "vitest";
import { NEXT_TASK, TASKS_HEADING_ID, focusAfterResolve } from "./focus-after-resolve";

type Fake = { focus: ReturnType<typeof vi.fn> };
const target = (): Fake => ({ focus: vi.fn() });

function row(inside: Fake | null) {
  return { querySelector: vi.fn(() => inside), nextElementSibling: null as unknown, previousElementSibling: null as unknown };
}

function inRow(r: ReturnType<typeof row>) {
  return { closest: (sel: string) => (sel === "li" ? r : null) } as unknown as Element;
}

const heading = target();
vi.stubGlobal("document", { getElementById: (id: string) => (id === TASKS_HEADING_ID ? heading : null) });
afterEach(() => heading.focus.mockClear());

describe("focusAfterResolve", () => {
  it("moves to the same kind of control in the next row", () => {
    const next = target();
    const done = row(target());
    done.nextElementSibling = row(next);
    focusAfterResolve(inRow(done), NEXT_TASK.review);
    expect(next.focus).toHaveBeenCalledOnce();
    expect(heading.focus).not.toHaveBeenCalled();
  });

  it("moves to the row before when the task was the last one", () => {
    const before = target();
    const done = row(target());
    done.previousElementSibling = row(before);
    focusAfterResolve(inRow(done), NEXT_TASK.group);
    expect(before.focus).toHaveBeenCalledOnce();
  });

  it("moves to the page's heading when the task was the only one", () => {
    focusAfterResolve(inRow(row(target())), NEXT_TASK.rerun);
    expect(heading.focus).toHaveBeenCalledOnce();
  });

  it("still lands on the heading when it is given nothing to start from", () => {
    focusAfterResolve(null, NEXT_TASK.group);
    expect(heading.focus).toHaveBeenCalledOnce();
  });
});
