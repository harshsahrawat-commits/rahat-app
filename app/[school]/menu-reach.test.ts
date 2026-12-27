import { describe, expect, it } from "vitest";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";
import { readMenuReach } from "./menu-reach";

const SOME = { data: [{ id: "x" }], error: null };
const NONE = { data: [], error: null };
const FAILED = { data: null, error: { message: "permission denied" } };

type Db = Parameters<typeof readMenuReach>[0];
const read = (responses: Record<string, unknown>, who: { role: string; codes?: readonly string[] }) => {
  const db = createMockSupabase({ responses: responses as never });
  return {
    db,
    reach: readMenuReach(db as unknown as Db, { schoolId: "school-dev", userId: "user-1", today: "2026-11-04", ...who }),
  };
};

describe("Board circulars in the menu", () => {
  it("gives Board circulars only at a CBSE school, though the person follows CBSE through another school of theirs", async () => {
    const follows = { data: ["cbse"], error: null };
    const here = read({ "rpc.notice_audiences": NONE, "rpc.boards_i_follow": follows, "schools.select": { data: { board: "CBSE" }, error: null } }, { role: "principal", codes: ["circulars.receive"] });
    expect(await here.reach).toMatchObject({ followsBoard: true });
    const icse = read({ "rpc.notice_audiences": NONE, "rpc.boards_i_follow": follows, "schools.select": { data: { board: "ICSE" }, error: null } }, { role: "principal", codes: ["circulars.receive"] });
    expect(await icse.reach).toMatchObject({ followsBoard: false });
  });
});

describe("Board registration, reached from Students (Harsh, 22 December 2026)", () => {
  const at = (board: string | null, who: { role: string; codes?: readonly string[] }) =>
    read({ "rpc.notice_audiences": NONE, "schools.select": { data: { board }, error: null } }, who).reach;

  it("is Mrs Iyer's (office; admits children) and the admin's at a CBSE school, and nobody's at another", async () => {
    expect(await at("CBSE", { role: "office", codes: ["pupils.admit"] })).toMatchObject({ registersBoard: true });
    expect(await at("CBSE", { role: "admin", codes: [] })).toMatchObject({ registersBoard: true });
    expect(await at("ICSE", { role: "admin", codes: ["pupils.admit"] })).toMatchObject({ registersBoard: false, runsAdmissions: true });
    expect(await at(null, { role: "office", codes: ["pupils.admit"] })).toMatchObject({ registersBoard: false });
  });

  it("is not Mr Verma's (teacher; Class teacher of 9-B)", async () => {
    expect(await at("CBSE", { role: "teacher", codes: ["pupils.details", "pupils.family"] })).toMatchObject({ registersBoard: false });
  });
});

describe("the side menu's places", () => {
  it("gives a Class teacher who keeps marks and writes remarks those places, with the codes they already hold", async () => {
    const { db, reach } = read(
      {
        "responsibility_assignments.select": SOME,
        "rpc.groups_i_mark": SOME,
        "rpc.groups_i_see_published": NONE,
        "rpc.groups_i_teach": NONE,
        "rpc.notice_audiences": NONE,
      },
      { role: "teacher", codes: ["remarks.write"] },
    );
    expect(await reach).toEqual({
      isAdmin: false,
      runsAdmissions: false,
      registersBoard: false,
      isClassTeacher: true,
      seesClasses: false,
      usesMarks: true,
      setsHomework: false,
      writesRemarks: true,
      writesNotices: false,
      opensNotices: false,
      looksAfterSalaries: false,
      keepsFees: false,
      keepsTransport: false,
      keepsLibrary: false,
      opensMedicalRoom: false,
      arrangesCover: false,
      entersTimetable: false,
      followsBoard: false,
    });
    expect(db.calls.some((c) => c.table === "rpc.my_codes")).toBe(false);
  });

  it("gives the principal Classes and Notices, and Marks only for marks they keep themselves", async () => {
    const { reach } = read(
      {
        "responsibility_assignments.select": NONE,
        "rpc.groups_i_mark": NONE,
        "rpc.groups_i_see_published": SOME,
        "rpc.groups_i_teach": NONE,
        "rpc.notice_audiences": { data: [{ audience: "staff", target_id: null, label: "All staff", sort_order: 0 }], error: null },
        "rpc.my_codes": { data: ["pupils.admit"], error: null },
      },
      { role: "principal" },
    );
    expect(await reach).toMatchObject({ seesClasses: true, usesMarks: false, writesNotices: true, opensNotices: true, runsAdmissions: true, isAdmin: false });
  });

  it("gives no Notices row to a games teacher whose only audience is one the Notices page does not know yet, so the row never opens a page that isn't theirs", async () => {
    const offered = (audience: string) =>
      read({ "rpc.notice_audiences": { data: [{ audience, target_id: "a-1", label: "Football", sort_order: 0 }], error: null } }, { role: "teacher", codes: ["notices.send"] }).reach;
    expect(await offered("an_audience_not_built_yet")).toMatchObject({ writesNotices: false, opensNotices: false });
    expect(await offered("group")).toMatchObject({ writesNotices: true, opensNotices: true });
  });

  it("keeps Notices for Mrs Sharma, who may write to nobody any more, while she sent a notice in the last year or holds one from a colleague who left, but never offers her to write one (#1682)", async () => {
    const mrsSharma = (more: Record<string, unknown>) => read({ "rpc.notice_audiences": NONE, ...more }, { role: "teacher", codes: [] });
    const tripMoney = { data: [{ notice_id: "n-1" }], error: null };
    const sent = mrsSharma({ "rpc.sent_notices": tripMoney });
    expect(await sent.reach).toMatchObject({ writesNotices: false, opensNotices: true });
    expect(sent.db.callsFor("rpc.sent_notices")[0]!.args).toEqual([{ s: "school-dev" }]);
    expect(await mrsSharma({ "rpc.notices_held_for_me": tripMoney }).reach).toMatchObject({ writesNotices: false, opensNotices: true });
    expect(await mrsSharma({ "rpc.sent_notices": NONE, "rpc.notices_held_for_me": NONE }).reach).toMatchObject({ writesNotices: false, opensNotices: false });
    // One of the two reads failed: the other still counts.
    expect(await mrsSharma({ "rpc.sent_notices": FAILED, "rpc.notices_held_for_me": tripMoney }).reach).toMatchObject({ opensNotices: true });
    // Whoever may write one has the row anyway, so neither list is read for them.
    const writer = read({ "rpc.notice_audiences": { data: [{ audience: "group", target_id: "g-1", label: "English, 3-A", sort_order: 3 }], error: null } }, { role: "teacher", codes: ["notices.send"] });
    expect(await writer.reach).toMatchObject({ writesNotices: true, opensNotices: true });
    expect(writer.db.callsFor("rpc.sent_notices")).toEqual([]);
    expect(writer.db.callsFor("rpc.notices_held_for_me")).toEqual([]);
  });

  it("gives the admin School set-up and Admissions by role, without reading their codes", async () => {
    const { db, reach } = read({ "rpc.notice_audiences": NONE }, { role: "admin", codes: ["remarks.write", "pupils.admit"] });
    expect(await reach).toMatchObject({ isAdmin: true, runsAdmissions: true, seesClasses: true, writesRemarks: false });
    expect(db.calls.some((c) => c.table === "rpc.my_codes")).toBe(false);
  });

  it("gives the admin Remarks as anyone, once the admin is a Class teacher (#1051)", async () => {
    const classTeacher = read({ "responsibility_assignments.select": SOME, "rpc.notice_audiences": NONE }, { role: "admin", codes: ["remarks.write"] });
    expect(await classTeacher.reach).toMatchObject({ isAdmin: true, isClassTeacher: true, writesRemarks: true });
    // Read here when the caller has no codes yet, as for anyone.
    const unread = read(
      { "responsibility_assignments.select": SOME, "rpc.notice_audiences": NONE, "rpc.my_codes": { data: ["remarks.write"], error: null } },
      { role: "admin" },
    );
    expect(await unread.reach).toMatchObject({ isAdmin: true, runsAdmissions: true, writesRemarks: true });
  });

  it("gives Salaries to whoever looks after or sees salaries at this school, as the database answers it, and to nobody for another school", async () => {
    const here = read({ "rpc.notice_audiences": NONE, "rpc.schools_i_see_pay": { data: ["school-dev"], error: null } }, { role: "custom", codes: ["pay.manage"] });
    expect(await here.reach).toMatchObject({ looksAfterSalaries: true });
    const elsewhere = read({ "rpc.notice_audiences": NONE, "rpc.schools_i_see_pay": { data: ["school-other"], error: null } }, { role: "custom", codes: ["pay.manage"] });
    expect(await elsewhere.reach).toMatchObject({ looksAfterSalaries: false });
    // The tick alone is not the answer: someone added before their joining day holds it but reads nobody's pay.
    const notYet = read({ "rpc.notice_audiences": NONE, "rpc.schools_i_see_pay": NONE }, { role: "custom", codes: ["pay.manage"] });
    expect(await notYet.reach).toMatchObject({ looksAfterSalaries: false });
    // Mrs Priya (principal) given "See salaries" by the admin (audit F-017, b22): the database's same answer puts Salaries in her menu.
    const seeing = read({ "rpc.notice_audiences": NONE, "rpc.schools_i_see_pay": { data: ["school-dev"], error: null } }, { role: "principal", codes: ["pay.see"] });
    expect(await seeing.reach).toMatchObject({ looksAfterSalaries: true });
  });

  it("gives Homework to whoever sets it for a class today, as the database answers it: a teacher or that day's substitute, never the principal who teaches none", async () => {
    const hindi = { data: ["hindi-4-a"], error: null };
    const teacher = read({ "rpc.notice_audiences": NONE, "rpc.groups_i_set_homework": hindi, "teaching_groups.select": SOME }, { role: "teacher" });
    expect(await teacher.reach).toMatchObject({ setsHomework: true });
    const principal = read({ "rpc.notice_audiences": NONE, "rpc.groups_i_set_homework": NONE }, { role: "principal" });
    expect(await principal.reach).toMatchObject({ setsHomework: false });
    const failed = read({ "rpc.notice_audiences": NONE, "rpc.groups_i_set_homework": { data: null, error: { message: "timeout" } } }, { role: "teacher" });
    expect(await failed.reach).toMatchObject({ setsHomework: false });
    const halfRead = read({ "rpc.notice_audiences": NONE, "rpc.groups_i_set_homework": hindi, "teaching_groups.select": FAILED }, { role: "teacher" });
    expect(await halfRead.reach).toMatchObject({ setsHomework: false });
  });

  it("gives no Homework row at Sunrise to Mr Das (office at Sunrise), who teaches a class only at another school of his", async () => {
    const his = { data: ["maths-6-a-elsewhere"], error: null };
    const das = read({ "rpc.notice_audiences": NONE, "rpc.groups_i_set_homework": his, "teaching_groups.select": NONE }, { role: "office" });
    expect(await das.reach).toMatchObject({ setsHomework: false });
    // Asked of this school's classes among his.
    const asked = das.db.callsFor("teaching_groups").map((c) => [c.method, ...c.args]);
    expect(asked).toContainEqual(["eq", "school_id", "school-dev"]);
    expect(asked).toContainEqual(["in", "id", ["maths-6-a-elsewhere"]]);
  });

  it("gives Library to whoever keeps the library at this school with Rahat's library on, as the database answers it, and to nobody for another school", async () => {
    const at = (rpc: { data: string[] | null; error: null }) =>
      read({ "rpc.notice_audiences": NONE, "rpc.schools_i_keep_library": rpc }, { role: "custom", codes: ["library.manage"] }).reach;
    expect(await at({ data: ["school-dev"], error: null })).toMatchObject({ keepsLibrary: true });
    expect(await at({ data: ["school-other"], error: null })).toMatchObject({ keepsLibrary: false });
    // The tick alone is not the answer: a school that does not use Rahat's library gives nobody the row.
    expect(await at(NONE)).toMatchObject({ keepsLibrary: false });
  });

  it("gives Fees to whoever keeps fees at this school with Rahat's fees on, as the database answers it, and to nobody for another school", async () => {
    const here = read({ "rpc.notice_audiences": NONE, "rpc.schools_i_keep_fees": { data: ["school-dev"], error: null } }, { role: "custom", codes: ["fees.manage"] });
    expect(await here.reach).toMatchObject({ keepsFees: true });
    const elsewhere = read({ "rpc.notice_audiences": NONE, "rpc.schools_i_keep_fees": { data: ["school-other"], error: null } }, { role: "custom", codes: ["fees.manage"] });
    expect(await elsewhere.reach).toMatchObject({ keepsFees: false });
    // The tick alone is not the answer: a school that does not use Rahat's fees gives nobody the row.
    const moduleOff = read({ "rpc.notice_audiences": NONE, "rpc.schools_i_keep_fees": NONE }, { role: "custom", codes: ["fees.manage"] });
    expect(await moduleOff.reach).toMatchObject({ keepsFees: false });
  });

  it("gives Transport to whoever keeps it at this school, as the database answers it, so a pinned Transport link goes when Mr Khan (Transport in-charge) hands it on or the school stops using it", async () => {
    const here = read({ "rpc.notice_audiences": NONE, "rpc.schools_i_keep_transport": { data: ["school-dev"], error: null } }, { role: "custom", codes: ["transport.manage"] });
    expect(await here.reach).toMatchObject({ keepsTransport: true });
    const elsewhere = read({ "rpc.notice_audiences": NONE, "rpc.schools_i_keep_transport": { data: ["school-other"], error: null } }, { role: "custom", codes: ["transport.manage"] });
    expect(await elsewhere.reach).toMatchObject({ keepsTransport: false });
    // The tick alone is not the answer: a school that does not use transport in Rahat gives nobody the page.
    const moduleOff = read({ "rpc.notice_audiences": NONE, "rpc.schools_i_keep_transport": NONE }, { role: "custom", codes: ["transport.manage"] });
    expect(await moduleOff.reach).toMatchObject({ keepsTransport: false });
  });

  it("gives Medical room to Ms Joseph, who works in the medical room of this school, and to the admin, who only reads it; not to a nurse of another school or a teacher", async () => {
    const works = (school: string) => ({ "rpc.notice_audiences": NONE, "rpc.schools_i_record_health": { data: [school], error: null } });
    expect(await read(works("school-dev"), { role: "custom", codes: ["health.manage"] }).reach).toMatchObject({ opensMedicalRoom: true });
    expect(await read(works("school-other"), { role: "custom", codes: ["health.manage"] }).reach).toMatchObject({ opensMedicalRoom: false });
    // Reading a child's health is not working in the medical room: the database's answer decides, not the tick.
    const teacher = read({ "rpc.notice_audiences": NONE, "rpc.schools_i_record_health": NONE }, { role: "teacher", codes: ["health.see", "health.manage"] });
    expect(await teacher.reach).toMatchObject({ opensMedicalRoom: false });
    const failed = read({ "rpc.notice_audiences": NONE, "rpc.schools_i_record_health": FAILED }, { role: "custom", codes: ["health.manage"] });
    expect(await failed.reach).toMatchObject({ opensMedicalRoom: false });
    expect(await read({ "rpc.notice_audiences": NONE }, { role: "admin", codes: [] }).reach).toMatchObject({ opensMedicalRoom: true });
  });

  it("gives Cover to whoever arranges cover for a Section of this school, and not for a Section of another school of theirs", async () => {
    const arranges = { data: ["section-here"], error: null };
    const here = read({ "rpc.notice_audiences": NONE, "rpc.sections_i_arrange": arranges, "sections.select": SOME }, { role: "teacher" });
    expect(await here.reach).toMatchObject({ arrangesCover: true });
    // Asked of this school's Sections among theirs.
    const asked = here.db.callsFor("sections").map((c) => [c.method, ...c.args]);
    expect(asked).toContainEqual(["eq", "school_id", "school-dev"]);
    expect(asked).toContainEqual(["in", "id", ["section-here"]]);
    // An in-charge at another school who only teaches here: none of this school's Sections are theirs.
    const elsewhere = read({ "rpc.notice_audiences": NONE, "rpc.sections_i_arrange": arranges, "sections.select": NONE }, { role: "teacher" });
    expect(await elsewhere.reach).toMatchObject({ arrangesCover: false });
    const nobody = read({ "rpc.notice_audiences": NONE, "rpc.sections_i_arrange": NONE }, { role: "principal" });
    expect(await nobody.reach).toMatchObject({ arrangesCover: false });
    expect(nobody.db.calls.some((c) => c.table === "sections")).toBe(false);
    // The admin arranges substitutions for every Section (the owner, 13 December
    // 2026), so the database answers this school's Sections and the menu shows
    // Substitution; while the school has no Section yet, it answers none and the
    // menu leaves it out.
    const adminInCharge = read({ "rpc.notice_audiences": NONE, "rpc.sections_i_arrange": arranges, "sections.select": SOME }, { role: "admin" });
    expect(await adminInCharge.reach).toMatchObject({ arrangesCover: true });
    const admin = read({ "rpc.notice_audiences": NONE, "rpc.sections_i_arrange": NONE }, { role: "admin" });
    expect(await admin.reach).toMatchObject({ arrangesCover: false });
  });

  it("gives Timetable to Mr Dev, Timetable in Charge of a Class of this school, and not to Ms Pillai or to the admin, who enters every week in School set-up", async () => {
    const enters = { data: ["section-here"], error: null };
    const here = read({ "rpc.notice_audiences": NONE, "rpc.sections_i_timetable": enters, "sections.select": SOME }, { role: "teacher" });
    expect(await here.reach).toMatchObject({ entersTimetable: true });
    // Asked of this school's Sections among theirs.
    const asked = here.db.callsFor("sections").map((c) => [c.method, ...c.args]);
    expect(asked).toContainEqual(["in", "id", ["section-here"]]);
    // The job at another school of theirs only: none of this school's Sections are theirs.
    const elsewhere = read({ "rpc.notice_audiences": NONE, "rpc.sections_i_timetable": enters, "sections.select": NONE }, { role: "teacher" });
    expect(await elsewhere.reach).toMatchObject({ entersTimetable: false });
    const msPillai = read({ "rpc.notice_audiences": NONE, "rpc.sections_i_timetable": NONE }, { role: "teacher" });
    expect(await msPillai.reach).toMatchObject({ entersTimetable: false });
    const admin = read({ "rpc.notice_audiences": NONE, "rpc.sections_i_timetable": enters, "sections.select": SOME }, { role: "admin" });
    expect(await admin.reach).toMatchObject({ entersTimetable: false });
    expect(admin.db.calls.some((c) => c.table === "rpc.sections_i_timetable")).toBe(false);
  });

  it("leaves out only the places whose reads failed", async () => {
    const { reach } = read(
      {
        "rpc.my_codes": FAILED,
        "responsibility_assignments.select": SOME,
        "rpc.groups_i_mark": FAILED,
        "rpc.groups_i_see_published": SOME,
        "rpc.groups_i_teach": SOME,
        "rpc.notice_audiences": FAILED,
        "rpc.schools_i_see_pay": FAILED,
        "rpc.sections_i_arrange": FAILED,
        "rpc.sections_i_timetable": FAILED,
      },
      { role: "teacher" },
    );
    expect(await reach).toEqual({
      isAdmin: false,
      runsAdmissions: false,
      registersBoard: false,
      isClassTeacher: true,
      seesClasses: false,
      usesMarks: true,
      setsHomework: false,
      writesRemarks: false,
      writesNotices: false,
      opensNotices: false,
      looksAfterSalaries: false,
      keepsFees: false,
      keepsTransport: false,
      keepsLibrary: false,
      opensMedicalRoom: false,
      arrangesCover: false,
      entersTimetable: false,
      followsBoard: false,
    });
  });
});
