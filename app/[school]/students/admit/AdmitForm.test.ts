// @vitest-environment happy-dom
//
// "Admit a child", drawn and sent as the page does it: the Gender and Category
// the office picks reach admitChild.

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AdmitContext } from "@/lib/admissions/read";
import { DEFAULT_TERMS } from "@/lib/terms";

const { admitChild } = vi.hoisted(() => ({ admitChild: vi.fn() }));
vi.mock("@/app/actions/admit", () => ({ admitChild }));

import AdmitForm from "./AdmitForm";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const context: AdmitContext = { sessions: [], classes: [], sections: [], suggestedAdmissionNo: null };

let root: Root;
let page: HTMLElement;

beforeEach(async () => {
  admitChild.mockResolvedValue({ ok: false, error: "Try again." });
  page = document.body.appendChild(document.createElement("div"));
  root = createRoot(page);
  await act(async () => root.render(createElement(AdmitForm, { school: "dev", terms: DEFAULT_TERMS, context, today: "2026-12-27" })));
});
afterEach(async () => {
  await act(async () => root.unmount());
  page.remove();
});

const choose = (id: string, value: string) =>
  act(async () => {
    const box = page.querySelector<HTMLSelectElement>(`#${id}`)!;
    box.value = value;
    box.dispatchEvent(new Event("change", { bubbles: true }));
  });
const send = () => act(async () => void page.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));

describe("Admit a child", () => {
  it("sends the gender and category the office picks", async () => {
    await choose("admit-gender", "girl");
    await choose("admit-category", "obc");
    await send();
    expect(admitChild).toHaveBeenCalledWith("dev", expect.objectContaining({ gender: "girl", category: "obc" }));
  });
});
