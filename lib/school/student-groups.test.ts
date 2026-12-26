import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { PRESET_RESPONSIBILITIES } from "./presets";
import {
  checkStudentGroup,
  firstDayInGroup,
  HOUSE_COLOURS,
  IN_CHARGE_CODE,
  isHouseColour,
  isStudentGroupKind,
  isStudentGroupPost,
  STUDENT_GROUP_KINDS,
  STUDENT_GROUP_NAME_MAX,
  STUDENT_GROUP_NOTE_MAX,
  STUDENT_GROUP_POSTS,
  studentGroupCalled,
} from "./student-groups";

/**
 * The rules of a house, a club and a team, held to the migration that decides
 * them (20261223080000): the kinds, the colours, the lengths and which
 * responsibility leads which.
 */

const sql = readFileSync(join(process.cwd(), "supabase/migrations/20261223080000_clubs_houses_and_teams.sql"), "utf8");
const quoted = (list: string) => [...list.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);

describe("the same rules as the database", () => {
  it("knows the kinds the database knows", () => {
    const kinds = /student_groups_kind_check check \(kind in \(([^)]*)\)/.exec(sql)![1]!;
    expect([...STUDENT_GROUP_KINDS].sort()).toEqual(quoted(kinds).sort());
    expect(isStudentGroupKind("house")).toBe(true);
    expect(isStudentGroupKind("bus")).toBe(false);
  });

  it("knows the two posts the database knows: captain and vice-captain", () => {
    const posts = /student_group_posts_post_check check \(post in \(([^)]*)\)/.exec(sql)![1]!;
    expect([...STUDENT_GROUP_POSTS].sort()).toEqual(quoted(posts).sort());
    expect(isStudentGroupPost("captain")).toBe(true);
    expect(isStudentGroupPost("prefect")).toBe(false);
  });

  it("offers every colour the database takes, and no other", () => {
    const colours = /kind = 'house' and colour in \(([^)]*)\)/.exec(sql)![1]!;
    expect(Object.keys(HOUSE_COLOURS).sort()).toEqual(quoted(colours).sort());
    expect(isHouseColour("toString")).toBe(false);
  });

  it("stops a name and a note at the database's lengths", () => {
    expect(sql).toContain(`char_length(name) between 1 and ${STUDENT_GROUP_NAME_MAX}`);
    expect(sql).toContain(`char_length(note) between 1 and ${STUDENT_GROUP_NOTE_MAX}`);
  });

  it("puts a House master in charge of a house, and a Club in-charge in charge of a club or a team", () => {
    expect(sql).toContain("case v_kind when 'house' then 'house_master' else 'club_in_charge' end");
    expect(IN_CHARGE_CODE).toEqual({ house: "house_master", club: "club_in_charge", team: "club_in_charge" });
    const presets = PRESET_RESPONSIBILITIES.map((r) => r.code);
    for (const code of Object.values(IN_CHARGE_CODE)) expect(presets).toContain(code);
  });
});

describe("what the admin types", () => {
  it("is tidied: spaces go, an empty note is none", () => {
    expect(checkStudentGroup("house", { name: "  Udaigiri ", colour: "green", note: " " })).toEqual({
      ok: true,
      details: { name: "Udaigiri", colour: "green", note: null },
    });
    expect(checkStudentGroup("club", { name: "Chess  Club", colour: null, note: "Fridays,  last period" })).toEqual({
      ok: true,
      details: { name: "Chess Club", colour: null, note: "Fridays, last period" },
    });
  });

  it("needs a name of 1 to 40 characters and a note of at most 200", () => {
    expect(checkStudentGroup("club", { name: " ", colour: null, note: null })).toEqual({ ok: false, wrong: "nameMissing" });
    expect(checkStudentGroup("club", null)).toEqual({ ok: false, wrong: "nameMissing" });
    expect(checkStudentGroup("club", { name: "x".repeat(40), note: "y".repeat(200) })).toMatchObject({ ok: true });
    expect(checkStudentGroup("club", { name: "x".repeat(41) })).toEqual({ ok: false, wrong: "nameTooLong" });
    expect(checkStudentGroup("club", { name: "Chess", note: "y".repeat(201) })).toEqual({ ok: false, wrong: "noteTooLong" });
  });

  it("gives a colour to a house alone, and only one of the eight", () => {
    expect(checkStudentGroup("house", { name: "Nilgiri", colour: "" })).toEqual({ ok: true, details: { name: "Nilgiri", colour: null, note: null } });
    expect(checkStudentGroup("house", { name: "Nilgiri", colour: "teal" })).toEqual({ ok: false, wrong: "colour" });
    expect(checkStudentGroup("team", { name: "Football", colour: "blue" })).toEqual({ ok: false, wrong: "colour" });
  });
});

describe("a club and a team that share a name", () => {
  const club = { id: "club", kind: "club", name: "Football" } as const;
  const team = { id: "team", kind: "team", name: "football" } as const;
  const chess = { id: "chess", kind: "club", name: "Chess Club" } as const;

  it("are told apart by their kind, and one that shares its name with none keeps it as it is", () => {
    const all = [club, team, chess];
    expect(all.map((g) => studentGroupCalled(all, g))).toEqual(["Football club", "football team", "Chess Club"]);
    expect(studentGroupCalled([club, chess], club)).toBe("Football");
  });

  it("say the kind once when the name ends with it", () => {
    const other = { id: "other", kind: "team", name: "Chess Club" } as const;
    expect([chess, other].map((g) => studentGroupCalled([chess, other], g))).toEqual(["Chess Club", "Chess Club team"]);
  });

  it("leave a closed club of the same kind and name out of it: its kind tells nothing apart", () => {
    const closed = { ...club, id: "closed" };
    expect(studentGroupCalled([club, closed], club)).toBe("Football");
  });
});

describe("a child who may be put in a house, a club or a team", () => {
  const stay = (admittedOn: string, leftOn: string | null = null) => ({ studentId: "diya", admittedOn, leftOn });
  const on = (...own: ReturnType<typeof stay>[]) => firstDayInGroup(own, "2026-12-22");

  it("is one still at the school, up to their last day and that day too, and is in it from today", () => {
    expect([null, "2026-12-23", "2026-12-22", "2026-12-21"].map((d) => on(stay("2026-04-01", d)))).toEqual(["2026-12-22", "2026-12-22", "2026-12-22", null]);
  });

  it("is in it from their first day when that is still to come: Meera, admitted from 5 January", () => {
    expect([on(stay("2027-01-05")), on(stay("2026-12-23")), on(stay("2026-12-22"))]).toEqual(["2027-01-05", "2026-12-23", "2026-12-22"]);
  });

  it("is one who left and came back, or is to come back, and not one never admitted", () => {
    expect(on(stay("2025-04-01", "2026-06-30"), stay("2026-10-01"))).toBe("2026-12-22");
    expect(on(stay("2025-04-01", "2026-06-30"), stay("2027-01-05"))).toBe("2027-01-05");
    // Still here for a few days, and admitted again from January: in it from today.
    expect(on(stay("2027-01-05"), stay("2025-04-01", "2026-12-24"))).toBe("2026-12-22");
    expect(on()).toBeNull();
  });
});
