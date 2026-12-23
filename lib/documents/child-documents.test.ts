import { describe, expect, it } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { readChildDocuments } from "./child-documents";

/**
 * A child's issued documents as the staff side's child page reads them, with
 * Supabase mocked: only printed issues, the newest first with each replaced
 * copy under its correction, "you" for the reader, and a failed read thrown
 * rather than shown as nothing issued; beside them, the family's finished
 * signed copies. Who may read each is row-level security's answer, proven in
 * the tenant-isolation suite.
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
      "rpc.documents_kinds_i_issue": { data: ["certificate", "letter", "circular", "form", "other"] },
      "rpc.documents_may_issue_kind": { data: true },
      "rpc.child_signed_copies": { data: [] },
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
    expect(out.kinds).toEqual(["report_card", "certificate", "letter", "circular", "form", "other"]);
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
      stands: true,
    });
    expect(out.documents[1]).toMatchObject({ issuedByName: "Anita Rao", replacedBy: "DPS/CT/2026-27/0003", replaces: null, shownToFamily: true });
    const asked = supabase.callsFor("issued_documents");
    expect(asked).toContainEqual(expect.objectContaining({ method: "eq", args: ["student_id", CHILD] }));
    expect(asked).toContainEqual(expect.objectContaining({ method: "not", args: ["pdf_file_id", "is", null] }));
    expect(supabase.callsFor("rpc.documents_may_issue")[0]!.args[0]).toEqual({ s: SCHOOL, p_student: CHILD });
  });

  it("marks Kabir's fee certificate for income tax as no longer valid once a cheque it counted is returned, and asks only when he has one", async () => {
    const certificates = [
      issue(2, { kind: "fee_tax_certificate", number: "DPS/FT/2026-27/0002", replaces_id: id(101) }),
      issue(1, { kind: "fee_tax_certificate", number: "DPS/FT/2026-27/0001" }),
      issue(3),
    ];
    const supabase = db({ "issued_documents.select": { data: certificates }, "rpc.child_certificates_lapsed": { data: [id(101)] } });
    const out = await readChildDocuments(supabase as never, where);
    expect(out.documents.map((d) => [d.number, d.stands])).toEqual([
      ["DPS/FT/2026-27/0002", true],
      ["DPS/FT/2026-27/0001", false],
      ["DPS/CT/2026-27/0003", true],
    ]);
    expect(supabase.callsFor("rpc.child_certificates_lapsed")[0]!.args[0]).toEqual({ p_student: CHILD });

    const none = db({ "issued_documents.select": { data: [issue(3)] } });
    await readChildDocuments(none as never, where);
    expect(none.callsFor("rpc.child_certificates_lapsed")).toEqual([]);

    // Not knowing is never shown as valid.
    const failed = db({ "issued_documents.select": { data: certificates }, "rpc.child_certificates_lapsed": { data: null, error: { code: "XX000", message: "boom" } } });
    await expect(readChildDocuments(failed as never, where)).rejects.toThrow();
  });

  it("says nothing issued, and whether the reader may issue, when there is none", async () => {
    expect(
      await readChildDocuments(
        db({ "issued_documents.select": { data: [] }, "rpc.documents_may_issue": { data: false }, "rpc.documents_kinds_i_issue": { data: [] }, "rpc.documents_may_issue_kind": { data: false } }) as never,
        where,
      ),
    ).toEqual({
      documents: [],
      mayIssue: false,
      kinds: [],
      signed: [],
      family: [],
    });
  });

  it("lists the family's finished signed copies, with their answers, and leaves out one still waiting for a signature", async () => {
    const copy = (n: number, extra: Record<string, unknown> = {}) => ({
      copy_id: id(200 + n),
      issue_id: id(300),
      issue_number: "DPS/CF/2026-27/0004",
      issue_title: "Trip consent",
      notice_id: id(400),
      notice_title: "Class 4 trip",
      signatures_needed: 2,
      signatures_done: 2,
      answers: ["consent", "no_consent"],
      completed_at: "2026-11-12T06:00:00Z",
      storage_path: `s/signing/${n}.pdf`,
      ...extra,
    });
    const supabase = db({
      "issued_documents.select": { data: [] },
      "rpc.child_signed_copies": { data: [copy(1), copy(2, { signatures_done: 1, answers: ["consent"], completed_at: null })] },
    });
    const out = await readChildDocuments(supabase as never, where);
    expect(out.signed).toEqual([
      { id: id(201), number: "DPS/CF/2026-27/0004", title: "Trip consent", completedAt: "2026-11-12T06:00:00Z", answers: ["consent", "no_consent"] },
    ]);
    expect(supabase.callsFor("rpc.child_signed_copies")[0]!.args[0]).toEqual({ p_student: CHILD });
  });

  it("lists a slip the family signed in ink beside the copies signed on Rahat, newest first, with its answer, and lets whoever recorded a slip mark it a mistake, also an older one a newer slip replaced (a80)", async () => {
    const supabase = db({
      "issued_documents.select": { data: [] },
      "rpc.child_signed_copies": {
        data: [
          {
            copy_id: id(201),
            issue_id: id(300),
            issue_number: "DPS/CF/2026-27/0004",
            issue_title: "Trip consent",
            notice_id: id(400),
            notice_title: "Class 4 trip",
            signatures_needed: 1,
            signatures_done: 1,
            answers: ["consent"],
            completed_at: "2026-11-12T06:00:00Z",
            storage_path: "s/signing/1.pdf",
          },
        ],
      },
      "rpc.child_forms_signed_on_paper": {
        data: [
          {
            paper_id: id(501),
            notice_id: id(401),
            notice_title: "Sports day",
            issue_id: id(301),
            issue_number: "DPS/CF/2026-27/0005",
            issue_title: "Sports day consent",
            answer: "no_consent",
            recorded_at: "2026-11-14T08:00:00Z",
            storage_path: "s/uploads/u/slip.jpg",
            content_type: "image/jpeg",
            replaced: false,
            can_mark_mistake: false,
          },
          {
            paper_id: id(502),
            notice_id: id(402),
            notice_title: "Picnic",
            issue_id: id(302),
            issue_number: "DPS/CF/2026-27/0006",
            issue_title: "Picnic consent",
            answer: "consent",
            recorded_at: "2026-11-13T08:00:00Z",
            storage_path: "s/uploads/u/slip-2.jpg",
            content_type: "image/jpeg",
            replaced: true,
            can_mark_mistake: true,
          },
        ],
      },
    });
    const out = await readChildDocuments(supabase as never, where);
    expect(out.signed).toEqual([
      { id: id(501), number: "DPS/CF/2026-27/0005", title: "Sports day consent", completedAt: "2026-11-14T08:00:00Z", answers: ["no_consent"], paper: true },
      // An older slip this person recorded, which a newer one replaced, may be marked a mistake from here.
      { id: id(502), number: "DPS/CF/2026-27/0006", title: "Picnic consent", completedAt: "2026-11-13T08:00:00Z", answers: ["consent"], paper: true, canMarkMistake: true, replaced: true },
      { id: id(201), number: "DPS/CF/2026-27/0004", title: "Trip consent", completedAt: "2026-11-12T06:00:00Z", answers: ["consent"] },
    ]);
    expect(supabase.callsFor("rpc.child_forms_signed_on_paper")[0]!.args[0]).toEqual({ p_student: CHILD });
  });

  it("offers Signed on paper again beside Aarav's sports-day slip that stands, where the database says this person may record it again, and never beside the picnic slip a newer one replaced (#1779)", async () => {
    const slip = (paper: number, notice: number, title: string, replaced: boolean) => ({
      paper_id: id(paper),
      notice_id: id(notice),
      notice_title: title,
      issue_id: id(300 + paper),
      issue_number: `DPS/CF/2026-27/${paper}`,
      issue_title: `${title} consent`,
      answer: "consent",
      recorded_at: `2026-11-${paper - 487}T08:00:00Z`,
      storage_path: "s/uploads/u/slip.jpg",
      content_type: "image/jpeg",
      replaced,
      can_mark_mistake: true,
    });
    const papers = [slip(501, 401, "Sports day", false), slip(502, 402, "Picnic", true), slip(503, 403, "Mela", false)];
    const supabase = db({
      "issued_documents.select": { data: [] },
      "rpc.child_signed_copies": { data: [] },
      "rpc.child_forms_signed_on_paper": { data: papers },
      // The mela notice was closed past its deadline: its slip stands, but takes no new one.
      "rpc.paper_form_families": {
        data: [
          { notice_id: id(401), student_id: CHILD, signed_on: "paper", record_again: true },
          { notice_id: id(403), student_id: CHILD, signed_on: "paper", record_again: false },
        ],
      },
    });
    const out = await readChildDocuments(supabase as never, where);
    expect(out.signed.map((x) => [x.title, x.recordAgain ?? null])).toEqual([
      ["Mela consent", null],
      ["Picnic consent", null],
      ["Sports day consent", { noticeId: id(401) }],
    ]);
    // Asked once, about the notices of the slips that stand only (the stand-in also records the filter on Aarav's rows).
    expect(supabase.callsFor("rpc.paper_form_families").filter((c) => c.method === "rpc").map((c) => c.args[0])).toEqual([{ p_notices: [id(401), id(403)] }]);
  });

  it("asks once, about Aarav alone, when his slip stands on a whole-school notice of 3,500 families", async () => {
    const papers = [
      {
        paper_id: id(501), notice_id: id(401), notice_title: "Sports day", issue_id: id(801), issue_number: "DPS/CF/2026-27/0501",
        issue_title: "Sports day consent", answer: "consent", recorded_at: "2026-11-14T08:00:00Z", storage_path: "s/uploads/u/slip.jpg",
        content_type: "image/jpeg", replaced: false, can_mark_mistake: true,
      },
    ];
    // The principal follows every family of the whole-school notice, so the database would list all 3,500 of them.
    const everyone = Array.from({ length: 3500 }, (_, i) => ({ notice_id: id(401), student_id: id(20000 + i), signed_on: null, record_again: false }));
    const asked: unknown[][] = [];
    const supabase = db({
      "issued_documents.select": { data: [] },
      "rpc.child_signed_copies": { data: [] },
      "rpc.child_forms_signed_on_paper": { data: papers },
      "rpc.paper_form_families": (calls) => {
        asked.push(calls.filter((c) => c.method === "eq").map((c) => c.args));
        return { data: [...everyone, { notice_id: id(401), student_id: CHILD, signed_on: "paper", record_again: true }] };
      },
    });
    const out = await readChildDocuments(supabase as never, where);
    expect(out.signed.map((x) => x.recordAgain ?? null)).toEqual([{ noticeId: id(401) }]);
    // One request for Aarav's own rows, not four pages of every family (part of the self-check of #1779's button).
    expect(asked).toEqual([[["student_id", CHILD]]]);
  });

  it("asks nothing about recording a slip again when no slip of the child stands", async () => {
    const supabase = db({ "issued_documents.select": { data: [] }, "rpc.child_signed_copies": { data: [] }, "rpc.child_forms_signed_on_paper": { data: [] } });
    await readChildDocuments(supabase as never, where);
    expect(supabase.callsFor("rpc.paper_form_families")).toHaveLength(0);
  });

  it("throws a failed read of the forms signed on paper rather than leaving them out", async () => {
    const supabase = db({
      "issued_documents.select": { data: [] },
      "rpc.child_signed_copies": { data: [] },
      "rpc.child_forms_signed_on_paper": { data: null, error: { code: "XX000", message: "boom" } },
    });
    await expect(readChildDocuments(supabase as never, where)).rejects.toThrow();
  });

  it("throws a failed read of the signed copies too", async () => {
    const supabase = db({ "issued_documents.select": { data: [] }, "rpc.child_signed_copies": { data: null, error: { code: "XX000", message: "boom" } } });
    await expect(readChildDocuments(supabase as never, where)).rejects.toThrow();
  });

  it("throws a failed read rather than showing a child with nothing issued", async () => {
    const supabase = db({ "issued_documents.select": { data: null, error: { code: "42501", message: "permission denied" } } });
    await expect(readChildDocuments(supabase as never, where)).rejects.toThrow();
  });
});
