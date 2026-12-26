import { describe, expect, it } from "vitest";
import { AARAV, IYER, iyerSchool, SCHOOL } from "@/lib/test-utils/staff-parent-school";
import { readStaffLists } from "./staff-lists";

/**
 * Messages and a leaver's questions to the office (Your time) for a member of
 * staff whose own child is at the school (#934). Mrs Iyer's school is
 * lib/test-utils/staff-parent-school.ts.
 */

const lists = async (children: Parameters<typeof iyerSchool>[0]) => (await readStaffLists(iyerSchool(children) as never, SCHOOL, IYER)).map((r) => r.id).sort();

describe("the staff lists of a clerk whose own family wrote to the office (#934)", () => {
  it("lists only Riya's family's question in Messages for Mrs Iyer, office clerk and Aarav's mother, leaving her family's two on her parent side", async () => {
    expect(await lists([AARAV])).toEqual(["r-riya"]);
  });

  it("lists her family's two as well once Aarav, her only child here, is taken off the record, and not while Diya is still listed (#1593)", async () => {
    expect(await lists([{ offRecord: AARAV }])).toEqual(["r-answered", "r-own", "r-riya"]);
    expect(await lists([{ offRecord: AARAV }, "child-diya"])).toEqual(["r-riya"]);
  });

  it("lists all three for another clerk, who is not Aarav's parent, as before", async () => {
    expect(await lists([])).toEqual(["r-answered", "r-own", "r-riya"]);
  });
});
