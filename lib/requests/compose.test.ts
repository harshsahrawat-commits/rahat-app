import { describe, expect, it } from "vitest";
import { checkBody, checkDecline, checkRequest, refusalFor, REQUEST_REFUSALS, sendArgs } from "./compose";

/**
 * The checks a request passes before the database is asked, and the
 * database's refusals in words. Who may write to whom is the database's,
 * proven in the tenant-isolation suite.
 */

const TODAY = "2026-11-09";
const STAFF = "00000000-0000-4000-8000-0000000000aa";
const CHILD = "00000000-0000-4000-8000-0000000000bb";
const SECTION = "00000000-0000-4000-8000-0000000000cc";
const base = { kind: "question", toKind: "staff", toStaffId: STAFF, title: "Hindi test", body: "Which chapters are in next week's test?" };

describe("a cover request (R8)", () => {
  const cover = { ...base, kind: "task", aboutSectionId: SECTION, aboutOn: TODAY, neededBy: TODAY, closesBy: "register" };

  it("closes by the register when it is something to do for a colleague about one Section's register on one day", () => {
    const checked = checkRequest(cover, "staff", TODAY);
    expect(checked).toMatchObject({ ok: true, request: { kind: "task", aboutSectionId: SECTION, aboutOn: TODAY, closesBy: "register" } });
    expect(checked.ok && sendArgs("s1", "k1", "staff", checked.request)).toMatchObject({ p_closes_by: "register", p_about_section_id: SECTION, p_about_on: TODAY });
  });

  it("refuses it as anything else, before the database is asked", () => {
    expect(checkRequest({ ...cover, kind: "question" }, "staff", TODAY).ok).toBe(false);
    expect(checkRequest({ ...cover, toKind: "office", toStaffId: null }, "staff", TODAY).ok).toBe(false);
    expect(checkRequest({ ...cover, aboutSectionId: null }, "staff", TODAY).ok).toBe(false);
    expect(checkRequest({ ...cover, aboutOn: null }, "staff", TODAY).ok).toBe(false);
    expect(checkRequest({ ...cover, closesBy: "notice" }, "staff", TODAY).ok).toBe(false);
  });

  it("sends nothing about closing for an ordinary request", () => {
    const checked = checkRequest(base, "staff", TODAY);
    expect(checked.ok && checked.request.closesBy).toBeNull();
    expect(checked.ok && "p_closes_by" in sendArgs("s1", "k1", "staff", checked.request)).toBe(false);
  });
});

describe("checking a request", () => {
  it("trims the words and keeps what the database takes", () => {
    const checked = checkRequest({ ...base, title: "  Hindi \n test  ", body: "  Which chapters?  ", aboutStudentId: CHILD, neededBy: "2026-11-12" }, "staff", TODAY);
    expect(checked).toEqual({
      ok: true,
      request: {
        kind: "question",
        toKind: "staff",
        toStaffId: STAFF,
        toDepartmentId: null,
        toJob: null,
        title: "Hindi test",
        body: "Which chapters?",
        aboutStudentId: CHILD,
        aboutSectionId: null,
        aboutOn: null,
        neededBy: "2026-11-12",
        closesBy: null,
      },
    });
  });

  it("asks for a title of up to 120 characters and a message of up to 2,000", () => {
    expect(checkRequest({ ...base, title: "   " }, "staff", TODAY)).toMatchObject({ ok: false, field: "title" });
    expect(checkRequest({ ...base, title: "a".repeat(121) }, "staff", TODAY)).toMatchObject({ ok: false, field: "title" });
    expect(checkRequest({ ...base, body: " " }, "staff", TODAY)).toEqual({ ok: false, error: "Write your message first.", field: "body" });
    expect(checkRequest({ ...base, body: "a".repeat(2001) }, "staff", TODAY)).toEqual({ ok: false, error: "A message can be up to 2,000 characters.", field: "body" });
    expect(checkRequest({ ...base, body: "a".repeat(2000) }, "staff", TODAY).ok).toBe(true);
  });

  it("needs a member of staff named only when it goes to a member of staff", () => {
    expect(checkRequest({ ...base, toStaffId: null }, "staff", TODAY)).toMatchObject({ ok: false, field: "to" });
    expect(checkRequest({ ...base, toKind: "office" }, "staff", TODAY)).toMatchObject({ ok: false, field: "to" });
    expect(checkRequest({ ...base, toKind: "office", toStaffId: null }, "staff", TODAY).ok).toBe(true);
    expect(checkRequest({ ...base, toKind: "teacher" }, "staff", TODAY)).toMatchObject({ ok: false, field: "to" });
  });

  it("writes to a department only by its id, and only from the staff side", () => {
    const DEPT = "33333333-3333-4333-8333-333333333333";
    const toFinance = { ...base, toKind: "department", toStaffId: null, toDepartmentId: DEPT };
    const checked = checkRequest(toFinance, "staff", TODAY);
    expect(checked).toMatchObject({ ok: true, request: { toKind: "department", toStaffId: null, toDepartmentId: DEPT } });
    expect(checked.ok && sendArgs("school", "key", "staff", checked.request)).toMatchObject({ p_to_kind: "department", p_to_staff_id: null, p_to_department_id: DEPT });
    expect(checkRequest({ ...toFinance, toDepartmentId: null }, "staff", TODAY)).toMatchObject({ ok: false, field: "to" });
    expect(checkRequest({ ...toFinance, toDepartmentId: "finance" }, "staff", TODAY)).toMatchObject({ ok: false, field: "to" });
    expect(checkRequest({ ...toFinance, toStaffId: STAFF }, "staff", TODAY)).toMatchObject({ ok: false, field: "to" });
    expect(checkRequest({ ...base, toKind: "office", toStaffId: null, toDepartmentId: DEPT }, "staff", TODAY)).toMatchObject({ ok: false, field: "to" });
    expect(checkRequest({ ...toFinance, aboutStudentId: CHILD }, "parent", TODAY)).toMatchObject({ ok: false, field: "to" });
  });

  it("names a job only inside a department or of one person, and only one of Rahat's own (D6; one person since audit F-129 and F-034 b, 20261222220000)", () => {
    const DEPT = "33333333-3333-4333-8333-333333333333";
    const toPayslips = { ...base, toKind: "department", toStaffId: null, toDepartmentId: DEPT, toJob: "payslips" };
    const checked = checkRequest(toPayslips, "staff", TODAY);
    expect(checked).toMatchObject({ ok: true, request: { toDepartmentId: DEPT, toJob: "payslips" } });
    expect(checked.ok && sendArgs("school", "key", "staff", checked.request)).toMatchObject({ p_to_department_id: DEPT, p_to_job: "payslips" });
    // No job, no p_to_job.
    const plain = checkRequest({ ...toPayslips, toJob: undefined }, "staff", TODAY);
    expect(plain.ok && "p_to_job" in sendArgs("school", "key", "staff", plain.request)).toBe(false);
    // A job the school typed is a label, never a route.
    expect(checkRequest({ ...toPayslips, toJob: "Fee receipts" }, "staff", TODAY)).toMatchObject({ ok: false, field: "to" });
    // "Not received" sent to one person while Finance is off names the Payslips job too, so the database marks it as a
    // salary question and it climbs only to those who may see it (the second sensitive review of #1540, audit F-129).
    const toOne = checkRequest({ ...base, toJob: "payslips" }, "staff", TODAY);
    expect(toOne).toMatchObject({ ok: true, request: { toKind: "staff", toStaffId: STAFF, toJob: "payslips" } });
    expect(toOne.ok && sendArgs("school", "key", "staff", toOne.request)).toMatchObject({ p_to_staff_id: STAFF, p_to_job: "payslips" });
    // Never to the office or a family.
    expect(checkRequest({ ...base, toKind: "office", toStaffId: null, toJob: "payslips" }, "staff", TODAY)).toMatchObject({ ok: false, field: "to" });
  });

  it("never lets a family name a job, to anyone, so a parent cannot mark a question about their child as a salary question or find out who looks after salaries (audit F-129; the second sensitive review of #1540)", () => {
    const fromFamily = { ...base, aboutStudentId: CHILD };
    expect(checkRequest(fromFamily, "parent", TODAY).ok).toBe(true);
    expect(checkRequest({ ...fromFamily, toJob: "payslips" }, "parent", TODAY)).toMatchObject({ ok: false, field: "to" });
    expect(checkRequest({ ...fromFamily, toKind: "office", toStaffId: null, toJob: "payslips" }, "parent", TODAY)).toMatchObject({ ok: false, field: "to" });
  });

  it("writes to a family only about its child", () => {
    expect(checkRequest({ ...base, toKind: "family", toStaffId: null }, "staff", TODAY)).toMatchObject({ ok: false, field: "about" });
    expect(checkRequest({ ...base, toKind: "family", toStaffId: null, aboutStudentId: CHILD }, "staff", TODAY).ok).toBe(true);
  });

  it("lets a parent ask a question about their own child, never something to do, about a Section or of a family", () => {
    expect(checkRequest({ ...base, aboutStudentId: CHILD }, "parent", TODAY).ok).toBe(true);
    expect(checkRequest(base, "parent", TODAY)).toMatchObject({ ok: false, field: "about" });
    expect(checkRequest({ ...base, aboutStudentId: CHILD, aboutSectionId: SECTION }, "parent", TODAY)).toMatchObject({ ok: false, field: "about" });
    expect(checkRequest({ ...base, kind: "task", aboutStudentId: CHILD }, "parent", TODAY)).toMatchObject({ ok: false, field: "kind" });
    expect(checkRequest({ ...base, toKind: "family", toStaffId: null, aboutStudentId: CHILD }, "parent", TODAY)).toMatchObject({ ok: false, field: "to" });
  });

  it("refuses a needed-by day before today, or one that is no date", () => {
    expect(checkRequest({ ...base, neededBy: "2026-11-08" }, "staff", TODAY)).toMatchObject({ ok: false, field: "neededBy" });
    expect(checkRequest({ ...base, neededBy: "next week" }, "staff", TODAY)).toMatchObject({ ok: false, field: "neededBy" });
    expect(checkRequest({ ...base, neededBy: "" }, "staff", TODAY).ok).toBe(true);
    expect(checkRequest({ ...base, neededBy: TODAY }, "staff", TODAY).ok).toBe(true);
  });

  it("puts a checked request into send_request()'s arguments, leaving out what is empty", () => {
    const checked = checkRequest({ ...base, kind: "task", aboutSectionId: SECTION, aboutOn: "2026-11-10" }, "staff", TODAY);
    if (!checked.ok) throw new Error("expected a request");
    expect(sendArgs("school", "key", "staff", checked.request)).toEqual({
      p_school_id: "school",
      p_request_key: "key",
      p_side: "staff",
      p_to_kind: "staff",
      p_to_staff_id: STAFF,
      p_kind: "task",
      p_title: "Hindi test",
      p_body: "Which chapters are in next week's test?",
      p_about_section_id: SECTION,
      p_about_on: "2026-11-10",
    });
  });
});

describe("a message and a decline", () => {
  it("trims a message and keeps its limit", () => {
    expect(checkBody("  Yes, chapters 3 to 5.  ")).toEqual({ ok: true, body: "Yes, chapters 3 to 5." });
    expect(checkBody(42)).toMatchObject({ ok: false });
  });

  it("takes one of the short reasons, and words for Other", () => {
    expect(checkDecline("not_mine", null)).toEqual({ ok: true, reason: "not_mine", words: null });
    expect(checkDecline("other", "  I'm on leave  ")).toEqual({ ok: true, reason: "other", words: "I'm on leave" });
    expect(checkDecline("other", " ")).toEqual({ ok: false, error: "Say why, in up to 500 characters." });
    expect(checkDecline("busy", null)).toEqual({ ok: false, error: "Choose a reason." });
    expect(checkDecline("cant_today", "a".repeat(501))).toMatchObject({ ok: false });
  });
});

describe("the database's refusals", () => {
  it("says each hint in words, with its field where the form has one", () => {
    expect(refusalFor("request_nobody")).toEqual({ error: "Nobody is there to answer it today. Try the office.", field: "to" });
    expect(refusalFor("request_closed")).toEqual({ error: "This conversation has closed." });
    expect(refusalFor("something_else")).toBeNull();
    expect(refusalFor(null)).toBeNull();
  });

  it("has words for every hint the requests' functions raise", () => {
    const hints = [
      "request_not_staff",
      "request_not_parent",
      "request_side",
      "request_key_taken",
      "request_kind",
      "request_title",
      "request_body",
      "request_needed_by",
      "request_about",
      "request_out_of_reach",
      "request_closes_by",
      "request_to",
      "request_to_self",
      "request_nobody",
      "request_not_yours",
      "request_closed",
      "request_choice",
      "request_not_task",
      "request_accepted",
      "request_decline_reason",
      "request_not_office",
    ];
    for (const hint of hints) expect(REQUEST_REFUSALS[hint], hint).toBeTruthy();
  });
});
