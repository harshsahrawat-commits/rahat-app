import { describe, expect, it } from "vitest";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";
import { readMyRelievingLetters, readRelievingLetters } from "./relieving-letter-read";

/**
 * The relieving letters a page lists (L11b), with Supabase mocked: what is
 * asked for, and how the rows come back. Which rows each person may read is
 * the database's, proven on a real database by checks 4 to 6 in
 * supabase/rls.integration.test.ts ("the relieving letter").
 */

const SCHOOL = "school-1";
const KHAN = "staff-khan";

describe("Mr Khan's relieving letter on Your time at the school", () => {
  it("check 3: lists his issued relieving letter, asking only for printed letters about him", async () => {
    const db = createMockSupabase({
      user: { id: "khan-user" },
      responses: {
        "issued_documents.select": {
          data: [{ id: "i1", number: "NGPS/LT/2026-27/0001", title: "Relieving letter: Imran Khan", issued_on: "2026-11-16", replaces_id: null }],
          error: null,
        },
      },
    });
    expect(await readMyRelievingLetters(db as never, SCHOOL, KHAN)).toEqual([
      { id: "i1", number: "NGPS/LT/2026-27/0001", title: "Relieving letter: Imran Khan", issuedOn: "2026-11-16", replacesId: null },
    ]);
    const chain = db.callsFor("issued_documents").map((c) => [c.method, ...c.args]);
    expect(chain).toContainEqual(["eq", "staff_id", KHAN]);
    expect(chain).toContainEqual(["eq", "school_id", SCHOOL]);
    expect(chain).toContainEqual(["not", "pdf_file_id", "is", null]);
  });
});

describe("the relieving letter on Mr Khan's page in School set-up", () => {
  const letter = (o: Record<string, unknown>) => ({ title: "Relieving letter: Imran Khan", source_document_id: "d1", replaces_id: null, pdf_file_id: null, ...o });
  const page = (issued: unknown[], signings: unknown[], writing: unknown[] = [{ id: "d1", title: "Relieving letter: Imran Khan" }]) =>
    createMockSupabase({
      user: { id: "admin-user" },
      responses: {
        "workspace_documents.select": { data: writing, error: null },
        "issued_documents.select": { data: issued, error: null },
        "document_signings.select": { data: signings, error: null },
      },
    });

  it("check 2: shows a letter still with the principal as being signed, and keeps it under being written until it is issued", async () => {
    const db = page([letter({ id: "i1", number: "NGPS/LT/2026-27/0001", issued_on: "2026-11-16" })], [{ issue_id: "i1", completed_at: null, withdrawn_at: null }]);
    expect(await readRelievingLetters(db as never, SCHOOL, KHAN)).toEqual({
      writing: [{ id: "d1", title: "Relieving letter: Imran Khan" }],
      issued: [{ id: "i1", number: "NGPS/LT/2026-27/0001", title: "Relieving letter: Imran Khan", issuedOn: "2026-11-16", state: "signing", replacedBy: null }],
    });
    expect(db.callsFor("workspace_documents").map((c) => [c.method, ...c.args])).toContainEqual(["eq", "staff_id", KHAN]);
  });

  it("check 2: once the principal signs and the admin issues it, shows it as issued and no longer as being written", async () => {
    const db = page(
      [letter({ id: "i1", number: "NGPS/LT/2026-27/0001", issued_on: "2026-11-16", pdf_file_id: "f1" })],
      [{ issue_id: "i1", completed_at: "2026-11-16T10:00:00Z", withdrawn_at: null }],
    );
    expect(await readRelievingLetters(db as never, SCHOOL, KHAN)).toEqual({
      writing: [],
      issued: [{ id: "i1", number: "NGPS/LT/2026-27/0001", title: "Relieving letter: Imran Khan", issuedOn: "2026-11-16", state: "issued", replacedBy: null }],
    });
  });

  it("says when the admin withdrew a letter's signing, names the correction that replaced a letter, and leaves out a number whose printing failed", async () => {
    const db = page(
      [
        letter({ id: "i4", number: "NGPS/LT/2026-27/0004", issued_on: "2026-11-18" }),
        letter({ id: "i3", number: "NGPS/LT/2026-27/0003", issued_on: "2026-11-17", pdf_file_id: "f3", replaces_id: "i1" }),
        letter({ id: "i2", number: "NGPS/LT/2026-27/0002", issued_on: "2026-11-17" }),
        letter({ id: "i1", number: "NGPS/LT/2026-27/0001", issued_on: "2026-11-16", pdf_file_id: "f1" }),
      ],
      [{ issue_id: "i2", completed_at: null, withdrawn_at: "2026-11-17T09:00:00Z" }],
    );
    const view = await readRelievingLetters(db as never, SCHOOL, KHAN);
    expect(view.issued.map((x) => [x.number, x.state, x.replacedBy])).toEqual([
      ["NGPS/LT/2026-27/0003", "issued", null],
      ["NGPS/LT/2026-27/0002", "withdrawn", null],
      ["NGPS/LT/2026-27/0001", "issued", "NGPS/LT/2026-27/0003"],
    ]);
  });
});
