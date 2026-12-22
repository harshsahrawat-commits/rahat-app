// @vitest-environment happy-dom
// "Tell staff and families?" after a day in the next seven days is removed: the question appears while the delete
// box is still open, and takes the keyboard once the box has closed, ahead of the days heading asked for first.

import { act, createElement, useState } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { ConfirmDelete } from "@/components/app/ConfirmDelete";
import { focusAfterDelete } from "@/components/app/focus-after-delete";
import { blockFocusBehindModals } from "@/lib/test-utils/modal-focus";
import { DEFAULT_TERMS } from "@/lib/terms";
import { calendarCopy } from "./copy";
import { TellPanel } from "./TellPanel";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock("@/app/actions/setup-calendar", () => ({ announceCalendarChange: async () => ({ ok: true }) }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** Long enough for the question to ask for the keyboard and for a box's close to be heard. */
const later = () => new Promise<void>((done) => setTimeout(done, 50));
const COPY = calendarCopy(DEFAULT_TERMS);

describe("Removing a day in the next seven days", () => {
  it("leaves the keyboard on \"Tell staff and families?\", not on the days heading", async () => {
    const unblock = blockFocusBehindModals();
    const page = document.createElement("div");
    document.body.append(page);
    const root = createRoot(page);
    Element.prototype.scrollIntoView ??= () => {};
    function Screen() {
      const [pending, setPending] = useState(false);
      const [asked, setAsked] = useState(false);
      return createElement(
        "div",
        null,
        createElement("h2", { tabIndex: -1 }, "Days"),
        asked ? createElement(TellPanel, { school: "dev-school", offer: { dayId: "d1", what: "No school tomorrow.", who: null }, copy: COPY, onClose: () => {} }) : null,
        createElement(ConfirmDelete, {
          label: "Remove",
          what: "the holiday",
          pending,
          // The calendar's own order: the days heading first, then the question appears.
          onConfirm: () => {
            setPending(true);
            focusAfterDelete(page.querySelector("h2"));
            setAsked(true);
          },
        }),
        createElement("button", { type: "button", onClick: () => setPending(false) }, "Saved"),
      );
    }
    const press = (words: string) => act(() => [...page.querySelectorAll("button")].filter((b) => b.textContent === words).at(-1)!.click());
    act(() => root.render(createElement(Screen)));
    press("Remove");
    press("Delete");
    await act(later);
    press("Saved");
    await act(later);
    expect(document.activeElement?.textContent).toBe(COPY.tell.heading);
    act(() => root.unmount());
    page.remove();
    unblock();
  });
});
