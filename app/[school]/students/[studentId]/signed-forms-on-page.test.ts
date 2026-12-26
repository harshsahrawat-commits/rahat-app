// "Signed forms" on a child's page under Students (should-have a80): Mistake
// shows only beside a slip signed in ink that the person may mark, which
// child_forms_signed_on_paper() decides (whoever recorded it, while still
// staff, or the admin; proven on a real database in the tenant-isolation
// suite). Everyone else who reads the child's Signed forms gets the photo
// alone, and a form signed on Rahat never offers Mistake. "Signed on paper"
// shows again beside the slip that stands where paper_form_families() says
// the person may record it again (record_again, #1779; the coordinator's
// choice of 23 December 2026), so a slip saved with the wrong answer is
// corrected from here.

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { SignedCopyRow } from "@/lib/parent/documents";

// The page's buttons call Rahat's server only when a person presses them.
vi.mock("@/app/actions/issue", () => ({ showIssuedDocumentToFamily: vi.fn() }));
vi.mock("@/app/actions/paper-forms", () => ({ markPaperFormMistake: vi.fn(), paperSlipLink: vi.fn(), recordPaperForm: vi.fn() }));
vi.mock("@/lib/supabase/client", () => ({ createClient: vi.fn() }));
// What the page hands the slip's panel, noted as the page draws it; the panel itself is drawn as on the page.
const panels = vi.hoisted(() => [] as Array<Record<string, unknown>>);
vi.mock("../../notices/PaperSlip", async (importOriginal) => {
  const real = (await importOriginal<typeof import("../../notices/PaperSlip")>()).default;
  const { createElement } = await import("react");
  return {
    default: (props: Parameters<typeof real>[0]) => {
      panels.push(props);
      return createElement(real, props);
    },
  };
});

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

const again = (html: string) => [...html.matchAll(/<button[^>]*aria-label="Signed on paper: ([^"]*)"[^>]*>/g)].map((m) => m[1]);

describe("Signed on paper again on a child's Signed forms", () => {
  it("shows beside the trip slip that stands, which Tarun may record again, named by its form, and beside no other form", () => {
    const rows = signed.map((row) => (row.id === id(401) ? { ...row, recordAgain: { noticeId: id(301) } } : row));
    expect(again(page(rows))).toEqual(["Trip consent"]);
  });

  it("shows nowhere when the database offers no slip again, as on a closed notice or to the office", () => {
    expect(again(page(signed))).toEqual([]);
  });

  it("opens on the trip notice and Aarav, saying the newest slip counts, so Save corrects Aarav's slip on that notice", () => {
    panels.length = 0;
    page(signed.map((row) => (row.id === id(401) ? { ...row, recordAgain: { noticeId: id(301) } } : row)));
    // The notice's id, not the slip's (the server refuses a slip's id as a notice he may not record for), and "again",
    // which tells him to record a slip again only to correct its answer and that the newest one counts.
    expect(panels).toEqual([expect.objectContaining({ noticeId: id(301), studentId: id(11), name: "Aarav", about: "Trip consent", again: true })]);
  });
});
