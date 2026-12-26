import { describe, expect, it } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { readClubsPage } from "./read";

/**
 * What School set-up › Clubs, houses and teams puts on each card, and that a
 * failed read is an error, never an empty house.
 */

const SCHOOL = "school-1";
const TODAY = "2026-12-22";

const full: MockResponses = {
  "student_groups.select": {
    data: [
      { id: "chess", kind: "club", name: "Chess Club", colour: null, note: "Fridays, last period", closed_on: null },
      { id: "football", kind: "team", name: "Football", colour: null, note: null, closed_on: "2026-12-01" },
      { id: "udaigiri", kind: "house", name: "Udaigiri", colour: "green", note: null, closed_on: null },
    ],
  },
  "rpc.student_group_sizes": { data: [{ group_id: "udaigiri", children: 212 }] },
  "responsibility_assignments.select": {
    data: [
      { id: "r1", staff_id: "sharma", student_group_id: "udaigiri", valid_from: "2026-04-01", valid_to: null },
      { id: "r2", staff_id: "rao", student_group_id: "udaigiri", valid_from: "2027-01-05", valid_to: null },
    ],
  },
  "staff.select": {
    data: [
      { id: "sharma", full_name: "Mrs Sharma", email: "s@example.com", kind_id: "teacher", left_on: null },
      { id: "rao", full_name: null, email: "rao@example.com", kind_id: "teacher", left_on: null },
      { id: "driver", full_name: "Ramu", email: null, kind_id: "driver", left_on: null },
    ],
  },
  "staff_kinds.select": {
    data: [
      { id: "teacher", no_sign_in: false },
      { id: "driver", no_sign_in: true },
    ],
  },
  "vocab.select": {
    data: [
      { code: "house_master", label: "House master or mistress", archived_at: null },
      { code: "club_in_charge", label: "Club or activity in-charge", archived_at: "2026-12-01T00:00:00Z" },
    ],
  },
};

const read = (responses: MockResponses = full) => {
  const supabase = createMockSupabase({ responses });
  return { supabase, page: readClubsPage(supabase as never, SCHOOL, TODAY) };
};

describe("the cards of Clubs, houses and teams", () => {
  it("Udaigiri shows its 212 children, and who is in charge now and from January", async () => {
    const { groups } = await read().page;
    expect(groups.find((g) => g.id === "udaigiri")).toEqual({
      id: "udaigiri",
      kind: "house",
      name: "Udaigiri",
      colour: "green",
      note: null,
      closedOn: null,
      children: 212,
      inCharge: [
        { id: "r1", staffId: "sharma", name: "Mrs Sharma", from: "2026-04-01", to: null },
        { id: "r2", staffId: "rao", name: "rao@example.com", from: "2027-01-05", to: null },
      ],
    });
    expect(groups.find((g) => g.id === "chess")).toMatchObject({ children: 0, inCharge: [], note: "Fridays, last period" });
    expect(groups.find((g) => g.id === "football")).toMatchObject({ closedOn: "2026-12-01" });
  });

  it("asks for this school alone, and for time in charge that has not ended", async () => {
    const { supabase, page } = read();
    await page;
    for (const table of ["student_groups", "responsibility_assignments", "staff", "vocab"]) {
      expect(supabase.callsFor(table).filter((c) => c.method === "eq").map((c) => c.args)).toContainEqual(["school_id", SCHOOL]);
    }
    expect(supabase.callsFor("responsibility_assignments").filter((c) => c.method === "or").map((c) => c.args)).toEqual([
      ["valid_to.is.null,valid_to.gte.2026-12-22"],
    ]);
  });

  it("offers staff who can sign in, and says when the school has stopped using the responsibility", async () => {
    const { staff, stopped } = await read().page;
    expect(staff.map((s) => s.name)).toEqual(["Mrs Sharma", "rao@example.com"]);
    expect(stopped).toEqual({ house: null, club: "Club or activity in-charge", team: "Club or activity in-charge" });
  });

  it.each(Object.keys(full))("a failed read of %s is an error, never an empty page", async (key) => {
    await expect(read({ ...full, [key]: { error: { message: "down" } } }).page).rejects.toThrow();
  });
});
