import { describe, expect, it } from "vitest";
import { toChildDocuments, toSignedCopies } from "./documents";

/** A child's documents as the parent endpoint sends them: field by field, never the file's place in the bucket. */

const row = (o: Partial<Parameters<typeof toChildDocuments>[0][number]> = {}) => ({
  id: "i1",
  kind: "certificate",
  number: "DPS/CT/2026-27/0001",
  title: "Bonafide certificate",
  issued_on: "2026-11-03",
  storage_path: "school/issued/i1.pdf",
  shown_at: "2026-11-03T06:00:00Z",
  replaces: null,
  replaced_by: null,
  term: null,
  stands: true,
  ...o,
});

describe("toChildDocuments", () => {
  it("sends each document's own fields and never where its file is kept", () => {
    const out = toChildDocuments([row()]);
    expect(out).toEqual({
      documents: [
        {
          id: "i1",
          kind: "certificate",
          number: "DPS/CT/2026-27/0001",
          title: "Bonafide certificate",
          issuedOn: "2026-11-03",
          shownAt: "2026-11-03T06:00:00Z",
          replaces: null,
          replacedBy: null,
          term: null,
          stands: true,
        },
      ],
      signed: [],
    });
    expect(JSON.stringify(out)).not.toContain("issued/i1.pdf");
  });

  it("puts a replaced copy right below the correction, newest first otherwise", () => {
    const out = toChildDocuments([
      row({ id: "i3", number: "DPS/CT/2026-27/0003", replaces: "DPS/CT/2026-27/0001" }),
      row({ id: "i2", number: "DPS/LT/2026-27/0002", kind: "letter", title: "Letter" }),
      row({ id: "i1", replaced_by: "DPS/CT/2026-27/0003" }),
    ]);
    expect(out.documents.map((d) => [d.id, d.replaces, d.replacedBy])).toEqual([
      ["i3", "DPS/CT/2026-27/0001", null],
      ["i1", null, "DPS/CT/2026-27/0003"],
      ["i2", null, null],
    ]);
  });
});

describe("the yearly fee certificate for income tax in a child's documents (docs/fees.md, part 9)", () => {
  it("check 6: Kabir's certificate that counted a cheque the bank returned is sent as no longer standing", () => {
    const out = toChildDocuments([row({ kind: "fee_tax_certificate", number: "DPS/FT/2026-27/0004", stands: false })]);
    expect(out.documents[0]).toMatchObject({ number: "DPS/FT/2026-27/0004", stands: false, replacedBy: null });
  });
});

describe("toSignedCopies", () => {
  const copy = (o: Partial<Parameters<typeof toSignedCopies>[0][number]> = {}) => ({
    copy_id: "c1",
    issue_id: "i1",
    issue_number: "DPS/CF/2026-27/0001",
    issue_title: "Trip consent",
    notice_id: "n1",
    notice_title: "Zoo trip",
    signatures_needed: 1,
    signatures_done: 1,
    answers: ["no_consent"],
    completed_at: "2026-11-12T05:00:00Z",
    storage_path: "school/signing/c1/x.pdf",
    ...o,
  });

  it("lists finished copies with their answers, never one still waiting or where a file is kept", () => {
    const out = toSignedCopies([copy(), copy({ copy_id: "c2", completed_at: null }), copy({ copy_id: "c3", storage_path: null }), copy({ copy_id: "c4", answers: null })]);
    expect(out).toEqual([
      { id: "c1", number: "DPS/CF/2026-27/0001", title: "Trip consent", completedAt: "2026-11-12T05:00:00Z", answers: ["no_consent"] },
      { id: "c4", number: "DPS/CF/2026-27/0001", title: "Trip consent", completedAt: "2026-11-12T05:00:00Z", answers: [] },
    ]);
    expect(JSON.stringify(out)).not.toContain("signing/");
  });
});
