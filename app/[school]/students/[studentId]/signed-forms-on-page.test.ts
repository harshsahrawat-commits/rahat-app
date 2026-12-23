// "Signed forms" on a child's page under Students (should-have a80): Mistake
// shows only beside a slip signed in ink that the person may mark, which
// child_forms_signed_on_paper() decides (whoever recorded it, while still
// staff, or the admin; proven on a real database in the tenant-isolation
// suite). Everyone else who reads the child's Signed forms gets the photo
// alone, and a form signed on Rahat never offers Mistake.

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { SignedCopyRow } from "@/lib/parent/documents";

// The page's buttons call Rahat's server only when a person presses them.
vi.mock("@/app/actions/issue", () => ({ showIssuedDocumentToFamily: vi.fn() }));
vi.mock("@/app/actions/paper-forms", () => ({ markPaperFormMistake: vi.fn() }));

import ChildDocuments from "./ChildDocuments";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

/** Aarav's Signed forms: the trip slip Tarun recorded, the mela slip Mrs Rao recorded, and the sports-day form signed on Rahat. */
const signed: SignedCopyRow[] = [
  { id: id(401), number: "DEV/CF/2026-27/0004", title: "Trip consent", completedAt: "2026-12-15T06:00:00Z", answers: ["consent"], paper: true, canMarkMistake: true },
  { id: id(402), number: "DEV/CF/2026-27/0005", title: "Mela consent", completedAt: "2026-12-14T06:00:00Z", answers: ["no_consent"], paper: true },
  { id: id(201), number: "DEV/CF/2026-27/0006", title: "Sports day consent", completedAt: "2026-12-13T06:00:00Z", answers: ["consent"] },
];

const page = (rows: SignedCopyRow[]) =>
  renderToStaticMarkup(
    createElement(ChildDocuments, {
      school: "sunrise",
      schoolId: id(1),
      studentId: id(11),
      first: "Aarav",
      documents: [],
      signed: rows,
      family: [],
      mayIssue: false,
      kinds: [],
    }),
  );
const mistakes = (html: string) => [...html.matchAll(/<button[^>]*aria-label="Mistake: ([^"]*)"[^>]*>/g)].map((m) => m[1]);

describe("Mistake on a child's Signed forms", () => {
  it("shows beside the trip slip Tarun recorded, for Tarun, and beside no other form", () => {
    const html = page(signed);
    expect(mistakes(html)).toEqual(["Trip consent"]);
    // Every slip still has its photo to download; the form signed on Rahat its copy.
    expect(html.match(/Download photo/g)).toHaveLength(2);
    expect(html).toContain("Download copy");
  });

  it("shows nowhere to the principal, who reads Aarav's Signed forms but recorded none of these slips", () => {
    expect(mistakes(page(signed.map(({ canMarkMistake: _mayMark, ...row }) => row)))).toEqual([]);
  });
});
