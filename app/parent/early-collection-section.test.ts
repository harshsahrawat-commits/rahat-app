// @vitest-environment happy-dom
//
// Early collection on the family's page, drawn and pressed as the page is
// (#1663): Rajesh's sign-in may also speak for Sunita, who had no sign-in of
// her own. While his page is open the office gives her one, so adding a person
// as Sunita is refused with "who". The page then reads the parents again, as
// the child's details do, and stops offering her, rather than refusing every
// new try the same way until the page is reloaded.

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChildCollect } from "@/lib/early-collection/read";
import { whoKey } from "@/lib/parent/details";
import type { FamilyCollect } from "./parent-api";

const { changeChildCollect, fetchChildCollect } = vi.hoisted(() => ({ changeChildCollect: vi.fn(), fetchChildCollect: vi.fn() }));
vi.mock("./parent-api", async (real) => ({ ...(await real<typeof import("./parent-api")>()), changeChildCollect, fetchChildCollect }));

import EarlyCollectionSection from "./EarlyCollectionSection";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const SCHOOL = "school-dev";
/** A fresh sign-in for each test: the page keeps "Who is this?" for the whole visit, as one tab would. */
let signedIn = "";
let visit = 0;
const RAJESH = { id: "g-rajesh", name: "Rajesh Kumar", relation: "father" };
const SUNITA = { id: "g-sunita", name: "Sunita Kumar", relation: "mother" };

const collect: ChildCollect = {
  rule: "family_list",
  keepsList: "family",
  mayAdd: true,
  mayRecord: false,
  mayMarkWrong: false,
  people: [],
  collections: [],
  parents: [],
};
const read = (speakers: FamilyCollect["speakers"]) => ({ ok: true, value: { today: "2026-12-22", signedIn, schoolId: SCHOOL, collect, speakers } });

let root: Root;
let page: HTMLElement;

beforeEach(async () => {
  vi.clearAllMocks();
  window.sessionStorage.clear();
  signedIn = `u-rajesh-${++visit}`;
  // Earlier in the visit Rajesh said he was speaking for Sunita.
  window.sessionStorage.setItem(whoKey(SCHOOL, signedIn), SUNITA.id);
  fetchChildCollect.mockResolvedValueOnce(read([RAJESH, SUNITA])).mockResolvedValue(read([RAJESH]));
  changeChildCollect.mockResolvedValue({ ok: false, error: "Pick who is making this change.", field: "who" });
  page = document.body.appendChild(document.createElement("div"));
  root = createRoot(page);
  await act(async () => root.render(createElement(EarlyCollectionSection, { studentId: "stu-aarav", childName: "Aarav" })));
});
afterEach(async () => {
  await act(async () => root.unmount());
  page.remove();
});

const addButton = () => [...page.querySelectorAll("button")].find((b) => b.textContent === "Add")!;

describe("Early collection on Aarav's page when Sunita was given her own sign-in since it was read", () => {
  it("the page first adds as Sunita, the parent Rajesh chose earlier in the visit", () => {
    expect(page.textContent).toContain("Sunita Kumar (mother)");
  });

  it("after the refusal it reads the parents again and stops offering Sunita", async () => {
    await act(async () => addButton().click());
    expect(changeChildCollect).toHaveBeenCalledWith("stu-aarav", expect.objectContaining({ kind: "add", who: SUNITA.id }));
    expect(fetchChildCollect).toHaveBeenCalledTimes(2);
    expect(page.textContent).not.toContain("Sunita Kumar");
  });

  it("with Rajesh the only parent left, his next try goes as Rajesh without asking who he is", async () => {
    await act(async () => addButton().click());
    changeChildCollect.mockClear();
    await act(async () => addButton().click());
    expect(changeChildCollect).toHaveBeenCalledWith("stu-aarav", expect.objectContaining({ kind: "add", who: RAJESH.id }));
  });

  it("when that second read fails, Rajesh keeps the list, the Add form and the refusal, rather than only an error line", async () => {
    fetchChildCollect.mockReset();
    fetchChildCollect.mockResolvedValue({ ok: false, error: "Couldn't load right now. Try again in a moment." });
    await act(async () => addButton().click());
    expect(fetchChildCollect).toHaveBeenCalledTimes(1);
    expect(page.textContent).not.toContain("Couldn't load right now");
    expect(addButton()).toBeDefined();
    expect(page.textContent).toContain("Pick who is making this change.");
  });
});
