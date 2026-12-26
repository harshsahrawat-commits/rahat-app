import { describe, expect, it } from "vitest";
import { createMockSupabase, type CallRecord, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { readGroupPage } from "./read";

/**
 * What the page of one house, club or team shows, and to whom it offers to
 * name a captain. Who is in it, and who may change it, are the database's own
 * (student_group_children(), student_groups_i_lead() and
 * set_student_group_post(), proven in supabase/rls.integration.test.ts).
 */

const SCHOOL = "school-1";
const TODAY = "2026-12-22";

const paged = (rows: unknown[]) => (chain: CallRecord[]) => ({ data: chain.some((c) => c.method === "range" && c.args[0] === 0) ? rows : [] });
const child = (id: string, name: string, section_id: string | null, more: object = {}) => ({
  member_id: `m-${id}`,
  student_id: id,
  full_name: name,
  section_id,
  roll_no: null,
  valid_from: "2026-04-01",
  post: null,
  ...more,
});
const chess = { id: "chess", kind: "club", name: "Chess Club", colour: null, note: "Fridays, last period", closed_on: null };

const full: MockResponses = {
  "student_groups.select": { data: chess },
  // As the database pages them: by place, not by Class.
  "rpc.student_group_children": paged([
    child("rohan", "Rohan", "8b", { post: "captain" }),
    child("zoya", "Zoya", null),
    child("meera", "Meera", "8a", { post: "vice_captain" }),
    child("diya", "Diya", "4a", { valid_from: "2027-01-04" }),
    child("aarav", "Aarav", "8b"),
  ]),
  "rpc.student_group_sizes": { data: [{ group_id: "udaigiri", children: 40 }, { group_id: "chess", children: 4 }] },
  "rpc.student_groups_i_lead": { data: ["chess"] },
  "responsibility_assignments.select": { data: [{ staff_id: "sunita" }] },
  "staff.select": { data: [{ full_name: "Sunita", email: "sunita@school.test" }] },
  "academic_sessions.select": { data: [{ id: "s-27", name: "2026-27", starts_on: "2026-04-01" }] },
  "schools.select": { data: { current_session_id: "s-27" } },
  "class_levels.select": { data: [{ id: "c8", name: "Class VIII", short_name: "8", sort_order: 8 }, { id: "c4", name: "Class IV", short_name: "4", sort_order: 4 }] },
  "sections.select": { data: [{ id: "8a", name: "A", class_level_id: "c8" }, { id: "8b", name: "B", class_level_id: "c8" }, { id: "4a", name: "A", class_level_id: "c4" }] },
};

const read = (more: MockResponses = {}, role = "teacher") => {
  const supabase = createMockSupabase({ responses: { ...full, ...more } });
  return { supabase, page: readGroupPage({ supabase, schoolId: SCHOOL, role } as never, "chess", TODAY) };
};

describe("the page of the Chess Club", () => {
  it("lists its children Class by Class, Section by Section and by name, a child in no Section last, with each captain's post and the day Diya joins", async () => {
    const page = (await read().page)!;
    expect(page).toMatchObject({ kind: "club", name: "Chess Club", note: "Fridays, last period", inCharge: ["Sunita"], closedOn: null });
    expect(page.classes.map((c) => [c.name, c.children.map((x) => [x.name, x.section, x.post, x.from])])).toEqual([
      ["Class IV", [["Diya", "4-A", null, "2027-01-04"]]],
      ["Class VIII", [["Meera", "8-A", "vice_captain", null], ["Aarav", "8-B", null, null], ["Rohan", "8-B", "captain", null]]],
      [null, [["Zoya", null, null, null]]],
    ]);
  });

  it("says no day beside Diya on the day she joins: she is in the club from that morning", async () => {
    const joinsToday = { "rpc.student_group_children": paged([child("diya", "Diya", "4a", { valid_from: TODAY })]) };
    expect((await read(joinsToday).page)!.classes[0]!.children.map((c) => [c.name, c.from])).toEqual([["Diya", null]]);
  });

  it("reads a house of 1,001 children to the last one, page after page in one order, so that no child is repeated or skipped between two pages", async () => {
    const all = Array.from({ length: 1001 }, (_, i) => child(String(i), `Child ${i}`, "8a"));
    const supabase = createMockSupabase({ responses: { ...full, "rpc.student_group_children": { data: all } } });
    const orders: string[] = [];
    const rpc = supabase.rpc;
    supabase.rpc = (fn, args) => {
      const call = rpc(fn, args);
      const order = call.order;
      if (fn === "student_group_children") call.order = (column) => (orders.push(column), order(column));
      return call;
    };
    const page = (await readGroupPage({ supabase, schoolId: SCHOOL, role: "teacher" } as never, "chess", TODAY))!;
    expect(new Set(page.classes.flatMap((c) => c.children).map((c) => c.memberId)).size).toBe(1001);
    // Each time it asks the database for a page, it names the same order.
    const asked = supabase.callsFor("rpc.student_group_children").length;
    expect(asked).toBeGreaterThan(1);
    expect(orders).toEqual(Array(asked).fill("member_id"));
  });

  it("carries each child's roll number, which tells two children called Aarav in 8-B apart", async () => {
    const two = { "rpc.student_group_children": paged([child("a1", "Aarav", "8b", { roll_no: "3" }), child("a2", "Aarav", "8b", { roll_no: "4" })]) };
    expect((await read(two).page)!.classes[0]!.children.map((c) => [c.memberId, c.rollNo])).toEqual([["m-a1", "3"], ["m-a2", "4"]]);
  });

  it("names a teacher in charge by email while no name is recorded, and never says nobody is in charge", async () => {
    expect((await read({ "staff.select": { data: [{ full_name: null, email: "sunita@school.test" }] } }).page)!.inCharge).toEqual(["sunita@school.test"]);
  });

  it("counts the 4 children the database says are in it today, without Diya who joins on 4 January", async () => {
    expect((await read().page)!.today).toBe(4);
  });

  it("lets Sunita, who is in charge, and the admin name its captains; a teacher in charge of another club reads only", async () => {
    expect((await read().page)!.mayChange).toBe(true);
    expect((await read({ "rpc.student_groups_i_lead": { data: ["robotics"] } }).page)!.mayChange).toBe(false);
    expect((await read({ "rpc.student_groups_i_lead": { data: [] } }, "principal").page)!.mayChange).toBe(false);
    expect((await read({ "rpc.student_groups_i_lead": { data: [] } }, "admin").page)!.mayChange).toBe(true);
  });

  it("tells Sunita, House mistress of Udaigiri, its 35 points and nothing of Nilgiri's, and shows a teacher who leads no house none", async () => {
    const house = (id: string, name: string) => ({ "student_groups.select": { data: { id, kind: "house", name, colour: "green", note: null, closed_on: null } } });
    // As house_points_totals() answers Sunita: her own house alone.
    const sunitas = { "rpc.house_points_totals": { data: [{ group_id: "udaigiri", points: 35 }] } };
    expect((await read({ ...house("udaigiri", "Udaigiri"), ...sunitas }).page)!.points).toBe(35);
    expect((await read({ ...house("nilgiri", "Nilgiri"), ...sunitas }).page)!.points).toBeNull();
    expect((await read({ ...house("udaigiri", "Udaigiri"), "rpc.house_points_totals": { data: [] } }).page)!.points).toBeNull();
    // A house nobody has given points yet stands at 0, which is not the same as not being told.
    expect((await read({ ...house("udaigiri", "Udaigiri"), "rpc.house_points_totals": { data: [{ group_id: "udaigiri", points: 0 }] } }).page)!.points).toBe(0);
    await expect(read({ ...house("udaigiri", "Udaigiri"), "rpc.house_points_totals": { error: { message: "down" } } }).page).rejects.toThrow();
  });

  it("tells the principal every house's points, Udaigiri's 35 and Nilgiri's 10, with nothing on its page to change", async () => {
    const house = (id: string, name: string) => ({ "student_groups.select": { data: { id, kind: "house", name, colour: "green", note: null, closed_on: null } } });
    const every = { "rpc.house_points_totals": { data: [{ group_id: "nilgiri", points: 10 }, { group_id: "udaigiri", points: 35 }] }, "rpc.student_groups_i_lead": { data: [] } };
    const udaigiri = (await read({ ...house("udaigiri", "Udaigiri"), ...every }, "principal").page)!;
    expect([udaigiri.points, udaigiri.mayChange]).toEqual([35, false]);
    expect((await read({ ...house("nilgiri", "Nilgiri"), ...every }, "principal").page)!.points).toBe(10);
  });

  it("has no points for a club, and asks for none", async () => {
    const { supabase, page } = read();
    expect((await page)!.points).toBeNull();
    expect(supabase.callsFor("rpc.house_points_totals")).toHaveLength(0);
  });

  it("lets nobody name a captain of a club that is closed", async () => {
    const closed = { "student_groups.select": { data: { ...chess, closed_on: "2026-12-01" } } };
    expect((await read(closed, "admin").page)!.mayChange).toBe(false);
  });

  it("asks for this school's own group and today's teachers in charge alone, and is null for one that is not there", async () => {
    const { supabase, page } = read();
    await page;
    const calls = (table: string, method: string) => supabase.callsFor(table).filter((c) => c.method === method).map((c) => c.args);
    expect(calls("student_groups", "eq")).toEqual([["school_id", SCHOOL], ["id", "chess"]]);
    expect(calls("responsibility_assignments", "eq")).toEqual([["school_id", SCHOOL], ["student_group_id", "chess"]]);
    expect(calls("responsibility_assignments", "lte")).toEqual([["valid_from", TODAY]]);
    expect(calls("responsibility_assignments", "or")).toEqual([[`valid_to.is.null,valid_to.gte.${TODAY}`]]);
    expect(await read({ "student_groups.select": { data: null } }).page).toBeNull();
  });

  it("says it could not load, never an empty club, when any part of it cannot be read", async () => {
    for (const part of ["student_groups.select", "rpc.student_group_children", "rpc.student_group_sizes", "rpc.student_groups_i_lead", "responsibility_assignments.select", "staff.select"]) {
      await expect(read({ [part]: { error: { message: "down" } } }).page, part).rejects.toThrow();
    }
  });
});
