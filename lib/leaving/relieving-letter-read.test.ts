import { describe, expect, it } from "vitest";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";
import { readLeaversToRelieve, readMyRelievingLetters, readRelievingLetters } from "./relieving-letter-read";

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
  const page = (issued: unknown[], signings: unknown[], writing: unknown[] = [{ id: "d1", title: "Relieving letter: Imran Khan" }], beingWritten: unknown[] = []) =>
    createMockSupabase({
      user: { id: "admin-user" },
      responses: {
        "workspace_documents.select": { data: writing, error: null },
        "issued_documents.select": { data: issued, error: null },
        "document_signings.select": { data: signings, error: null },
        "rpc.staff_letters_being_written": { data: beingWritten, error: null },
      },
    });

  it("names Mrs Iyer (office; issues relieving letters) when she writes Mr Khan's letter in her own Workspace, which the admin cannot open (audit F-062)", async () => {
    const db = page(
      [],
      [],
      [{ id: "d1", title: "Relieving letter: Imran Khan" }],
      [
        { staff_id: KHAN, document_id: "d9", writer: "Meena Iyer", mine: false },
        { staff_id: KHAN, document_id: "d1", writer: "Meena Iyer", mine: false },
        { staff_id: "staff-rao", document_id: "d7", writer: "Ravi Verma", mine: false },
      ],
    );
    const view = await readRelievingLetters(db as never, SCHOOL, KHAN);
    expect(view.writing).toEqual([{ id: "d1", title: "Relieving letter: Imran Khan" }]);
    expect(view.writtenBy).toBe("Meena Iyer");
    expect(db.callsFor("rpc.staff_letters_being_written").map((c) => c.args[0])).toEqual([{ s: SCHOOL }]);
  });

  it("names Mrs Iyer (office; issues relieving letters) also when the only letter she writes about Mr Khan is one she shared with the admin: the admin opens it from the list, is told she shared it, and is not offered Make letter, which would be refused (#1573 review)", async () => {
    const db = page([], [], [{ id: "d1", title: "Relieving letter: Imran Khan" }], [{ staff_id: KHAN, document_id: "d1", writer: "Meena Iyer", mine: false }]);
    expect(await readRelievingLetters(db as never, SCHOOL, KHAN)).toEqual({
      writing: [{ id: "d1", title: "Relieving letter: Imran Khan" }],
      writtenBy: "Meena Iyer",
      writerShared: true,
      issued: [],
    });
  });

  it("names nobody while the admin writes Mr Khan's letter herself, so she may start another as before (#1573 review)", async () => {
    const db = page([], [], [{ id: "d1", title: "Relieving letter: Imran Khan" }], [{ staff_id: KHAN, document_id: "d1", writer: "Anita Rao", mine: true }]);
    expect(await readRelievingLetters(db as never, SCHOOL, KHAN)).toEqual({
      writing: [{ id: "d1", title: "Relieving letter: Imran Khan" }],
      writtenBy: null,
      writerShared: false,
      issued: [],
    });
  });

  it("check 2: shows a letter still with the principal as being signed, and keeps it under being written until it is issued", async () => {
    const db = page([letter({ id: "i1", number: "NGPS/LT/2026-27/0001", issued_on: "2026-11-16" })], [{ issue_id: "i1", completed_at: null, withdrawn_at: null }]);
    expect(await readRelievingLetters(db as never, SCHOOL, KHAN)).toEqual({
      writing: [{ id: "d1", title: "Relieving letter: Imran Khan" }],
      writtenBy: null,
      writerShared: false,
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
      writtenBy: null,
      writerShared: false,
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

describe("the Workspace page's Relieving letters, for whoever issues them (audit F-062)", () => {
  const IYER = { staffId: "iyer", isAdmin: false };
  const list = (staff: unknown[], issued: unknown[] = [], writing: unknown[] = []) =>
    createMockSupabase({
      user: { id: "iyer-user" },
      responses: {
        "staff.select": { data: staff, error: null },
        "issued_documents.select": { data: issued, error: null },
        "rpc.staff_letters_being_written": { data: writing, error: null },
      },
    });

  it("on Tuesday 22 December 2026 lists Mr Khan (last day 16 November), Mrs Rao (30 December, still to come) and Ms Das (2 January), latest last day first as the database orders it, and reaches back to 22 December 2025, a year", async () => {
    const db = list([
      { id: "rao", full_name: "Sunita Rao", email: null, left_on: "2026-12-30" },
      { id: "khan", full_name: "Imran Khan", email: "khan@school.test", left_on: "2026-11-16" },
      { id: "das", full_name: "  ", email: "das@school.test", left_on: "2026-01-02" },
      { id: "nobody", full_name: null, email: null, left_on: "2026-06-01" },
    ]);
    expect(await readLeaversToRelieve(db as never, SCHOOL, "2026-12-22", IYER)).toEqual([
      { staffId: "rao", name: "Sunita Rao", lastDay: "2026-12-30", issued: null, writingId: null, writer: null },
      { staffId: "khan", name: "Imran Khan", lastDay: "2026-11-16", issued: null, writingId: null, writer: null },
      { staffId: "das", name: "das@school.test", lastDay: "2026-01-02", issued: null, writingId: null, writer: null },
    ]);
    const chain = db.callsFor("staff").map((c) => [c.method, ...c.args]);
    expect(chain).toContainEqual(["eq", "school_id", SCHOOL]);
    expect(chain).toContainEqual(["not", "left_on", "is", null]);
    expect(chain).toContainEqual(["gte", "left_on", "2025-12-22"]);
    expect(chain).toContainEqual(["order", "left_on", { ascending: false }]);
  });

  it("shows Mr Khan's letter that stands, the correction NGPS/LT/2026-27/0002 in place of 0001, Mrs Rao's letter Mrs Iyer is writing herself, and Ms Das's that Mr Verma (office; issues relieving letters) is writing", async () => {
    const db = list(
      [
        { id: "rao", full_name: "Sunita Rao", email: null, left_on: "2026-12-30" },
        { id: "khan", full_name: "Imran Khan", email: null, left_on: "2026-11-16" },
        { id: "das", full_name: "Anjali Das", email: null, left_on: "2026-10-01" },
      ],
      [
        { id: "i1", number: "NGPS/LT/2026-27/0001", title: "Relieving letter: Imran Khan", issued_on: "2026-11-16", replaces_id: null, source_document_id: "d1", staff_id: "khan" },
        { id: "i2", number: "NGPS/LT/2026-27/0002", title: "Relieving letter: Imran Khan", issued_on: "2026-11-18", replaces_id: "i1", source_document_id: "d2", staff_id: "khan" },
      ],
      [
        { staff_id: "rao", document_id: "d3", writer: "Meena Iyer", mine: true },
        { staff_id: "das", document_id: "d5", writer: "Ravi Verma", mine: false },
      ],
    );
    expect(await readLeaversToRelieve(db as never, SCHOOL, "2026-12-22", IYER)).toEqual([
      { staffId: "rao", name: "Sunita Rao", lastDay: "2026-12-30", issued: null, writingId: "d3", writer: null },
      { staffId: "khan", name: "Imran Khan", lastDay: "2026-11-16", issued: "NGPS/LT/2026-27/0002", writingId: null, writer: null },
      { staffId: "das", name: "Anjali Das", lastDay: "2026-10-01", issued: null, writingId: null, writer: "Ravi Verma" },
    ]);
    expect(db.callsFor("issued_documents").map((c) => [c.method, ...c.args])).toContainEqual(["not", "pdf_file_id", "is", null]);
    expect(db.callsFor("rpc.staff_letters_being_written").map((c) => c.args[0])).toEqual([{ s: SCHOOL }]);
  });

  it("leaves out Mrs Iyer's own row, as nobody but the admin makes their own relieving letter, and keeps the admin's own", async () => {
    const staff = [
      { id: "iyer", full_name: "Meena Iyer", email: null, left_on: "2027-03-31" },
      { id: "khan", full_name: "Imran Khan", email: null, left_on: "2026-11-16" },
    ];
    expect((await readLeaversToRelieve(list(staff) as never, SCHOOL, "2026-12-22", IYER)).map((p) => p.staffId)).toEqual(["khan"]);
    expect((await readLeaversToRelieve(list(staff) as never, SCHOOL, "2026-12-22", { staffId: "iyer", isAdmin: true })).map((p) => p.staffId)).toEqual(["iyer", "khan"]);
  });

  it("asks nothing more when nobody's last day is saved", async () => {
    const db = list([]);
    expect(await readLeaversToRelieve(db as never, SCHOOL, "2026-12-22", IYER)).toEqual([]);
    expect(db.callsFor("issued_documents")).toEqual([]);
  });
});
