import { describe, expect, it } from "vitest";
import { toRideChanges, type RideChangeRow } from "@/lib/transport/ride-changes";
import { BUS_CHANGE_COPY, familyBusItems, namesToRead, staffBusItems } from "./bus-change-item";

const AARAV = { id: "aarav", fullName: "Aarav Sharma" };
const NAMES = new Map([
  ["aarav", "Aarav Sharma"],
  ["diya", "Diya Mehta"],
  ["kabir", "Kabir Rao"],
  ["riya", "Riya Singh"],
]);
const FRIDAY = "2027-01-08T04:30:00.123456+00:00";
const ROAD = "The road to Sector 21 is dug up";

/** Check 11's change: from Monday 11 to Friday 15 January the stop is at 6:55 in place of 7:05. */
const row = (over: Partial<RideChangeRow> = {}): RideChangeRow => ({
  student_id: "aarav",
  changed_at: FRIDAY,
  reason: ROAD,
  trip: "to_school",
  valid_from: "2027-01-11",
  valid_to: "2027-01-15",
  was_bus: "Bus 4",
  was_stop: "Sector 21 market",
  was_at: "07:05:00",
  bus: "Bus 4",
  stop: "Sector 21 market",
  at: "06:55:00",
  ...over,
});
const THE_CHANGE = ["To school, 11 January 2027 to 15 January 2027: Bus 4, Sector 21 market at 6:55 am instead of 7:05 am", `Reason: ${ROAD}`];

describe("check 12: Aarav's mother, Mrs Sharma (Class teacher), the principal and Mr Khan (Transport in-charge) read a change once", () => {
  it("his mother reads the days, the time before and after and the reason, and opens his bus", () => {
    expect(familyBusItems(AARAV, toRideChanges([row()]))).toEqual([
      {
        key: `bus-change:aarav:${Date.parse(FRIDAY)}`,
        what: "Change to Aarav Sharma's school bus",
        detail: null,
        lines: THE_CHANGE,
        arrivedAt: FRIDAY,
        href: "/parent/children/aarav#bus",
        action: BUS_CHANGE_COPY.seeBus,
      },
    ]);
  });

  it("the school reads the same words, and opens his page", () => {
    expect(staffBusItems("dev", toRideChanges([row()]), NAMES)).toEqual([
      {
        key: `bus-change:aarav:${Date.parse(FRIDAY)}`,
        what: "Change to Aarav Sharma's school bus",
        detail: null,
        lines: THE_CHANGE,
        arrivedAt: FRIDAY,
        href: "/dev/students/aarav#bus",
        action: BUS_CHANGE_COPY.seeBus,
      },
    ]);
  });

  it("a change to both journeys is still one item, each journey on its own line, and one without a reason says none", () => {
    const items = familyBusItems(AARAV, toRideChanges([row({ reason: null }), row({ reason: null, trip: "to_home", was_at: "14:35:00", at: "14:25:00" })]));
    expect(items.map((i) => i.lines)).toEqual([
      [
        "To school, 11 January 2027 to 15 January 2027: Bus 4, Sector 21 market at 6:55 am instead of 7:05 am",
        "To home, 11 January 2027 to 15 January 2027: Bus 4, Sector 21 market at 2:25 pm instead of 2:35 pm",
      ],
    ]);
  });

  it("a family never reads another child's change, though the function answers a mother who is also the principal with every child's", () => {
    expect(familyBusItems(AARAV, toRideChanges([row({ student_id: "diya" })]))).toEqual([]);
  });

  it("a family whose bus, stop and time stay the same hears nothing", () => {
    expect(familyBusItems(AARAV, [])).toEqual([]);
    expect(staffBusItems("dev", [], NAMES)).toEqual([]);
  });
});

describe("a day on which many children's buses changed is one item for the school, not one for each child", () => {
  const step = (...children: string[]) => toRideChanges(children.map((student_id) => row({ student_id })));

  it("names up to three children, and counts more", () => {
    expect(staffBusItems("dev", step("aarav", "diya"), NAMES).map((i) => i.what)).toEqual(["School bus changes for Aarav Sharma and Diya Mehta"]);
    expect(staffBusItems("dev", step("aarav", "diya", "kabir"), NAMES).map((i) => i.what)).toEqual(["School bus changes for Aarav Sharma, Diya Mehta and Kabir Rao"]);
    expect(staffBusItems("dev", step("aarav", "diya", "kabir", "riya"), NAMES).map((i) => i.what)).toEqual(["School bus changes for 4 children"]);
  });

  it("opens that day's bus changes, and says the reason they share", () => {
    expect(staffBusItems("dev", step("aarav", "diya"), NAMES)[0]).toMatchObject({
      detail: `Reason: ${ROAD}`,
      href: "/dev/bus-changes?on=2027-01-08",
      action: BUS_CHANGE_COPY.seeChanges,
    });
    expect(staffBusItems("dev", [...step("aarav"), ...toRideChanges([row({ student_id: "diya", reason: null })])], NAMES)[0]!.detail).toBeNull();
  });

  it("the day is India's: a change saved at 11 at night on the 8th and one at 1 in the morning on the 9th are two days", () => {
    const late = row({ changed_at: "2027-01-08T17:30:00+00:00" });
    const early = row({ student_id: "diya", changed_at: "2027-01-08T19:30:00+00:00" });
    expect(staffBusItems("dev", toRideChanges([early, late]), NAMES).map((i) => i.what)).toEqual(["Change to Diya Mehta's school bus", "Change to Aarav Sharma's school bus"]);
  });

  it("a day the person cleared comes back when more changes are saved later that day", () => {
    const morning = step("aarav", "diya");
    const evening = toRideChanges([row({ student_id: "kabir", changed_at: "2027-01-08T11:30:00+00:00" })]);
    const [before] = staffBusItems("dev", morning, NAMES);
    const [after] = staffBusItems("dev", [...evening, ...morning], NAMES);
    expect(after!.key).not.toBe(before!.key);
    expect(after!.arrivedAt).toBe("2027-01-08T11:30:00+00:00");
  });

  it("two changes to one child on a day are one item that opens the day", () => {
    const again = toRideChanges([row({ changed_at: "2027-01-08T11:30:00+00:00", reason: null }), row()]);
    expect(staffBusItems("dev", again, NAMES).map((i) => [i.what, i.href])).toEqual([["School bus changes for Aarav Sharma", "/dev/bus-changes?on=2027-01-08"]]);
  });

  it("asks only for the names it will say", () => {
    expect(namesToRead(step("aarav", "diya", "kabir"))).toEqual(["aarav", "diya", "kabir"]);
    expect(namesToRead(step("aarav", "diya", "kabir", "riya"))).toEqual([]);
  });
});
