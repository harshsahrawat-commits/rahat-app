// @vitest-environment happy-dom
// "Add files" on Write a notice (NoticeForm.tsx; docs/documents.md, "Files the
// sender adds"): which notice offers it, what goes along when Mrs Rao sends
// it, and what a correction brings back. The picker alone is
// components/documents/add-files.test.ts.

import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const rahat = vi.hoisted(() => ({
  /** The files each notice was sent with. */
  sent: [] as string[][],
  answer: { ok: true, id: "n-2", recipients: 30, noSignIn: 0 } as { ok: true; id: string; recipients: number; noSignIn: number } | { ok: false; error: string; field?: string },
  /** While set, a file is still on its way to the store. */
  wait: null as Promise<void> | null,
  /** The store can't take the file. */
  storeFails: false,
}));
vi.mock("@/app/actions/notices", () => ({
  sendNotice: async (_slug: string, _key: string, _words: unknown, _carry: unknown, files: string[]) => {
    rahat.sent.push(files);
    return rahat.answer;
  },
}));
vi.mock("@/app/actions/notice-files", () => ({
  noticeFileLink: async () => ({ ok: true, fileId: "unnamed", path: "p", token: "t" }),
  keepNoticeFile: async (_slug: string, file: { name: string }) => ({ ok: true, fileId: `upload of ${file.name}`, name: file.name }),
}));
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    storage: {
      from: () => ({
        uploadToSignedUrl: async () => {
          await rahat.wait;
          return { error: rahat.storeFails ? new Error("the connection dropped") : null };
        },
      }),
    },
  }),
}));

import { DEFAULT_TERMS } from "@/lib/terms";
import NoticeForm, { type NoticeDraft } from "./NoticeForm";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const SECTION_4A = "00000000-0000-4000-8000-0000000004aa";

/** The zoo trip's notice to 4-A's parents that she withdrew to correct. */
const zooTrip: NoticeDraft = { audience: "section", targets: [SECTION_4A], child: null, title: "Zoo trip", body: "On 15 January. The form is on paper too.", dueOn: "", leadDays: "", urgent: false, asksReply: false };

let page: HTMLElement;
let root: ReturnType<typeof createRoot>;
const goneTo = vi.fn();
beforeEach(() => {
  rahat.sent = [];
  rahat.answer = { ok: true, id: "n-2", recipients: 30, noSignIn: 0 };
  rahat.wait = null;
  rahat.storeFails = false;
  goneTo.mockReset();
  vi.spyOn(window.location, "assign").mockImplementation(goneTo);
  vi.stubGlobal("fetch", async () => Response.json({ ok: true, count: 30, noSignIn: 0 }));
  page = document.createElement("div");
  document.body.append(page);
  root = createRoot(page);
});
afterEach(() => {
  act(() => root.unmount());
  page.remove();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const open = (files: NoticeDraft["files"] = []) =>
  act(async () =>
    root.render(
      createElement(NoticeForm, {
        school: "sunrise",
        schoolId: "s-1",
        kinds: [
          { audience: "section", options: [{ id: SECTION_4A, label: "4-A" }] },
          { audience: "staff", options: [] },
        ],
        terms: DEFAULT_TERMS,
        today: "2027-01-06",
        draft: { ...zooTrip, files },
        rahatReads: false,
      }),
    ),
  );
const button = (name: string) => [...page.querySelectorAll("button")].find((b) => (b.getAttribute("aria-label") ?? b.textContent) === name);
const press = (name: string) => act(async () => button(name)!.click());
const send = () => act(async () => page.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
const writeTo = (audience: string) => act(async () => page.querySelector<HTMLInputElement>(`input[type="radio"][value="${audience}"]`)!.click());
/** The picker as she sees it: on a notice to staff it is there but hidden. */
const picker = () => [...page.querySelectorAll<HTMLInputElement>('input[type="file"]')].find((input) => !input.closest("[hidden]")) ?? null;
const add = (...names: string[]) =>
  act(async () => {
    const input = picker()!;
    Object.defineProperty(input, "files", { configurable: true, value: names.map((n) => new File(["%PDF-1.4"], n, { type: "application/pdf" })) });
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });

describe("Mrs Rao writes to the parents of 4-A about the zoo trip and adds its form (Harsh, 22 December 2026)", () => {
  it("the question before Send now names the form and the packing list, and both go with the notice in that order", async () => {
    await open();
    await add("Zoo trip form.pdf", "Packing list.pdf");
    await send();
    expect(page.textContent).toContain("These 2 files go with it: Zoo trip form.pdf, Packing list.pdf.");
    expect(rahat.sent).toEqual([]);
    await send();
    expect(rahat.sent).toEqual([["upload of Zoo trip form.pdf", "upload of Packing list.pdf"]]);
    expect(goneTo).toHaveBeenCalledWith("/sunrise/notices/n-2?sent=30");
  });

  it("a file added after the question was asked closes it, so she reads the new list before the notice goes", async () => {
    await open();
    await add("Zoo trip form.pdf");
    await send();
    await add("Packing list.pdf");
    expect(page.textContent).not.toContain("go with it");
    await send();
    expect(rahat.sent).toEqual([]);
    expect(page.textContent).toContain("These 2 files go with it: Zoo trip form.pdf, Packing list.pdf.");
  });

  it("Send waits while the form is still on its way, so the notice never goes without it", async () => {
    await open();
    let arrives = () => {};
    rahat.wait = new Promise((done) => (arrives = done));
    await add("Zoo trip form.pdf");
    await send();
    expect(page.textContent).not.toContain("Send now");
    await act(async () => arrives());
    await send();
    await send();
    expect(rahat.sent).toEqual([["upload of Zoo trip form.pdf"]]);
  });

  it("a notice to staff offers no files and takes none along, and hers are there again when she turns back to the parents", async () => {
    await open([{ fileId: "form", name: "Zoo trip form.pdf" }]);
    await writeTo("staff");
    expect(picker()).toBeNull();
    await send();
    expect(page.textContent).not.toContain("go with it");
    await send();
    expect(rahat.sent).toEqual([[]]);
    await writeTo("section");
    expect(button("Remove Zoo trip form.pdf")).toBeTruthy();
  });

  it("a form that can't be added while she looks at All staff is still named, with why, when she turns back to the parents", async () => {
    await open();
    let fails = () => {};
    rahat.wait = new Promise((done) => (fails = done));
    rahat.storeFails = true;
    await add("Zoo trip form.pdf");
    await writeTo("staff");
    await act(async () => fails());
    await writeTo("section");
    expect(document.getElementById("notice-files")!.textContent).toContain("Zoo trip form.pdf: Couldn't add that file. Try again.");
  });

  it("the parents' form arriving leaves her question about the notice to staff open, and doesn't go with it", async () => {
    await open();
    let arrives = () => {};
    rahat.wait = new Promise((done) => (arrives = done));
    await add("Zoo trip form.pdf");
    await writeTo("staff");
    await send();
    expect(button("Send now")).toBeTruthy();
    await act(async () => arrives());
    expect(button("Send now")).toBeTruthy();
    await send();
    expect(rahat.sent).toEqual([[]]);
    await writeTo("section");
    expect(button("Remove Zoo trip form.pdf")).toBeTruthy();
  });

  it("after Withdraw & edit the files are there already, and the one she takes off stays behind", async () => {
    await open([
      { fileId: "old form", name: "Zoo trip form.pdf" },
      { fileId: "list", name: "Packing list.pdf" },
    ]);
    await press("Remove Zoo trip form.pdf");
    await send();
    expect(page.textContent).toContain("This file goes with it: Packing list.pdf.");
    await send();
    expect(rahat.sent).toEqual([["list"]]);
  });

  it("when Rahat can't take one of the files she is told beside them and the keyboard goes there; taking it off clears the words", async () => {
    await open([{ fileId: "form", name: "Zoo trip form.pdf" }]);
    rahat.answer = { ok: false, error: "One of the files can't go with this notice. Remove it, then add it again.", field: "files" };
    await send();
    await send();
    await act(async () => new Promise((done) => requestAnimationFrame(() => done(undefined))));
    const files = document.getElementById("notice-files")!;
    expect(files.textContent).toContain("One of the files can't go with this notice.");
    expect(document.activeElement).toBe(files);
    await press("Remove Zoo trip form.pdf");
    expect(page.textContent).not.toContain("can't go with this notice");
  });
});
