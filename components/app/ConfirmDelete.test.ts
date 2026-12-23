// @vitest-environment happy-dom
// The shared box itself (ConfirmDelete.tsx), drawn and pressed: the first press only asks and starts on Cancel,
// nothing pressed in it reaches what is behind it, and a screen's focus move waits for it to close.

import { act, createElement, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { blockFocusBehindModals } from "@/lib/test-utils/modal-focus";
import { ConfirmDelete } from "./ConfirmDelete";
import { focusAfterDelete } from "./focus-after-delete";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let page: HTMLDivElement;
let unblock: () => void;

beforeEach(() => {
  unblock = blockFocusBehindModals();
  page = document.createElement("div");
  document.body.append(page);
  root = createRoot(page);
});

afterEach(() => {
  act(() => root.unmount());
  page.remove();
  unblock();
});

const draw = (element: Parameters<Root["render"]>[0]) => act(() => root.render(element));
const button = (words: string) => [...page.querySelectorAll("button")].find((b) => b.textContent === words)!;
const press = (element: Element) => act(() => (element as HTMLElement).click());
const box = () => page.querySelector("dialog");
/** Long enough for a box's close to be heard and the move it held to happen. */
const later = () => new Promise<void>((done) => setTimeout(done, 20));
const key = (element: Element, name: string) => act(() => void element.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true })));

describe("The delete box", () => {
  it("asks on the first press, deletes nothing yet, and starts on Cancel", () => {
    const go = vi.fn();
    draw(createElement(ConfirmDelete, { label: "Delete", what: "this note", onConfirm: go }));
    press(button("Delete"));
    expect(go).not.toHaveBeenCalled();
    expect(box()?.open).toBe(true);
    expect(box()?.textContent).toContain("You are about to delete this note.");
    expect(box()?.textContent).toContain("Do you still want to delete it?");
    expect(document.activeElement?.textContent).toBe("Cancel");
  });

  it("deletes once from the confirming button, then closes", () => {
    const go = vi.fn();
    draw(createElement(ConfirmDelete, { label: "Delete", what: "this note", onConfirm: go }));
    press(button("Delete"));
    press([...box()!.querySelectorAll("button")].find((b) => b.textContent === "Delete")!);
    expect(go).toHaveBeenCalledTimes(1);
    expect(box()).toBeNull();
  });

  it("goes back from Cancel without deleting", () => {
    const go = vi.fn();
    draw(createElement(ConfirmDelete, { label: "Delete", what: "this note", onConfirm: go }));
    press(button("Delete"));
    press(button("Cancel"));
    expect(go).not.toHaveBeenCalled();
    expect(box()).toBeNull();
  });

  it("keeps presses, keys and the clipboard from what is behind it", () => {
    const heard = vi.fn();
    const around = {
      onClick: heard,
      onDoubleClick: heard,
      onContextMenu: heard,
      onMouseDown: heard,
      onMouseUp: heard,
      onPointerDown: heard,
      onPointerUp: heard,
      onKeyDown: heard,
      onCopy: heard,
      onCut: heard,
      onPaste: heard,
    };
    draw(createElement("div", around, createElement(ConfirmDelete, { label: "Delete", what: "this note", onConfirm: () => {} })));
    press(button("Delete"));
    heard.mockClear();
    const cancel = button("Cancel");
    act(() => {
      for (const type of ["mousedown", "mouseup", "pointerdown", "pointerup", "dblclick", "contextmenu", "copy", "cut", "paste"]) {
        cancel.dispatchEvent(new Event(type, { bubbles: true, cancelable: true }));
      }
    });
    key(cancel, "Enter");
    press(cancel);
    expect(heard).not.toHaveBeenCalled();
  });

  it("lets a screen move the keyboard to its heading once the box has closed", () => {
    function Screen() {
      const [pending, setPending] = useState(false);
      return createElement(
        "div",
        null,
        createElement("h1", { tabIndex: -1 }, "Rooms"),
        createElement(ConfirmDelete, {
          label: "Remove",
          what: "Room 4",
          pending,
          onConfirm: () => {
            setPending(true);
            // The save answering while the box is still open.
            focusAfterDelete(page.querySelector("h1"));
          },
        }),
        createElement("button", { type: "button", onClick: () => setPending(false) }, "Saved"),
      );
    }
    draw(createElement(Screen));
    press(button("Remove"));
    press([...box()!.querySelectorAll("button")].find((b) => b.textContent === "Delete")!);
    expect(document.activeElement?.tagName).not.toBe("H1");
    press(button("Saved"));
    expect(box()).toBeNull();
    return new Promise<void>((done) =>
      setTimeout(() => {
        expect(document.activeElement?.tagName).toBe("H1");
        done();
      }, 0),
    );
  });

  it("keeps waiting when a second Escape closes the box while it is still saving", async () => {
    function Screen() {
      const [pending, setPending] = useState(false);
      return createElement(
        "div",
        null,
        createElement("h1", { tabIndex: -1 }, "Rooms"),
        createElement(ConfirmDelete, {
          label: "Remove",
          what: "Room 4",
          pending,
          onConfirm: () => {
            setPending(true);
            focusAfterDelete(page.querySelector("h1"));
          },
        }),
        createElement("button", { type: "button", onClick: () => setPending(false) }, "Saved"),
      );
    }
    draw(createElement(Screen));
    press(button("Remove"));
    press([...box()!.querySelectorAll("button")].find((b) => b.textContent === "Delete")!);
    // The browser closes a box by itself on a second Escape; the box opens itself again while it saves.
    await act(async () => {
      box()!.close();
      await later();
    });
    expect(box()?.open).toBe(true);
    press(button("Saved"));
    await act(later);
    expect(box()).toBeNull();
    expect(document.activeElement?.tagName).toBe("H1");
  });
});
