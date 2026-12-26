// @vitest-environment happy-dom
//
// My details on the parent side, drawn and pressed as the page is. The school's
// office keeps the address a parent signs in with (audit F-011), but a driver
// or a marshal who is also a parent has no other My details, so they change
// theirs here as other staff do on the staff side (#1886's review).

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { MY_DETAILS_COPY as COPY } from "./my-details-copy";

const { parentSideSignIn, requestEmailChange, confirmEmailChange } = vi.hoisted(() => ({ parentSideSignIn: vi.fn(), requestEmailChange: vi.fn(), confirmEmailChange: vi.fn() }));
vi.mock("@/app/actions/my-details", () => ({ parentSideSignIn, requestEmailChange, confirmEmailChange, updateMyDetails: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));

import MyDetailsForm from "./MyDetailsForm";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let page: HTMLElement;
beforeEach(() => {
  vi.clearAllMocks();
  page = document.body.appendChild(document.createElement("div"));
  root = createRoot(page);
});
afterEach(async () => {
  await act(async () => root.unmount());
  page.remove();
});

const open = () => act(async () => root.render(createElement(MyDetailsForm, { staff: null })));
const button = (words: string) => [...page.querySelectorAll("button")].find((b) => b.textContent === words);
const type = (words: string) =>
  act(async () => {
    const box = page.querySelector("input")!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(box, words);
    box.dispatchEvent(new Event("input", { bubbles: true }));
  });
const send = () => act(async () => page.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));

it("Kavita (marshal of Bus 4, also a parent) presses Change email, types the new address, then the code sent to it, and reads that it is hers", async () => {
  parentSideSignIn.mockResolvedValue({ email: "kavita@mail.test", mayChange: true });
  requestEmailChange.mockResolvedValue({ ok: true });
  confirmEmailChange.mockResolvedValue({ ok: true, told: true });
  await open();
  expect(page.textContent).toContain(COPY.email.current("kavita@mail.test"));
  expect(page.textContent).not.toContain(COPY.email.officeKeeps);

  await act(async () => button(COPY.email.change)!.click());
  await type("kavita.new@mail.test");
  await send();
  expect(requestEmailChange).toHaveBeenCalledWith("kavita.new@mail.test");
  await type("123456");
  await send();
  expect(confirmEmailChange).toHaveBeenCalledWith("kavita.new@mail.test", "123456");
  expect(page.textContent).toContain(COPY.email.changed("kavita.new@mail.test", true));
});

it("Kavita reads that Rahat couldn't be reached, never that the office changes her address, when her schools can't be read", async () => {
  parentSideSignIn.mockResolvedValue({ email: "kavita@mail.test", mayChange: false, error: "Couldn't reach Rahat just now. Try again." });
  await open();
  expect(page.textContent).toContain(COPY.email.current("kavita@mail.test"));
  expect(page.querySelector('[role="alert"]')?.textContent).toContain("Couldn't reach Rahat just now. Try again.");
  expect(page.textContent).not.toContain(COPY.email.officeKeeps);
  expect(button(COPY.email.change)).toBeUndefined();
});

it("Pooja (parent) reads the address she signs in with and that the office changes it, with no Change email", async () => {
  parentSideSignIn.mockResolvedValue({ email: "pooja@mail.test", mayChange: false });
  await open();
  expect(page.textContent).toContain(COPY.email.current("pooja@mail.test"));
  expect(page.textContent).toContain(COPY.email.officeKeeps);
  expect(button(COPY.email.change)).toBeUndefined();
});
