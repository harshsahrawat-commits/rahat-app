// @vitest-environment happy-dom
// Changes on a progress card not saved yet are never let go without a word
// (review of #2023): beside Save it says they aren't saved, Share asks Mrs Das
// to save the card first instead of sending what was saved before, and
// leaving the page asks first, also by the side menu, whose links move inside
// Rahat without loading a page.

import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { saveProgressCard, shareProgressCards } = vi.hoisted(() => ({ saveProgressCard: vi.fn(), shareProgressCards: vi.fn() }));
vi.mock("@/app/actions/progress-card", () => ({ saveProgressCard, shareProgressCards }));
vi.mock("@/components/app/use-refresh-page", () => ({ useRefreshPage: () => () => {} }));

import CardForm from "./CardForm";
import { PROGRESS_CARD_COPY } from "./copy";
import ShareCards from "./ShareCards";
import { loadInstead } from "./unsaved";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const SEEN = "2026-12-20T06:30:00.654321+00:00";
let page: HTMLElement;
let root: ReturnType<typeof createRoot>;

/** UKG-A's page for Term 2 with Aarav's card open, his Language saved as Beginner; two finished cards wait to be shared. */
async function open(shared: string | null = null) {
  page = document.createElement("div");
  document.body.append(page);
  root = createRoot(page);
  await act(async () =>
    root.render(
      createElement(
        "div",
        null,
        createElement(ShareCards, { school: "sunrise", sectionId: "ukg-a", termId: "t2", ready: 2, unfinished: 1 }),
        createElement(CardForm, {
          school: "sunrise",
          studentId: "aarav",
          childName: "Aarav Kumar",
          termId: "t2",
          areas: { language: { level: "beginner" } },
          seen: SEEN,
          reopen: "/sunrise/your-class/progress-card?section=ukg-a&term=t2&child=aarav",
          shared,
        }),
      ),
    ),
  );
}
beforeEach(async () => {
  saveProgressCard.mockReset();
  shareProgressCards.mockReset();
  await open();
});
afterEach(() => {
  act(() => root.unmount());
  page.remove();
});

const radio = (area: string, level: string) => page.querySelector<HTMLInputElement>(`input[name="level-${area}"][value="${level}"]`)!;
const pick = (area: string, level: string) => act(async () => radio(area, level).click());
const press = (label: string) =>
  act(async () => [...page.querySelectorAll("button")].filter((b) => b.textContent === label).at(-1)!.click());
const type = (area: string, words: string) =>
  act(async () => {
    const box = page.querySelector<HTMLTextAreaElement>(`#remark-${area}`)!;
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(box, words);
    box.dispatchEvent(new Event("input", { bubbles: true }));
  });
const save = () => act(async () => page.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
const asksBeforeLeaving = () => !window.dispatchEvent(new Event("beforeunload", { cancelable: true }));
const text = () => page.textContent ?? "";

describe("a progress card with changes not saved yet", () => {
  it("Mrs Das moves Aarav's Language to Proficient and doesn't save: the page says it isn't saved, the browser asks before she leaves, and Share asks her to save it first, sending nothing", async () => {
    expect(asksBeforeLeaving()).toBe(false);
    await pick("language", "proficient");
    expect(text()).toContain("Not saved yet.");
    expect(asksBeforeLeaving()).toBe(true);
    await press("Share");
    expect(text()).toContain("Save Aarav Kumar's card first: its changes aren't saved yet, and Share sends cards as they were last saved.");
    expect(text()).not.toContain("Share 2 cards with the families?");
    expect(shareProgressCards).not.toHaveBeenCalled();
  });

  it("she was asked 'Share 2 cards with the families?' and changed Aarav's card before answering: Share still sends nothing until it is saved", async () => {
    await press("Share");
    expect(text()).toContain("Share 2 cards with the families?");
    await pick("language", "proficient");
    await press("Share");
    expect(shareProgressCards).not.toHaveBeenCalled();
    expect(text()).toContain("Save Aarav Kumar's card first");
  });

  it("once she saves, the page no longer says so, leaving asks nothing, and Share asks to send the cards; the save sends back when the card was last saved", async () => {
    saveProgressCard.mockResolvedValue({ ok: true, savedAt: "2026-12-26T07:00:00.111111+00:00" });
    await pick("language", "proficient");
    await save();
    expect(saveProgressCard.mock.calls[0]![1]).toMatchObject({ studentId: "aarav", termId: "t2", seen: SEEN });
    expect(text()).not.toContain("Not saved yet.");
    expect(asksBeforeLeaving()).toBe(false);
    await press("Share");
    expect(text()).toContain("Share 2 cards with the families?");
    expect(text()).not.toContain("Save Aarav Kumar's card first");
  });

  it("Mrs Das writes only a remark under Aarav's Language, his level unchanged: the page says it isn't saved, Share asks her to save it first, and Save sends the remark", async () => {
    saveProgressCard.mockResolvedValue({ ok: true, savedAt: "2026-12-26T07:00:00.111111+00:00" });
    await type("language", "Names every colour in the story.");
    expect(text()).toContain("Not saved yet.");
    expect(asksBeforeLeaving()).toBe(true);
    await press("Share");
    expect(text()).toContain("Save Aarav Kumar's card first");
    expect(shareProgressCards).not.toHaveBeenCalled();
    await save();
    expect(saveProgressCard.mock.calls[0]![1].areas.language).toEqual({ level: "beginner", remark: "Names every colour in the story." });
    expect(text()).not.toContain("Not saved yet.");
  });

  it("setting Language back to Beginner by hand undoes the change: nothing asks", async () => {
    await pick("language", "proficient");
    await pick("language", "beginner");
    expect(asksBeforeLeaving()).toBe(false);
    expect(text()).not.toContain("Not saved yet.");
  });

  it("with the change not saved, a press on the side menu's Home loads the page instead of moving inside Rahat, so the browser asks first", async () => {
    await pick("language", "proficient");
    const home = document.createElement("a");
    home.href = "/sunrise";
    document.body.append(home);
    const press = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 });
    let moved: string | null = null;
    const spy = vi.spyOn(window.location, "assign").mockImplementation((to) => void (moved = String(to)));
    home.dispatchEvent(press);
    expect(press.defaultPrevented).toBe(true);
    expect(moved).toBe(new URL("/sunrise", window.location.href).href);
    spy.mockRestore();
    home.remove();
  });

  it("with nothing unsaved, the side menu moves as it always does", async () => {
    const home = document.createElement("a");
    home.href = "/sunrise";
    document.body.append(home);
    const press = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 });
    home.addEventListener("click", (e) => e.preventDefault());
    const spy = vi.spyOn(window.location, "assign").mockImplementation(() => {});
    home.dispatchEvent(press);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
    home.remove();
  });
});

describe("which presses on a link load the page instead", () => {
  const here = new URL("https://app.userahat.com/sunrise/your-class/progress-card?section=ukg-a&term=t2&child=aarav") as unknown as Location;
  const linkPress = (href: string, init: MouseEventInit = {}, attrs: Record<string, string> = {}) => {
    const a = document.createElement("a");
    a.setAttribute("href", href);
    for (const [k, v] of Object.entries(attrs)) a.setAttribute(k, v);
    const span = document.createElement("span");
    a.append(span);
    document.body.append(a);
    const e = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0, ...init });
    Object.defineProperty(e, "target", { value: span });
    const to = loadInstead(e, here);
    a.remove();
    return to;
  };

  it("another page of Rahat, pressed on the words inside its link, loads it", () => {
    expect(linkPress("https://app.userahat.com/sunrise/your-class")).toBe("https://app.userahat.com/sunrise/your-class");
  });

  it("a new tab, a download, another site, a Ctrl-press or the same address are left alone", () => {
    expect(linkPress("https://app.userahat.com/sunrise", {}, { target: "_blank" })).toBeNull();
    expect(linkPress("https://app.userahat.com/sunrise/file.pdf", {}, { download: "" })).toBeNull();
    expect(linkPress("https://ncert.nic.in/")).toBeNull();
    expect(linkPress("https://app.userahat.com/sunrise", { ctrlKey: true })).toBeNull();
    expect(linkPress("https://app.userahat.com/sunrise/your-class/progress-card?section=ukg-a&term=t2&child=aarav#card")).toBeNull();
  });
});

describe("a shared progress card", () => {
  it("Aarav's card, shared on 1 December and written by Meena Das, is shown as it was: no form, no Save, and it says who wrote it, not that she shared it", async () => {
    act(() => root.unmount());
    page.remove();
    await open(PROGRESS_CARD_COPY.sharedCard("1 December 2026", "Meena Das"));
    expect(page.querySelector("form")).toBeNull();
    expect([...page.querySelectorAll("button")].map((b) => b.textContent)).toEqual(["Share"]);
    expect(text()).toContain("Shared with the family on 1 December 2026. Written by Meena Das. A shared card is kept as it is.");
  });
});
