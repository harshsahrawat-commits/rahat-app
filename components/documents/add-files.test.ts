// @vitest-environment happy-dom
// Files on a form for families (homework's worksheets, a notice's files): each
// one chosen is sent under its own type, and each one refused says why.

import { act, createElement, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const store = vi.hoisted(() => ({ sent: [] as File[], wait: null as Promise<void> | null }));
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    storage: {
      from: () => ({
        uploadToSignedUrl: async (_path: string, _token: string, file: File) => {
          store.sent.push(file);
          await store.wait;
          return { error: null };
        },
      }),
    },
  }),
}));

import AddFiles, { type AddedFile, type AddFilesWords } from "./AddFiles";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const words: AddFilesWords = {
  label: "Worksheets",
  hint: "Up to five.",
  add: "Add file",
  addAria: "Add a worksheet",
  adding: "Adding…",
  remove: "Remove",
  removeAria: (name) => `Remove ${name}`,
  tooMany: "Up to five.",
  type: "Choose a PDF or a photo (JPEG or PNG).",
  size: "Up to 10 MB each.",
  empty: "That file is empty.",
  failed: "Couldn't add that file. Try again.",
};

function Form() {
  const [files, setFiles] = useState<AddedFile[]>([]);
  const [adding, setAdding] = useState(false);
  return createElement(AddFiles, {
    words,
    max: 5,
    link: async () => ({ ok: true as const, fileId: crypto.randomUUID(), path: "p", token: "t" }),
    keep: async ({ fileId, name }) => ({ ok: true as const, fileId, name }),
    files,
    onChange: setFiles,
    adding,
    onAdding: setAdding,
    readOnly: false,
  });
}

let page: HTMLElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  store.sent = [];
  store.wait = null;
  page = document.createElement("div");
  document.body.append(page);
  root = createRoot(page);
  act(() => root.render(createElement(Form)));
});
afterEach(() => {
  act(() => root.unmount());
  page.remove();
});

/** Mrs Rao chooses these files together. */
async function choose(...files: File[]) {
  const input = page.querySelector<HTMLInputElement>('input[type="file"]')!;
  Object.defineProperty(input, "files", { configurable: true, value: files });
  await act(async () => {
    input.dispatchEvent(new Event("change", { bubbles: true }));
    await new Promise((done) => setTimeout(done, 0));
  });
}
const refusals = () => [...page.querySelectorAll('[role="alert"]')].map((p) => p.textContent);
const onForm = () => [...page.querySelectorAll("li span")].map((s) => s.textContent);
const pdf = (name: string) => new File(["%PDF"], name, { type: "application/pdf" });
const box = () => page.querySelector<HTMLInputElement>('input[type="file"]');
/** The words above the files, where the keyboard goes when what it was on is gone. */
const heading = () => [...page.querySelectorAll("p")].find((p) => p.textContent === words.label);

describe("Files a member of staff adds for families", () => {
  it("of three chosen together, the good one goes on and both others say why not", async () => {
    await choose(
      new File(["x"], "page 1.docx", { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" }),
      new File(["%PDF"], "page 2.pdf", { type: "application/pdf" }),
      new File(["x"], "page 3.heic", { type: "image/heic" }),
    );
    expect(onForm()).toEqual(["page 2.pdf"]);
    expect(refusals()).toEqual([`page 1.docx: ${words.type}`, `page 3.heic: ${words.type}`]);
  });

  it("a page her phone saved with nothing in it is called empty, not too large, and one over 10 MB too large", async () => {
    await choose(new File([], "page12.pdf", { type: "application/pdf" }), new File([new Uint8Array(10 * 1024 * 1024 + 1)], "poster.png", { type: "image/png" }));
    expect(refusals()).toEqual([`page12.pdf: ${words.empty}`, `poster.png: ${words.size}`]);
    expect(store.sent).toEqual([]);
  });

  it("a PDF the browser gives no type, or another name for one, is sent as a PDF, since the store takes nothing else", async () => {
    await choose(new File(["%PDF"], "Page 12.pdf", { type: "" }), new File(["%PDF"], "Page 13.pdf", { type: "application/x-pdf" }));
    expect(refusals()).toEqual([]);
    expect(store.sent.map((f) => [f.name, f.type])).toEqual([
      ["Page 12.pdf", "application/pdf"],
      ["Page 13.pdf", "application/pdf"],
    ]);
  });

  it("Mrs Rao works by keyboard: Add keeps her place while the worksheet goes up, and does not open again until it is there", async () => {
    let arrives = () => {};
    store.wait = new Promise<void>((done) => (arrives = done));
    box()!.focus();
    await choose(pdf("Page 12.pdf"));
    expect(document.activeElement).toBe(box());
    const pressed = new MouseEvent("click", { bubbles: true, cancelable: true });
    box()!.dispatchEvent(pressed);
    expect(pressed.defaultPrevented).toBe(true);
    await choose(pdf("Page 13.pdf"));
    expect(store.sent.map((f) => f.name)).toEqual(["Page 12.pdf"]);
    await act(async () => {
      arrives();
      await new Promise((done) => setTimeout(done, 0));
    });
    expect(onForm()).toEqual(["Page 12.pdf"]);
    expect(document.activeElement).toBe(box());
  });

  it("Mrs Rao writes on while the fifth worksheet goes up: the keyboard stays in the words she is writing", async () => {
    await choose(...[1, 2, 3, 4].map((n) => pdf(`Page ${n}.pdf`)));
    let arrives = () => {};
    store.wait = new Promise<void>((done) => (arrives = done));
    await choose(pdf("Page 5.pdf"));
    const writing = page.appendChild(document.createElement("textarea"));
    writing.focus();
    await act(async () => {
      arrives();
      await new Promise((done) => setTimeout(done, 0));
    });
    expect(onForm()).toHaveLength(5);
    expect(document.activeElement).toBe(writing);
    writing.remove();
  });

  it("the fifth worksheet takes Add away, and Remove takes its own row away: her place is then the heading, never the top of the page", async () => {
    box()!.focus();
    await choose(...[1, 2, 3, 4, 5].map((n) => pdf(`Page ${n}.pdf`)));
    expect(box()).toBeNull();
    expect(document.activeElement).toBe(heading());
    const remove = page.querySelector<HTMLButtonElement>('button[aria-label="Remove Page 3.pdf"]')!;
    remove.focus();
    act(() => remove.click());
    expect(onForm()).toEqual(["Page 1.pdf", "Page 2.pdf", "Page 4.pdf", "Page 5.pdf"]);
    expect(document.activeElement).toBe(heading());
  });
});
