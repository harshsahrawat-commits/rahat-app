// @vitest-environment happy-dom
//
// Mistake on a child's Signed forms (should-have a80), pressed as the page
// draws it while Rahat gives no answer at all (the school's wifi down, a new
// version deployed meanwhile): the slip still stands, so the page says Rahat
// couldn't be reached instead of closing the question as if it were marked
// (part 57's review of #1772).

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { COULDNT_REACH, PAPER_FORM_WORDS } from "@/lib/documents/words";
import type { SignedCopyRow } from "@/lib/parent/documents";

const { markPaperFormMistake } = vi.hoisted(() => ({ markPaperFormMistake: vi.fn() }));
vi.mock("@/app/actions/issue", () => ({ showIssuedDocumentToFamily: vi.fn() }));
vi.mock("@/app/actions/paper-forms", () => ({ markPaperFormMistake }));

import ChildDocuments from "./ChildDocuments";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
/** The trip slip Tarun (teacher; Class teacher of 4-A) recorded beside Aarav. */
const trip: SignedCopyRow = { id: id(401), number: "DEV/CF/2026-27/0004", title: "Trip consent", completedAt: "2026-12-15T06:00:00Z", answers: ["consent"], paper: true, canMarkMistake: true };

let root: Root;
let page: HTMLElement;
beforeEach(async () => {
  vi.clearAllMocks();
  page = document.body.appendChild(document.createElement("div"));
  root = createRoot(page);
  await act(async () =>
    root.render(createElement(ChildDocuments, { school: "sunrise", schoolId: id(1), studentId: id(11), first: "Aarav", documents: [], signed: [trip], family: [], mayIssue: false, kinds: [] })),
  );
});
afterEach(async () => {
  await act(async () => root.unmount());
  page.remove();
});

const button = (words: string) => [...page.querySelectorAll("button")].find((b) => b.textContent === words);
const press = (b: Element | undefined) => act(async () => (b as HTMLElement).click());

describe("Mistake on a child's Signed forms when Rahat gives no answer", () => {
  it("Tarun presses Mistake and Mark mistake while the wifi is down, and reads that Rahat couldn't be reached, with the slip and its Mistake still there", async () => {
    markPaperFormMistake.mockRejectedValue(new TypeError("Failed to fetch"));
    await press(button(PAPER_FORM_WORDS.mistake));
    expect(page.textContent).toContain(PAPER_FORM_WORDS.mistakeSure);
    await press(button(PAPER_FORM_WORDS.mistakeYes));
    expect(markPaperFormMistake).toHaveBeenCalledWith("sunrise", { paperId: id(401), studentId: id(11) });
    expect(page.textContent).toContain(COULDNT_REACH);
    expect(page.textContent).toContain("Trip consent");
    expect(button(PAPER_FORM_WORDS.mistake)).toBeDefined();
  });

  it("Tarun reads Rahat's own reason when it refuses the mark", async () => {
    markPaperFormMistake.mockResolvedValue({ ok: false, error: "Only whoever recorded the slip, or the admin, may mark it a mistake." });
    await press(button(PAPER_FORM_WORDS.mistake));
    await press(button(PAPER_FORM_WORDS.mistakeYes));
    expect(page.textContent).toContain("Only whoever recorded the slip, or the admin, may mark it a mistake.");
  });
});
