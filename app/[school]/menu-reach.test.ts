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
      isClassTeacher: true,
      seesClasses: false,
      usesMarks: true,
      writesRemarks: true,
      writesNotices: false,
      looksAfterSalaries: false,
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
        "rpc.notice_audiences": { data: ["all_staff"], error: null },
        "rpc.my_codes": { data: ["pupils.admit"], error: null },
      },
      { role: "principal" },
    );
    expect(await reach).toMatchObject({ seesClasses: true, usesMarks: false, writesNotices: true, runsAdmissions: true, isAdmin: false });
  });

  it("gives the admin School set-up and Admissions by role, without reading their codes", async () => {
    const { db, reach } = read({ "rpc.notice_audiences": NONE }, { role: "admin", codes: ["remarks.write", "pupils.admit"] });
    expect(await reach).toMatchObject({ isAdmin: true, runsAdmissions: true, seesClasses: true, writesRemarks: false });
    expect(db.calls.some((c) => c.table === "rpc.my_codes")).toBe(false);
  });

  it("gives Salaries to whoever looks after salaries at this school, as the database answers it, and to nobody for another school", async () => {
    const here = read({ "rpc.notice_audiences": NONE, "rpc.schools_i_pay": { data: ["school-dev"], error: null } }, { role: "custom", codes: ["pay.manage"] });
    expect(await here.reach).toMatchObject({ looksAfterSalaries: true });
    const elsewhere = read({ "rpc.notice_audiences": NONE, "rpc.schools_i_pay": { data: ["school-other"], error: null } }, { role: "custom", codes: ["pay.manage"] });
    expect(await elsewhere.reach).toMatchObject({ looksAfterSalaries: false });
    // The tick alone is not the answer: someone added before their joining day holds it but reads nobody's pay.
    const notYet = read({ "rpc.notice_audiences": NONE, "rpc.schools_i_pay": NONE }, { role: "custom", codes: ["pay.manage"] });
    expect(await notYet.reach).toMatchObject({ looksAfterSalaries: false });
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
        "rpc.schools_i_pay": FAILED,
      },
      { role: "teacher" },
    );
    expect(await reach).toEqual({
      isAdmin: false,
      runsAdmissions: false,
      isClassTeacher: true,
      seesClasses: false,
      usesMarks: true,
      writesRemarks: false,
      writesNotices: false,
      looksAfterSalaries: false,
    });
  });
});
