import { describe, expect, it } from "vitest";
import { toChildDocuments } from "./documents";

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
        },
      ],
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
