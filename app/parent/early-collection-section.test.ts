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
/** The Add form's own button, whatever it says while busy. */
const submitButton = () => page.querySelector<HTMLButtonElement>("form button[type='submit']")!;
const nameBox = () => page.querySelector<HTMLInputElement>("#collect-name")!;
const whoChoices = () => [...page.querySelectorAll<HTMLInputElement>("input[name='collect-who']")];
/** Types into a box the way a person does, so React sees the change. */
const type = (box: HTMLInputElement, value: string) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(box, value);
    box.dispatchEvent(new Event("input", { bubbles: true }));
  });
/** A read held back until the test lets it answer, as on a slow line. */
function heldRead() {
  let answer: (value: unknown) => void = () => {};
  const promise = new Promise((resolve) => (answer = resolve));
  return { promise, answer: (value: unknown) => act(async () => answer(value)) };
}
const person = (id: string, name: string, relation: string) => ({
  id,
  name,
  relation,
  phone: "9812345678",
  addedBy: "Rajesh Kumar",
  addedByRelation: "father",
  addedAt: "2026-12-22T09:00:00Z",
  removedAt: null,
  removedBy: null,
});
const RAMESH = person("p-ramesh", "Ramesh Kumar", "grandfather");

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

  it("when that second read fails, the page asks Rajesh again who is making the change rather than speaking as Sunita", async () => {
    fetchChildCollect.mockReset();
    fetchChildCollect.mockResolvedValue({ ok: false, error: "Couldn't load right now. Try again in a moment." });
    await act(async () => addButton().click());
    expect(whoChoices().map((choice) => choice.value)).toEqual([RAJESH.id, SUNITA.id]);
  });

  it("on a slow line, Add waits for that second read, so Ramesh, added just after, is not taken off the screen by it", async () => {
    const slow = heldRead();
    fetchChildCollect.mockReset();
    fetchChildCollect.mockReturnValueOnce(slow.promise);
    changeChildCollect.mockReset();
    changeChildCollect
      .mockResolvedValueOnce({ ok: false, error: "Pick who is making this change.", field: "who" })
      .mockResolvedValueOnce({ ok: true, collect: { ...collect, people: [RAMESH] } });
    await type(nameBox(), "Ramesh Kumar");
    await act(async () => submitButton().click());
    // While the parents are read again, Rajesh picks himself and presses Add once more: nothing is sent yet.
    const rajesh = whoChoices().find((choice) => choice.value === RAJESH.id);
    if (rajesh) await act(async () => rajesh.click());
    await act(async () => submitButton().click());
    expect(changeChildCollect).toHaveBeenCalledTimes(1);
    // The read answers, from before Ramesh was added; then Rajesh adds him.
    await slow.answer(read([RAJESH]));
    expect(page.textContent).toContain("Pick who is making this change.");
    await act(async () => submitButton().click());
    expect(changeChildCollect).toHaveBeenLastCalledWith("stu-aarav", expect.objectContaining({ kind: "add", who: RAJESH.id, name: "Ramesh Kumar" }));
    expect(page.textContent).toContain("Ramesh Kumar");
  });

  it("Rajesh left the page open overnight: the refusal and the name he typed stay when that second read brings the new day", async () => {
    fetchChildCollect.mockReset();
    fetchChildCollect.mockResolvedValue({ ...read([RAJESH]), value: { ...read([RAJESH]).value, today: "2026-12-23" } });
    await type(nameBox(), "Ramesh Kumar");
    await act(async () => addButton().click());
    expect(fetchChildCollect).toHaveBeenCalledTimes(1);
    expect(page.textContent).toContain("Pick who is making this change.");
    expect(nameBox().value).toBe("Ramesh Kumar");
  });

  it("a second read for Aarav that answers after Rajesh moved to Diya's page does not put Aarav's list on Diya's page", async () => {
    const slow = heldRead();
    fetchChildCollect.mockReset();
    fetchChildCollect.mockReturnValueOnce(slow.promise);
    await act(async () => addButton().click());
    const kamla = person("p-kamla", "Kamla Devi", "grandmother");
    fetchChildCollect.mockResolvedValueOnce({ ...read([RAJESH]), value: { ...read([RAJESH]).value, collect: { ...collect, people: [kamla] } } });
    await act(async () => root.render(createElement(EarlyCollectionSection, { studentId: "stu-diya", childName: "Diya" })));
    expect(fetchChildCollect).toHaveBeenLastCalledWith("stu-diya");
    expect(page.textContent).toContain("Kamla Devi");
    await slow.answer({ ...read([RAJESH]), value: { ...read([RAJESH]).value, collect: { ...collect, people: [RAMESH] } } });
    expect(page.textContent).toContain("Kamla Devi");
    expect(page.textContent).not.toContain("Ramesh Kumar");
  });
});
