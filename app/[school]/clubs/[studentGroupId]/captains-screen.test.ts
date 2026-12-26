// @vitest-environment happy-dom
// The Captains part of a house's, a club's or a team's page, drawn as a person sees it: who stands on which card,
// what a child who joins on a later day is called, and where the keyboard is once a captain has been removed.

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { blockFocusBehindModals } from "@/lib/test-utils/modal-focus";
import { DEFAULT_TERMS } from "@/lib/terms";
import type { GroupChild } from "./read";

const { setStudentGroupPost } = vi.hoisted(() => ({ setStudentGroupPost: vi.fn(async () => ({ ok: true as const })) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/app/actions/clubs", () => ({ setStudentGroupPost }));

import Captains from "./Captains";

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
  vi.clearAllMocks();
});

const child = (name: string, more: Partial<GroupChild> = {}): GroupChild => ({
  memberId: `m-${name.toLowerCase()}`,
  studentId: name.toLowerCase(),
  name,
  section: "8-A",
  rollNo: null,
  post: null,
  from: null,
  ...more,
});
/** Diya joins the club on 4 January; the day these children are read is before it. */
const DIYA = child("Diya", { section: "4-A", from: "2027-01-04" });

const draw = (students: GroupChild[]) =>
  act(() => root.render(createElement(Captains, { school: "dev-school", terms: DEFAULT_TERMS, group: "Chess Club", students, mayChange: true })));
const card = (name: string) => [...page.querySelectorAll("article")].find((a) => a.querySelector("h3")!.textContent === name)!;
/** Each child's line as it is seen; a screen reader hears a comma where the dot is drawn. */
const onCard = (name: string) => [...card(name).querySelectorAll("li p")].map((p) => p.textContent!.replaceAll("· , ", "· "));
const press = async (scope: ParentNode, words: string) => {
  await act(async () => {
    [...scope.querySelectorAll("button")].find((b) => b.textContent === words)!.click();
    // Long enough for the save to answer and for a box's close to be heard.
    await new Promise((done) => setTimeout(done, 30));
  });
};
const choose = (scope: ParentNode, memberId: string) =>
  act(() => {
    const list = scope.querySelector("select")!;
    list.value = memberId;
    list.dispatchEvent(new Event("change", { bubbles: true }));
  });

describe("the captains of the Chess Club, on its page", () => {
  it("shows Rohan on the Captain card alone and Meera on the Vice-captain card alone", () => {
    draw([child("Rohan", { post: "captain" }), child("Meera", { post: "vice_captain" }), child("Aarav")]);
    expect(onCard("Captain")).toEqual(["Rohan · 8-A"]);
    expect(onCard("Vice-captain")).toEqual(["Meera · 8-A"]);
  });

  it("removing Rohan as captain leaves him no post, not the other one, and leaves the keyboard on Captains once the box has closed", async () => {
    draw([child("Rohan", { post: "captain" }), child("Aarav")]);
    await press(card("Captain"), "Remove");
    await press(page.querySelector("dialog")!, "Remove");
    expect(setStudentGroupPost.mock.calls).toEqual([["dev-school", "m-rohan", null]]);
    // The page redraws without him, and his row leaves with its box.
    draw([child("Rohan"), child("Aarav")]);
    await act(() => new Promise((done) => setTimeout(done, 30)));
    expect(page.textContent).toContain("Rohan is no longer captain of Chess Club.");
    expect(document.activeElement?.textContent).toBe("Captains");
  });

  it("says that Diya, who joins on 4 January, is captain from that day: in the list of children, once saved, and on the card", async () => {
    draw([DIYA, child("Aarav")]);
    await press(card("Captain"), "Add");
    expect([...card("Captain").querySelectorAll("option")].map((o) => o.textContent)).toEqual(["Choose a child", "Diya, from 4 January 2027", "Aarav"]);
    choose(card("Captain"), DIYA.memberId);
    await press(card("Captain"), "Save");
    expect(setStudentGroupPost.mock.calls).toEqual([["dev-school", "m-diya", "captain"]]);
    expect(page.textContent).toContain("Diya is captain of Chess Club from 4 January 2027.");
    expect(page.textContent).not.toContain("now captain");
    draw([{ ...DIYA, post: "captain" }, child("Aarav")]);
    expect(onCard("Captain")).toEqual(["Diya · 4-A · from 4 January 2027"]);
    // Made vice-captain instead, she is not called captain now either.
    await press(card("Vice-captain"), "Add");
    choose(card("Vice-captain"), DIYA.memberId);
    expect(card("Vice-captain").textContent).toContain("Diya is captain from 4 January 2027, and will be vice-captain instead.");
  });

  it("says of Aarav, who is in the club already, that he is captain now", async () => {
    draw([DIYA, child("Aarav")]);
    await press(card("Captain"), "Add");
    choose(card("Captain"), "m-aarav");
    await press(card("Captain"), "Save");
    expect(page.textContent).toContain("Aarav is now captain of Chess Club.");
    expect(document.activeElement?.textContent).toBe("Captains");
  });
});
