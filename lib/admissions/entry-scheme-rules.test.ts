import { describe, expect, it } from "vitest";
import {
  REQUIRED_STEPS,
  STEPS,
  criteriaProblem,
  fillsByPoints,
  generalSeats,
  groupsProblem,
  lotterySeats,
  missingBeforePublishing,
  openSeats,
  parseLocalities,
  stepsOutOfOrder,
  totalPoints,
  type CriterionDraft,
  type StepDate,
} from "./entry-scheme-rules";

// The entry-level scheme's rules (docs/admissions.md, step 13), as the set-up
// page and the actions use them. The database's own checks are proven in the
// tenant-isolation suite.

const distance = (bands: { label: string; points: number; localities: string[] }[]): CriterionDraft => ({ kind: "distance", answer: "bands", bands });
const sibling: CriterionDraft = { kind: "sibling", answer: "yes", points: 10 };
const birth: CriterionDraft = { kind: "birth_order", answer: "choice", choices: { first: 10, second: 5 } };
const day = (step: StepDate["step"], startsOn: string, endsOn: string | null = null): StepDate => ({ step, startsOn, endsOn });

describe("Delhi's schedule", () => {
  it("has the circular's eleven steps in order, with its 2026-27 dates as a guide", () => {
    expect(STEPS.map((s) => s.code)).toEqual([
      "criteria_uploaded", "forms_open", "forms_close", "applicants_uploaded", "points_uploaded",
      "first_list", "first_queries", "second_list", "second_queries", "later_list", "closing",
    ]);
    expect(STEPS.find((s) => s.code === "first_list")!.delhi2026).toBe("2026-01-23");
    expect(REQUIRED_STEPS).toEqual(["forms_open", "forms_close", "first_list", "closing"]);
  });

  it("finds a step that starts before the one before it ends", () => {
    const delhi = [day("forms_open", "2026-12-04"), day("forms_close", "2026-12-27"), day("first_list", "2027-01-23"), day("first_queries", "2027-01-24", "2027-02-03"), day("second_list", "2027-02-09")];
    expect(stepsOutOfOrder(delhi)).toBe(false);
    expect(stepsOutOfOrder([...delhi.slice(0, 4), day("second_list", "2027-01-30")])).toBe(true);
    expect(stepsOutOfOrder([day("closing", "2027-03-19"), day("forms_open", "2027-03-20")])).toBe(true);
  });
});

describe("seats", () => {
  it("sends at least a quarter to the Directorate's lottery and leaves the rest open", () => {
    expect([lotterySeats(40), openSeats(40)]).toEqual([10, 30]);
    expect([lotterySeats(35), openSeats(35)]).toEqual([9, 26]);
    expect([lotterySeats(1), openSeats(1)]).toEqual([1, 0]);
  });
});

describe("points", () => {
  it("counts the most a child can get: each criterion's highest points", () => {
    expect(totalPoints([distance([{ label: "Up to 2 km", points: 80, localities: [] }, { label: "2 to 5 km", points: 70, localities: [] }]), sibling, birth])).toBe(100);
    expect(totalPoints([])).toBe(0);
  });

  it("takes localities one per line, each once, whatever their capitals", () => {
    expect(parseLocalities(" Pitampura \n\nshalimar  bagh\nPITAMPURA\r\nRohini Sector 9")).toEqual(["Pitampura", "shalimar bagh", "Rohini Sector 9"]);
  });
});

describe("what the database would refuse", () => {
  it("accepts a sound scheme", () => {
    expect(criteriaProblem([distance([{ label: "Up to 2 km", points: 80, localities: ["Pitampura"] }]), sibling, birth])).toBeNull();
  });

  it("refuses points that aren't whole numbers from 0 to 1,000", () => {
    expect(criteriaProblem([{ ...sibling, points: Number.NaN }])).toBe("points");
    expect(criteriaProblem([{ ...sibling, points: 1001 }])).toBe("points");
    expect(criteriaProblem([{ kind: "birth_order", answer: "choice", choices: { first: 10, second: Number.NaN } }])).toBe("points");
  });

  it("refuses distance without bands, a band without a name, and a locality in two bands", () => {
    expect(criteriaProblem([distance([])])).toBe("bands");
    expect(criteriaProblem([distance([{ label: " ", points: 5, localities: [] }])])).toBe("bandLabel");
    expect(
      criteriaProblem([distance([{ label: "Near", points: 80, localities: ["Rohini"] }, { label: "Far", points: 10, localities: ["rohini"] }])]),
    ).toBe("localityTwice");
  });

  it("refuses a minority school's criterion without its community", () => {
    expect(criteriaProblem([{ kind: "own_community", answer: "yes", points: 40, community: " " }])).toBe("community");
  });
});

describe("set-aside seats (step 13b)", () => {
  // Modern School, Vasant Vihar, Nursery 2026-27: 150 seats, 38 to the lottery,
  // then 30 discretionary, 22 siblings, 22 alumni, 5 staff, 33 general.
  const modern = [
    { kind: "management", seats: 30, fill: "discretion" },
    { kind: "sibling", seats: 22, fill: "lottery" },
    { kind: "alumni", seats: 22, fill: "lottery" },
    { kind: "staff_child", seats: 5, fill: "points" },
  ] as const;

  it("leaves the general seats what the groups don't take of the open seats", () => {
    expect(openSeats(150)).toBe(112);
    expect(generalSeats(150, [...modern])).toBe(33);
    expect(generalSeats(40, [])).toBe(30);
  });

  it("refuses groups that take more than the open seats, a group twice, or a management quota by points", () => {
    expect(groupsProblem(150, [...modern])).toBeNull();
    expect(groupsProblem(40, [{ kind: "sibling", seats: 31, fill: "lottery" }])).toBe("groupsExceed");
    expect(groupsProblem(40, [{ kind: "sibling", seats: 2, fill: "lottery" }, { kind: "sibling", seats: 3, fill: "points" }])).toBe("groupFill");
    expect(groupsProblem(40, [{ kind: "management", seats: 5, fill: "points" }])).toBe("groupFill");
    expect(groupsProblem(40, [{ kind: "alumni", seats: 3, fill: "discretion" }])).toBe("groupFill");
    expect(groupsProblem(40, [{ kind: "alumni", seats: 0, fill: "lottery" }])).toBe("groupSeats");
  });

  it("knows when some seats are filled by points", () => {
    expect(fillsByPoints([{ generalFill: "lottery", groups: [{ kind: "sibling", seats: 2, fill: "lottery" }] }])).toBe(false);
    expect(fillsByPoints([{ generalFill: "lottery", groups: [{ kind: "staff_child", seats: 2, fill: "points" }] }])).toBe(true);
    expect(fillsByPoints([{ generalFill: "points", groups: [] }])).toBe(true);
  });
});

describe("what is still needed before publishing", () => {
  const complete = {
    classes: [{ seats: 40, generalFill: "points" as const, groups: [] }],
    criteria: [distance([{ label: "Up to 2 km", points: 80, localities: ["Pitampura"] }]), sibling],
    steps: [day("forms_open", "2026-12-04"), day("forms_close", "2026-12-27"), day("first_list", "2027-01-23"), day("closing", "2027-03-19")],
  };

  it("is nothing for a complete scheme", () => {
    expect(missingBeforePublishing(complete)).toEqual([]);
  });

  it("asks for no criteria when every seat is filled by lottery", () => {
    expect(missingBeforePublishing({ ...complete, criteria: [], classes: [{ seats: 40, generalFill: "lottery", groups: [] }] })).toEqual([]);
    expect(missingBeforePublishing({ ...complete, criteria: [] })).toEqual(["criteria"]);
  });

  it("names each missing part, in the page's order", () => {
    expect(missingBeforePublishing({ classes: [], criteria: [], steps: [] })).toEqual(["seats", "criteria", "steps"]);
    expect(missingBeforePublishing({ ...complete, criteria: [distance([{ label: "Up to 2 km", points: 80, localities: [] }])] })).toEqual(["localities"]);
    expect(missingBeforePublishing({ ...complete, steps: [...complete.steps, day("second_list", "2027-01-01")] })).toEqual(["order"]);
  });
});
