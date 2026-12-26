// @vitest-environment happy-dom
// Rahat reads a page again by itself while it is open (components/app/use-refresh-page.ts:
// a card answered, a reminder that comes due). The form that changes a piece of
// homework keeps the words it was opened with then, so it must go on saying so
// when it saves: else the refusal of a piece changed since (docs/homework.md)
// would let old words over a colleague's.

import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { changeHomework } = vi.hoisted(() => ({ changeHomework: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/app/actions/homework", () => ({ setHomework: vi.fn(), changeHomework, deleteHomework: vi.fn() }));

import HomeworkForm from "./HomeworkForm";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const days = { first: "2027-01-08", yearAhead: false, last: "2027-03-31", closed: {} };
const REFUSED = "This homework has changed since you opened it.";
let page: HTMLElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  changeHomework.mockReset().mockResolvedValue({ ok: false, error: REFUSED });
  page = document.createElement("div");
  document.body.append(page);
  root = createRoot(page);
});
afterEach(() => {
  act(() => root.unmount());
  page.remove();
});

/** The page as the server drew it, with the piece as it stood at that moment. */
const drawn = (piece: { body: string; dueOn: string; changedAt: string }) =>
  act(async () =>
    root.render(
      createElement(HomeworkForm, {
        slug: "sunrise",
        back: "/sunrise/homework",
        mode: "change",
        of: { id: "g-hindi-4a", label: "Hindi, 4-A", days },
        piece: { id: "h-1", files: [], ...piece },
        handedIn: 0,
      }),
    ),
  );
const save = () => act(async () => page.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));

describe("The form that changes homework, when the page is read again while it is open", () => {
  it("the admin corrects page 12 to page 21 while Mrs Rao has it open, and Rahat reads her page again: her Save still says which piece she opened, so it is refused and page 21 stays", async () => {
    const opened = "2027-01-05T09:00:00.000Z";
    await drawn({ body: "Write page 12 again", dueOn: "2027-01-08", changedAt: opened });
    await drawn({ body: "Write page 21 again", dueOn: "2027-01-11", changedAt: "2027-01-05T09:20:00.000Z" });
    expect(page.querySelector("textarea")!.value).toBe("Write page 12 again");
    await save();
    expect(changeHomework).toHaveBeenCalledWith("sunrise", expect.objectContaining({ homeworkId: "h-1", body: "Write page 12 again", changedAt: opened }));
    expect(page.textContent).toContain(REFUSED);
  });
});
