// @vitest-environment happy-dom
// "Hand in" under a piece of homework (HandIn.tsx; docs/homework.md): what one
// parent sends when the other has handed something in meanwhile. The database
// refuses to replace it (hand_in_homework(), tested on a real one in
// supabase/rls.integration.test.ts); here, what Aarav's mother then sees.

import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HAND_IN_WORDS } from "@/lib/homework/hand-in-words";

type File1 = { fileId: string; name: string };
const rahat = vi.hoisted(() => ({
  /** A photo on its way waits for this one. */
  wait: null as Promise<void> | null,
  /** Whether only the next one waits for it. */
  once: false,
  /** Each list handed in, with what the page said was there. */
  sent: [] as { files: string[]; shown: string[] }[],
  answers: [] as ({ ok: true; value: null } | { ok: false; error: string; moved?: true })[],
}));
vi.mock("./hand-in-photo", () => ({ readyToHandIn: async (file: File, type: string) => ({ blob: file, type, name: file.name }) }));
vi.mock("./parent-api", () => ({
  UNREACHABLE: "Couldn't reach Rahat.",
  askHandInLink: async () => ({ ok: true, value: { fileId: "unnamed", url: "https://store.test/up" } }),
  sendFileBytes: async () => {
    const wait = rahat.wait;
    if (rahat.once) rahat.wait = null;
    await wait;
    return { ok: true, value: null };
  },
  keepHandInFile: async (_s: string, _h: string, file: { name: string }) => ({ ok: true, value: { fileId: `id of ${file.name}`, name: file.name } }),
  handInHomework: async (_s: string, _h: string, files: string[], shown: string[]) => {
    rahat.sent.push({ files, shown });
    return rahat.answers.shift()!;
  },
}));

import HandIn from "./HandIn";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const HIS = { fileId: "his", name: "Page 13.jpg" };
const WORDS = HAND_IN_WORDS.errors;
const MOVED = { ok: false as const, error: WORDS.moved, moved: true as const };

let page: HTMLElement;
let root: ReturnType<typeof createRoot>;
/** What the homework holds each time the page reads it again; null when it cannot. */
let now: readonly File1[] | null;
beforeEach(() => {
  rahat.wait = null;
  rahat.once = false;
  rahat.sent = [];
  rahat.answers = [];
  page = document.createElement("div");
  document.body.append(page);
  root = createRoot(page);
});
afterEach(() => {
  act(() => root.unmount());
  page.remove();
});

const open = async (handedIn: readonly File1[]) => {
  act(() => root.render(createElement(HandIn, { studentId: "aarav", homeworkId: "h-1", piece: "Hindi homework", handedIn, onDone: async () => now })));
  await press(handedIn.length > 0 ? "Change" : "Hand in");
};
const press = (name: string) => act(async () => [...page.querySelectorAll("button")].find((b) => b.textContent === name)!.click());
const add = (...names: string[]) => choose(...names.map((n) => new File(["page"], n, { type: n.endsWith(".heic") ? "image/heic" : "image/jpeg" })));
const choose = (...files: File[]) =>
  act(async () => {
    const input = page.querySelector<HTMLInputElement>('input[type="file"]')!;
    Object.defineProperty(input, "files", { configurable: true, value: files });
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
const listed = () => [...page.querySelectorAll("li span:first-child")].map((s) => s.textContent);
const box = () => page.querySelector<HTMLInputElement>('input[type="file"]');
/** The words above the photos, where the keyboard goes when what it was on is gone. */
const heading = () => [...page.querySelectorAll("p")].find((p) => p.textContent === HAND_IN_WORDS.files);
const said = () => page.querySelector('[role="alert"]')?.textContent;

describe("Handing homework in", () => {
  it("his mother works by keyboard: Add keeps her place while the photo goes up, and does not open again until it is there", async () => {
    await open([]);
    let arrives = () => {};
    rahat.wait = new Promise<void>((done) => (arrives = done));
    box()!.focus();
    await add("Page 12.jpg");
    const pressed = new MouseEvent("click", { bubbles: true, cancelable: true });
    box()!.dispatchEvent(pressed);
    expect(pressed.defaultPrevented).toBe(true);
    expect(box()!.disabled).toBe(false);
    await act(async () => arrives());
    expect(listed()).toEqual(["Page 12.jpg"]);
    expect(document.activeElement).toBe(box());
  });

  it("the fifth photo takes Add away, and Remove takes its own row away: her place is then Add or the heading, never the top of the page", async () => {
    await open([]);
    box()!.focus();
    await add("a.jpg", "b.jpg", "c.jpg", "d.jpg", "e.jpg");
    expect(box()).toBeNull();
    expect(document.activeElement).toBe(heading());
    const remove = (name: string) => {
      const button = page.querySelector<HTMLButtonElement>(`button[aria-label="${HAND_IN_WORDS.removeAria(name)}"]`)!;
      button.focus();
      act(() => button.click());
    };
    // Add comes back with the first one taken off, and takes the keyboard as it does when the form opens.
    remove("c.jpg");
    expect(document.activeElement).toBe(box());
    remove("d.jpg");
    expect(listed()).toEqual(["a.jpg", "b.jpg", "e.jpg"]);
    expect(document.activeElement).toBe(heading());
  });

  it("his mother picks three pages and two are in a format Rahat does not take: each is named with its reason, and the third is on the list", async () => {
    await open([]);
    await add("page 1.heic", "page 2.jpg", "page 3.heic");
    expect([...page.querySelectorAll('[role="alert"] p')].map((p) => p.textContent)).toEqual([`page 1.heic: ${WORDS.type}`, `page 3.heic: ${WORDS.type}`]);
    expect(listed()).toEqual(["page 2.jpg"]);
  });

  it("a photo that never finished saving on her phone is said to be empty, not too large", async () => {
    await open([]);
    await choose(new File([], "Page 12.jpg", { type: "image/jpeg" }));
    expect(said()).toBe("Page 12.jpg: That file is empty. Choose it again.");
    expect(listed()).toEqual([]);
  });

  it("his father handed in page 13 while his mother had the page open: she is told, sees it above her own page 12, and one more press hands in both", async () => {
    await open([]);
    await add("Page 12.jpg");
    rahat.answers = [MOVED, { ok: true, value: null }];
    now = [HIS];
    await press("Hand in");
    expect(said()).toBe(WORDS.moved);
    expect(listed()).toEqual(["Page 13.jpg", "Page 12.jpg"]);
    await press("Hand in");
    expect(rahat.sent).toEqual([
      { files: ["id of Page 12.jpg"], shown: [] },
      { files: ["his", "id of Page 12.jpg"], shown: ["his"] },
    ]);
    // Handed in: the form closes.
    expect(page.querySelector('input[type="file"]')).toBeNull();
  });

  it("a photo his father took off while his mother changed the list does not come back with hers", async () => {
    await open([HIS]);
    await add("Page 12.jpg");
    rahat.answers = [MOVED];
    now = [{ fileId: "new", name: "Page 14.jpg" }];
    await press("Hand in");
    expect(listed()).toEqual(["Page 14.jpg", "Page 12.jpg"]);
  });

  it("she picks six photos at once: she is told five is the most, and none goes up", async () => {
    await open([]);
    await add("a.jpg", "b.jpg", "c.jpg", "d.jpg", "e.jpg", "f.jpg");
    expect(said()).toBe(WORDS.tooMany);
    expect(listed()).toEqual([]);
  });

  it("the connection drops while the first of two pages goes up: it is named, and the second still goes", async () => {
    await open([]);
    rahat.wait = Promise.reject(new TypeError("Failed to fetch"));
    rahat.wait.catch(() => {});
    rahat.once = true;
    await add("Page 12.jpg", "Page 13.jpg");
    expect(said()).toBe("Page 12.jpg: Couldn't reach Rahat.");
    expect(listed()).toEqual(["Page 13.jpg"]);
  });

  it("once it is handed in, or she presses Cancel, the keyboard goes back to the button that opened the form", async () => {
    await open([]);
    await press("Cancel");
    expect(document.activeElement?.textContent).toBe("Hand in");
    await press("Hand in");
    await add("Page 12.jpg");
    rahat.answers = [{ ok: true, value: null }];
    now = [HIS];
    await press("Hand in");
    expect(document.activeElement?.textContent).toBe("Hand in");
  });

  it("when the two lists come to more than five, she takes one off before anything is sent", async () => {
    await open([]);
    await add("a.jpg", "b.jpg", "c.jpg", "d.jpg", "e.jpg");
    rahat.answers = [MOVED];
    now = [HIS];
    await press("Hand in");
    expect(listed()).toHaveLength(6);
    await press("Hand in");
    expect(said()).toBe(WORDS.tooMany);
    expect(rahat.sent).toHaveLength(1);
  });

  it("when the page cannot read what is there now, it says Rahat could not be reached and keeps her list", async () => {
    await open([]);
    await add("Page 12.jpg");
    rahat.answers = [MOVED];
    now = null;
    await press("Hand in");
    expect(said()).toBe("Couldn't reach Rahat.");
    expect(listed()).toEqual(["Page 12.jpg"]);
  });

  it("when the page cannot be read again after her photo went through, it says so on the screen, and Change starts from what she handed in", async () => {
    await open([]);
    await add("Page 12.jpg");
    rahat.answers = [{ ok: true, value: null }, { ok: true, value: null }];
    now = null;
    await press("Hand in");
    const told = page.querySelector('[role="status"]')!;
    expect(told.textContent).toBe(HAND_IN_WORDS.done);
    expect(told.className).not.toContain("sr-only");
    expect(box()).toBeNull();
    await press("Change");
    expect(listed()).toEqual(["Page 12.jpg"]);
    await add("Page 13.jpg");
    await press("Hand in");
    expect(rahat.sent[1]).toEqual({ files: ["id of Page 12.jpg", "id of Page 13.jpg"], shown: ["id of Page 12.jpg"] });
  });

  it("once the page has been read again, what it says is there takes the place of what she sent", async () => {
    const show = (handedIn: readonly File1[]) =>
      act(() => root.render(createElement(HandIn, { studentId: "aarav", homeworkId: "h-1", piece: "Hindi homework", handedIn, onDone: async () => now })));
    await open([]);
    await add("Page 12.jpg");
    rahat.answers = [{ ok: true, value: null }];
    now = null;
    await press("Hand in");
    show([HIS]);
    expect(page.querySelector('[role="status"]')!.className).toContain("sr-only");
    await press("Change");
    expect(listed()).toEqual(["Page 13.jpg"]);
  });
});
