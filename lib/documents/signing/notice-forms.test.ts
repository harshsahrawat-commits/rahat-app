// The form a notice to families carries, for its sender (the signing tail's
// S4c), with Supabase mocked: which issued documents "Write a notice" offers,
// the check of what the sender chose, the tallies of the answers panel and
// the read behind it. Who may read each row is row-level security's answer,
// proven in the tenant-isolation suite; send_notice_carrying() checks the
// attachment again on the server.

import { describe, expect, it } from "vitest";
import { createMockSupabase, type CallRecord, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { checkCarry, consentTally, readAttachableForms, readNoticeConsents, standingSlips, type FamilyConsent } from "./notice-forms";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const NOTICE = id(2);
const ISSUE = id(3);

const db = (responses: MockResponses) => createMockSupabase({ user: { id: id(9) }, responses });

describe("readAttachableForms", () => {
  it("offers the school's own printed documents, newest first, leaving out one a printed correction replaced and a letter about a member of staff", async () => {
    const supabase = db({
      "issued_documents.select": (chain) =>
        chain.some((c) => c.method === "in")
          ? { data: [{ replaces_id: id(101) }] }
          : {
              data: [
                { id: id(102), number: "DPS/CF/2026-27/0002", title: "Trip consent", issued_on: "2026-11-10" },
                { id: id(101), number: "DPS/CF/2026-27/0001", title: "Trip consent (old)", issued_on: "2026-11-09" },
              ],
            },
    });
    expect(await readAttachableForms(supabase as never, SCHOOL)).toEqual([
      { id: id(102), number: "DPS/CF/2026-27/0002", title: "Trip consent", issuedOn: "2026-11-10" },
    ]);
    const asked = supabase.callsFor("issued_documents");
    expect(asked).toContainEqual(expect.objectContaining({ method: "is", args: ["student_id", null] }));
    expect(asked).toContainEqual(expect.objectContaining({ method: "is", args: ["staff_id", null] }));
    expect(asked).toContainEqual(expect.objectContaining({ method: "not", args: ["pdf_file_id", "is", null] }));
    expect(asked).toContainEqual(expect.objectContaining({ method: "in", args: ["replaces_id", [id(102), id(101)]] }));
  });

  it("offers nothing when the school has issued nothing of its own, and throws a failed read", async () => {
    expect(await readAttachableForms(db({ "issued_documents.select": { data: [] } }) as never, SCHOOL)).toEqual([]);
    await expect(readAttachableForms(db({ "issued_documents.select": { error: { message: "boom" } } }) as never, SCHOOL)).rejects.toThrow();
  });
});

describe("checkCarry", () => {
  const toFamilies = { audience: "classes", dueOn: "2026-11-20" };

  it("takes a document to read or to sign once or twice, on a notice to families", () => {
    expect(checkCarry({ issueId: ISSUE.toUpperCase(), familiesSign: 2 }, toFamilies)).toEqual({ ok: true, carry: { issueId: ISSUE, familiesSign: 2, asksFile: null } });
    expect(checkCarry({ issueId: ISSUE, familiesSign: 1 }, { audience: "student_group", dueOn: "2026-11-20" })).toMatchObject({ ok: true });
    expect(checkCarry({ issueId: ISSUE, familiesSign: null }, { audience: "school", dueOn: null })).toEqual({ ok: true, carry: { issueId: ISSUE, familiesSign: null, asksFile: null } });
  });

  it("refuses a malformed choice, a notice to staff, and signing without a deadline", () => {
    expect(checkCarry(null, toFamilies)).toEqual({ ok: false, refusal: "form" });
    expect(checkCarry({ issueId: "nope", familiesSign: 1 }, toFamilies)).toEqual({ ok: false, refusal: "form" });
    expect(checkCarry({ issueId: ISSUE, familiesSign: 3 }, toFamilies)).toEqual({ ok: false, refusal: "form" });
    expect(checkCarry({ issueId: ISSUE, familiesSign: 1 }, { audience: "staff", dueOn: "2026-11-20" })).toEqual({ ok: false, refusal: "toFamilies" });
    expect(checkCarry({ issueId: ISSUE, familiesSign: 1 }, { audience: "child", dueOn: null })).toEqual({ ok: false, refusal: "needsDeadline" });
  });

  it("takes a file each family uploads, alone or beside a form, its words tidied (S6)", () => {
    expect(checkCarry({ issueId: null, familiesSign: null, asksFile: "  A photo of the\n Aadhaar card " }, toFamilies)).toEqual({
      ok: true,
      carry: { issueId: null, familiesSign: null, asksFile: "A photo of the Aadhaar card" },
    });
    expect(checkCarry({ issueId: ISSUE, familiesSign: 1, asksFile: "The medical form" }, toFamilies)).toEqual({
      ok: true,
      carry: { issueId: ISSUE, familiesSign: 1, asksFile: "The medical form" },
    });
  });

  it("refuses a file named too long, one with no deadline, one asked of staff, and a carry with nothing in it", () => {
    expect(checkCarry({ issueId: null, familiesSign: null, asksFile: "x".repeat(121) }, toFamilies)).toEqual({ ok: false, refusal: "file" });
    expect(checkCarry({ issueId: null, familiesSign: null, asksFile: "A photo" }, { audience: "section", dueOn: null })).toEqual({ ok: false, refusal: "fileNeedsDeadline" });
    expect(checkCarry({ issueId: null, familiesSign: null, asksFile: "A photo" }, { audience: "staff", dueOn: "2026-11-20" })).toEqual({ ok: false, refusal: "fileToFamilies" });
    expect(checkCarry({ issueId: null, familiesSign: null, asksFile: "   " }, toFamilies)).toEqual({ ok: false, refusal: "form" });
    expect(checkCarry({ issueId: null, familiesSign: 1, asksFile: "A photo" }, toFamilies)).toEqual({ ok: false, refusal: "form" });
  });
});

describe("consentTally", () => {
  const copy = (extra: Partial<FamilyConsent>): FamilyConsent => ({
    copyId: id(200),
    studentId: id(300),
    name: "Aarav",
    needed: 1,
    answers: ["consent"],
    completedAt: "2026-11-12T06:00:00Z",
    ...extra,
  });

  it("counts finished copies by their answers, and families halfway through a two-signature form", () => {
    expect(
      consentTally([
        copy({}),
        copy({ answers: ["no_consent"] }),
        copy({ needed: 2, answers: ["consent", "no_consent"] }),
        copy({ needed: 2, answers: ["consent", "consent"] }),
        copy({ needed: 2, answers: ["consent"], completedAt: null }),
        // Every signature in but the copy not yet finished: in neither count.
        copy({ answers: ["consent"], completedAt: null }),
      ]),
    ).toEqual({ signed: 4, consent: 2, noConsent: 1, mixed: 1, started: 1 });
    expect(consentTally([])).toEqual({ signed: 0, consent: 0, noConsent: 0, mixed: 0, started: 0 });
  });
});

describe("standingSlips", () => {
  const slip = (n: number, student: number, recordedAt: string, mistake: string | null = null) => ({
    id: id(n),
    student_id: id(student),
    answer: "consent",
    recorded_at: recordedAt,
    mistake_marked_at: mistake,
  });

  it("keeps Aarav's newest slip and leaves out one marked a mistake, so a family whose only slip was a mistake waits again", () => {
    const out = standingSlips([
      slip(401, 301, "2026-11-12T09:00:00Z"),
      slip(402, 301, "2026-11-13T06:00:00Z"),
      slip(403, 301, "2026-11-14T06:00:00Z", "2026-11-14T07:00:00Z"),
      slip(404, 302, "2026-11-12T09:00:00Z", "2026-11-12T10:00:00Z"),
    ]);
    expect([...out.keys()]).toEqual([id(301)]);
    expect(out.get(id(301))?.id).toBe(id(402));
  });

  it("orders two slips recorded less than a millisecond apart as the database does, and two at the same moment by the lower id", () => {
    const apart = standingSlips([slip(401, 301, "2026-11-13T06:00:00.123400+00:00"), slip(402, 301, "2026-11-13T06:00:00.123456+00:00")]);
    expect(apart.get(id(301))?.id).toBe(id(402));
    const same = standingSlips([slip(402, 301, "2026-11-13T06:00:00.123456+00:00"), slip(401, 301, "2026-11-13T06:00:00.123456+00:00")]);
    expect(same.get(id(301))?.id).toBe(id(401));
  });
});

describe("readNoticeConsents", () => {
  const names = async (ids: string[]) => new Map(ids.filter((s) => s !== id(303)).map((s, i) => [s, ["Aarav", "Diya"][i] ?? "?"]));

  it("answers null for a notice that carries no form", async () => {
    expect(await readNoticeConsents(db({ "notice_attachments.select": { data: null } }) as never, NOTICE, names)).toBeNull();
  });

  it("reads the form, each family's answers in order and the children's names: finished first, newest first, then those waiting", async () => {
    const supabase = db({
      "notice_attachments.select": { data: { issue_id: ISSUE, families_sign: 2 } },
      "issued_documents.select": { data: { id: ISSUE, number: "DPS/CF/2026-27/0004", title: "Trip consent" } },
      "signed_copies.select": {
        data: [
          { id: id(201), student_id: id(301), signatures_needed: 2, completed_at: "2026-11-11T06:00:00Z", started_at: "2026-11-11T05:00:00Z" },
          { id: id(202), student_id: id(302), signatures_needed: 2, completed_at: "2026-11-12T06:00:00Z", started_at: "2026-11-11T05:30:00Z" },
          { id: id(203), student_id: id(303), signatures_needed: 2, completed_at: null, started_at: "2026-11-12T05:00:00Z" },
        ],
      },
      "document_signatures.select": {
        data: [
          { copy_id: id(201), copy_slot: 1, answer: "consent" },
          { copy_id: id(202), copy_slot: 1, answer: "consent" },
          { copy_id: id(203), copy_slot: 1, answer: "no_consent" },
          { copy_id: id(201), copy_slot: 2, answer: "no_consent" },
          { copy_id: id(202), copy_slot: 2, answer: "consent" },
        ],
      },
    });
    const out = await readNoticeConsents(supabase as never, NOTICE, names);
    expect(out).toEqual({
      issue: { id: ISSUE, number: "DPS/CF/2026-27/0004", title: "Trip consent" },
      familiesSign: 2,
      copies: [
        { copyId: id(202), studentId: id(302), name: "Diya", needed: 2, answers: ["consent", "consent"], completedAt: "2026-11-12T06:00:00Z" },
        { copyId: id(201), studentId: id(301), name: "Aarav", needed: 2, answers: ["consent", "no_consent"], completedAt: "2026-11-11T06:00:00Z" },
        { copyId: id(203), studentId: id(303), name: null, needed: 2, answers: ["no_consent"], completedAt: null },
      ],
    });
    expect(supabase.callsFor("signed_copies")).toContainEqual(expect.objectContaining({ method: "eq", args: ["notice_id", NOTICE] }));
  });

  it("lists a family's slip signed in ink as done with its answer, its newest slip counting and a copy it had begun on Rahat dropped", async () => {
    const supabase = db({
      "notice_attachments.select": { data: { issue_id: ISSUE, families_sign: 2 } },
      "issued_documents.select": { data: { id: ISSUE, number: "DPS/CF/2026-27/0004", title: "Trip consent" } },
      "signed_copies.select": {
        data: [
          { id: id(201), student_id: id(301), signatures_needed: 2, completed_at: null, started_at: "2026-11-11T05:00:00Z" },
          { id: id(202), student_id: id(302), signatures_needed: 2, completed_at: "2026-11-12T06:00:00Z", started_at: "2026-11-11T05:30:00Z" },
        ],
      },
      // Aarav's family: the newer slip says no consent and replaces the first; the newest was recorded beside him by mistake, so it does not count.
      "forms_signed_on_paper.select": {
        data: [
          { id: id(403), student_id: id(301), answer: "consent", recorded_at: "2026-11-14T06:00:00Z", mistake_marked_at: "2026-11-14T07:00:00Z" },
          { id: id(402), student_id: id(301), answer: "no_consent", recorded_at: "2026-11-13T06:00:00Z", mistake_marked_at: null },
          { id: id(401), student_id: id(301), answer: "consent", recorded_at: "2026-11-12T09:00:00Z", mistake_marked_at: null },
        ],
      },
      "document_signatures.select": {
        data: [
          { copy_id: id(202), copy_slot: 1, answer: "consent" },
          { copy_id: id(202), copy_slot: 2, answer: "consent" },
        ],
      },
    });
    const byId = async (ids: string[]) => new Map(ids.map((s) => [s, s === id(301) ? "Aarav" : "Diya"]));
    const out = await readNoticeConsents(supabase as never, NOTICE, byId);
    expect(out?.copies).toEqual([
      { copyId: id(402), paperId: id(402), studentId: id(301), name: "Aarav", needed: 1, answers: ["no_consent"], completedAt: "2026-11-13T06:00:00Z" },
      { copyId: id(202), studentId: id(302), name: "Diya", needed: 2, answers: ["consent", "consent"], completedAt: "2026-11-12T06:00:00Z" },
    ]);
    // Only the copy still counted has its signatures read.
    expect(supabase.callsFor("document_signatures")).toContainEqual(expect.objectContaining({ method: "in", args: ["copy_id", [id(202)]] }));
    expect(consentTally(out?.copies ?? [])).toEqual({ signed: 2, consent: 1, noConsent: 1, mixed: 0, started: 0 });
  });

  it("counts every family of a whole-school notice past 1,000 slips and copies, and names them in pieces, so a big school's page neither cuts the list nor fails", async () => {
    // The rows from..to a paged read asks for, of those its `.in()` names, as the real interface answers at most 1,000.
    const paged = (rows: Record<string, unknown>[]) => (chain: CallRecord[]) => {
      const among = chain.find((c) => c.method === "in")?.args[1] as string[] | undefined;
      const window = chain.find((c) => c.method === "range")?.args as [number, number] | undefined;
      const matched = among ? rows.filter((r) => among.includes(r.copy_id as string)) : rows;
      return { data: window ? matched.slice(window[0], Math.min(window[1] + 1, window[0] + 1000)) : matched.slice(0, 1000) };
    };
    // 1,200 families signed on paper, and 1,100 others finished on Rahat with one signature each.
    const slips = Array.from({ length: 1200 }, (_, i) => ({ id: id(5000 + i), student_id: id(20000 + i), answer: "consent", recorded_at: "2026-11-12T09:00:00Z", mistake_marked_at: null }));
    const copies = Array.from({ length: 1100 }, (_, i) => ({ id: id(7000 + i), student_id: id(30000 + i), signatures_needed: 1, completed_at: "2026-11-12T06:00:00Z", started_at: "2026-11-11T05:00:00Z" }));
    const signatures = copies.map((c, i) => ({ id: id(9000 + i), copy_id: c.id, copy_slot: 1, answer: "no_consent" }));
    const supabase = db({
      "notice_attachments.select": { data: { issue_id: ISSUE, families_sign: 1 } },
      "issued_documents.select": { data: { id: ISSUE, number: "DPS/CF/2026-27/0004", title: "Trip consent" } },
      "signed_copies.select": paged(copies),
      "forms_signed_on_paper.select": paged(slips),
      "document_signatures.select": paged(signatures),
    });
    const asked: number[] = [];
    const named = async (ids: string[]) => {
      asked.push(ids.length);
      return new Map(ids.map((s) => [s, "Ananya"]));
    };
    const out = await readNoticeConsents(supabase as never, NOTICE, named);
    expect(out?.copies).toHaveLength(2300);
    expect(out?.copies.every((c) => c.name === "Ananya")).toBe(true);
    expect(consentTally(out?.copies ?? [])).toEqual({ signed: 2300, consent: 1200, noConsent: 1100, mixed: 0, started: 0 });
    // Each child named once, at most 50 to an address.
    expect(asked.reduce((a, b) => a + b, 0)).toBe(2300);
    expect(Math.max(...asked)).toBeLessThanOrEqual(50);
    expect(supabase.callsFor("forms_signed_on_paper").filter((c) => c.method === "range").map((c) => c.args)).toEqual([
      [0, 999],
      [1000, 1999],
    ]);
    expect(supabase.callsFor("document_signatures").filter((c) => c.method === "in").every((c) => (c.args[1] as string[]).length <= 50)).toBe(true);
  });

  it("does not look for slips signed on paper on a notice whose form families only read", async () => {
    const supabase = db({
      "notice_attachments.select": { data: { issue_id: ISSUE, families_sign: null } },
      "issued_documents.select": { data: { id: ISSUE, number: "DPS/CR/2026-27/0001", title: "Circular" } },
      "signed_copies.select": { data: [] },
    });
    await readNoticeConsents(supabase as never, NOTICE, names);
    expect(supabase.callsFor("forms_signed_on_paper")).toEqual([]);
  });

  it("names no copies when no family has begun, and says the families only read a form nobody signs", async () => {
    const supabase = db({
      "notice_attachments.select": { data: { issue_id: ISSUE, families_sign: null } },
      "issued_documents.select": { data: { id: ISSUE, number: "DPS/CR/2026-27/0001", title: "Circular" } },
      "signed_copies.select": { data: [] },
    });
    expect(await readNoticeConsents(supabase as never, NOTICE, names)).toEqual({
      issue: { id: ISSUE, number: "DPS/CR/2026-27/0001", title: "Circular" },
      familiesSign: null,
      copies: [],
    });
    expect(supabase.callsFor("document_signatures")).toEqual([]);
  });

  it("throws a failed read rather than showing a form nobody signed", async () => {
    const supabase = db({
      "notice_attachments.select": { data: { issue_id: ISSUE, families_sign: 1 } },
      "signed_copies.select": { error: { code: "42501", message: "permission denied" } },
    });
    await expect(readNoticeConsents(supabase as never, NOTICE, names)).rejects.toThrow();
  });
});
