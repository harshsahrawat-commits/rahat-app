import { describe, expect, it } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { readChildDocuments } from "./child-documents";

/**
 * A child's issued documents as the staff side's child page reads them, with
 * Supabase mocked: only printed issues, the newest first with each replaced
 * copy under its correction, "you" for the reader, and a failed read thrown
 * rather than shown as nothing issued. Who may read each is row-level
 * security's answer, proven in the tenant-isolation suite.
 */

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const ME = id(2);
const ANITA = id(3);
const CHILD = id(4);

const issue = (n: number, extra: Record<string, unknown> = {}) => ({
  id: id(100 + n),
  kind: "certificate",
  number: `DPS/CT/2026-27/000${n}`,
  title: "Bonafide certificate",
  issued_on: "2026-11-03",
  issued_by: ANITA,
  family_visible_from: null,
  source_document_id: id(50),
  replaces_id: null,
  ...extra,
});

const db = (responses: MockResponses) =>
  createMockSupabase({
    user: { id: ME },
    responses: {
      "staff.select": { data: [{ user_id: ANITA, full_name: "Anita Rao", email: "anita@x.test" }] },
      "rpc.documents_may_issue": { data: true },
      ...responses,
    },
  });
const where = { schoolId: SCHOOL, studentId: CHILD, userId: ME };

describe("readChildDocuments", () => {
  it("lists printed issues newest first, a replaced copy under its correction, with each one's numbers", async () => {
    const supabase = db({
      "issued_documents.select": {
        data: [
          issue(3, { replaces_id: id(101), issued_by: ME, family_visible_from: "2026-11-03T07:00:00Z" }),
          issue(2, { kind: "letter", number: "DPS/LT/2026-27/0002", title: "Letter" }),
          issue(1, { family_visible_from: "2026-11-02T07:00:00Z" }),
        ],
      },
    });
    const out = await readChildDocuments(supabase as never, where);
    expect(out.mayIssue).toBe(true);
    expect(out.documents.map((d) => d.number)).toEqual(["DPS/CT/2026-27/0003", "DPS/CT/2026-27/0001", "DPS/LT/2026-27/0002"]);
    expect(out.documents[0]).toEqual({
      id: id(103),
      kind: "certificate",
      number: "DPS/CT/2026-27/0003",
      title: "Bonafide certificate",
      issuedOn: "2026-11-03",
      issuedByName: "you",
      shownToFamily: true,
      sourceDocumentId: id(50),
      replaces: "DPS/CT/2026-27/0001",
      replacedBy: null,
    });
    expect(out.documents[1]).toMatchObject({ issuedByName: "Anita Rao", replacedBy: "DPS/CT/2026-27/0003", replaces: null, shownToFamily: true });
    const asked = supabase.callsFor("issued_documents");
    expect(asked).toContainEqual(expect.objectContaining({ method: "eq", args: ["student_id", CHILD] }));
    expect(asked).toContainEqual(expect.objectContaining({ method: "not", args: ["pdf_file_id", "is", null] }));
    expect(supabase.callsFor("rpc.documents_may_issue")[0]!.args[0]).toEqual({ s: SCHOOL, p_student: CHILD });
  });

  it("says nothing issued, and whether the reader may issue, when there is none", async () => {
    expect(await readChildDocuments(db({ "issued_documents.select": { data: [] }, "rpc.documents_may_issue": { data: false } }) as never, where)).toEqual({
      documents: [],
      mayIssue: false,
    });
  });

  it("throws a failed read rather than showing a child with nothing issued", async () => {
    const supabase = db({ "issued_documents.select": { data: null, error: { code: "42501", message: "permission denied" } } });
    await expect(readChildDocuments(supabase as never, where)).rejects.toThrow();
  });
});
