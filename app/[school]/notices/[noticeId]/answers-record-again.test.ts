// The notice's Answers on its page (should-have a80): beside a family's slip
// signed in ink that stands, whoever may record that family's slip, while
// the notice still takes one, gets "Signed on paper" again, so a slip saved
// with the wrong answer is recorded again with the right one (#1779; the
// coordinator's choice of 23 December 2026, for Harsh to overrule). Which
// families is paper_form_families()'s record_again, proven on a real database
// in the tenant-isolation suite; here the Answers draw the button where it says.

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { NoticeConsents as Consents } from "@/lib/documents/signing/notice-forms";

// The slip's panel calls Rahat's server and storage only when a person presses Save.
vi.mock("@/app/actions/paper-forms", () => ({ paperSlipLink: vi.fn(), recordPaperForm: vi.fn() }));
vi.mock("@/lib/supabase/client", () => ({ createClient: vi.fn() }));

import NoticeConsents from "./NoticeConsents";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const TRIP = id(1);
const AARAV = id(11);
const KABIR = id(12);
const DIYA = id(13);

/** Tarun's trip form: Aarav's slip signed in ink, Kabir's copy signed on Rahat, Diya's slip too. */
const consents: Consents = {
  issue: { id: id(300), number: "DEV/CF/2026-27/0004", title: "Trip consent" },
  familiesSign: 1,
  copies: [
    { copyId: id(501), paperId: id(501), studentId: AARAV, name: "Aarav Test", needed: 1, answers: ["consent"], completedAt: "2026-12-15T06:00:00Z" },
    { copyId: id(201), studentId: KABIR, name: "Kabir Rao", needed: 1, answers: ["consent"], completedAt: "2026-12-14T06:00:00Z" },
    { copyId: id(502), paperId: id(502), studentId: DIYA, name: "Diya Shah", needed: 1, answers: ["no_consent"], completedAt: "2026-12-13T06:00:00Z" },
  ],
};

const answers = (again: { school: string; noticeId: string; students: ReadonlySet<string> } | null) =>
  renderToStaticMarkup(createElement(NoticeConsents, { consents, schoolId: id(2), again }));
const buttons = (html: string) => [...html.matchAll(/<button[^>]*aria-label="Signed on paper: ([^"]*)"[^>]*>/g)].map((m) => m[1]);

describe("Signed on paper again under the notice's Answers", () => {
  it("shows beside Aarav's slip, which Tarun may record again, and not beside Kabir's copy signed on Rahat nor Diya's slip the database did not offer", () => {
    expect(buttons(answers({ school: "sunrise", noticeId: TRIP, students: new Set([AARAV, KABIR]) }))).toEqual(["Aarav Test"]);
  });

  it("shows nowhere when the database offers no slip again, as on a notice closed past its deadline", () => {
    const html = answers(null);
    expect(buttons(html)).toEqual([]);
    // Each slip keeps its photo to download.
    expect(html.match(/Download photo/g)).toHaveLength(2);
  });
});
