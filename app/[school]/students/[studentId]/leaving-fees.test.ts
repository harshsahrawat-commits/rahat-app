// What the Leaving part on a child's page shows whoever keeps fees (audit F-021, item d55): what the family still
// owes up to the last day, "Open fees" only when the child's fees page shows every month of it, and, beside Make
// certificate, the note never to write the family's arrears on a transfer certificate that asks about dues. Part 46's
// first review of #1577 (finding 3) broke each of these and no test noticed.

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { SchoolFormat } from "@/lib/documents/layouts";
import type { LeaverOwed } from "@/lib/fees/owed";
import { LEAVING_COPY as w } from "./copy";

// The part's buttons call server actions; drawing it calls none, so they are stood in for.
vi.mock("@/app/actions/leaving", () => ({ recordLeaving: vi.fn() }));
vi.mock("@/app/actions/documents", () => ({ createWorkspaceDocumentFromFormat: vi.fn() }));
vi.mock("@/app/actions/leaving-list", () => ({ previewChildLeaving: vi.fn() }));

const { default: Leaving } = await import("./Leaving");

const KABIR = "33333333-3333-3333-3333-333333333333";
const FEES_PAGE = `/dev-school/fees/children/${KABIR}`;

/** Kabir's Leaving part as Mrs Kapoor (admin; keeps fees, admits children, issues certificates) sees it once 15 January 2027 is recorded. */
function kabirsPart(owed: LeaverOwed | null, formats: SchoolFormat[] = []): string {
  return renderToStaticMarkup(
    createElement(Leaving, {
      school: "dev-school",
      studentId: KABIR,
      first: "Kabir",
      leaving: { admitted: true, leftOn: "2027-01-15", reason: "Moving to Pune" },
      mayRecord: false,
      tc: { formats, terms: [], firstTerm: null },
      today: "2027-01-20",
      owed,
      familyDays: 90,
    }),
  );
}

const transferCertificate = (asksDues: boolean): SchoolFormat => ({
  id: "f1",
  kind: "certificate",
  name: "Transfer certificate",
  needs: { child: true, term: false },
  ...(asksDues ? { asksDues: true } : {}),
});

describe("what Kabir's family still owes, on his Leaving part, for whoever keeps fees", () => {
  it("Mrs Kapoor (admin; keeps fees) reads that Kabir still owes ₹7,000 for Dec 2026, with Open fees to his fees page", () => {
    const html = kabirsPart({ amount: 7000, months: ["2026-12-01"], onFeesPage: true });
    expect(html).toContain("Fees still owed: ₹7,000 for Dec 2026.");
    expect(html).not.toContain(w.fees.none);
    expect(html).toContain(`href="${FEES_PAGE}"`);
  });

  it("a family that owes nothing reads 'No fees owed.', never a sum", () => {
    const html = kabirsPart({ amount: 0, months: [], onFeesPage: true });
    expect(html).toContain(w.fees.none);
    expect(html).not.toContain("Fees still owed");
  });

  it("when a month owed is in a session after this one, which his fees page does not reach until it is made current, there is no Open fees", () => {
    const html = kabirsPart({ amount: 14000, months: ["2027-03-01", "2027-04-01"], onFeesPage: false });
    expect(html).toContain("Fees still owed: ₹14,000");
    expect(html).not.toContain(FEES_PAGE);
    expect(html).not.toContain(w.fees.open);
  });

  it("someone who keeps no fees sees no fee line at all", () => {
    const html = kabirsPart(null);
    expect(html).not.toContain("Fees still owed");
    expect(html).not.toContain(w.fees.none);
  });
});

describe("the note beside Make certificate on a transfer certificate that asks about dues", () => {
  it("Kabir's school's transfer certificate asks the month up to which dues were paid: the note never to write what the family owes shows", () => {
    expect(kabirsPart(null, [transferCertificate(true)])).toContain(w.tc.duesNote);
  });

  it("a transfer certificate that asks nothing about dues carries no such note", () => {
    const html = kabirsPart(null, [transferCertificate(false)]);
    expect(html).toContain(w.tc.make);
    expect(html).not.toContain(w.tc.duesNote);
  });
});
