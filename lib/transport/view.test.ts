import { describe, expect, it } from "vitest";
import { PRESET_POST_TITLES } from "@/lib/school/presets";
import { BUS_TITLES, byBusName, jobOn, staffToChoose, type CrewTurn } from "./view";

const RAMESH = "ramesh";
const SURESH = "suresh";
const KAVITA = "kavita";
const names = new Map([
  [RAMESH, "Ramesh Kumar"],
  [SURESH, "Suresh Yadav"],
  [KAVITA, "Kavita Devi"],
]);
const turns: CrewTurn[] = [
  { busId: "bus4", job: "driver", staffId: SURESH, from: "2027-01-11", to: null },
  { busId: "bus4", job: "driver", staffId: RAMESH, from: "2026-12-01", to: "2027-01-10" },
  { busId: "bus4", job: "marshal", staffId: KAVITA, from: "2026-12-01", to: null },
];

describe("a bus's driver and marshal on its page", () => {
  it("check 1: Ramesh is Bus 4's driver up to 10 January, and Suresh from the 11th", () => {
    const before = jobOn(turns, names, "bus4", "driver", "2027-01-10");
    expect(before.now).toMatchObject({ name: "Ramesh Kumar", to: "2027-01-10" });
    expect(before.next).toMatchObject([{ name: "Suresh Yadav", from: "2027-01-11" }]);
    const after = jobOn(turns, names, "bus4", "driver", "2027-01-11");
    expect(after.now).toMatchObject({ name: "Suresh Yadav", to: null });
    expect(after.next).toEqual([]);
  });

  it("Kavita (marshal) is shown as Bus 4's marshal and never as its driver", () => {
    expect(jobOn(turns, names, "bus4", "marshal", "2026-12-22").now?.name).toBe("Kavita Devi");
    expect(jobOn(turns, names, "bus4", "driver", "2026-12-22").now?.name).toBe("Ramesh Kumar");
    expect(jobOn(turns, names, "bus7", "marshal", "2026-12-22")).toEqual({ now: null, next: [] });
  });

  it("while Suresh drives Bus 4 for a week, the page says Ramesh has it again from the day after", () => {
    const week: CrewTurn[] = [
      { busId: "bus4", job: "driver", staffId: RAMESH, from: "2026-12-01", to: "2027-01-10" },
      { busId: "bus4", job: "driver", staffId: SURESH, from: "2027-01-11", to: "2027-01-15" },
      { busId: "bus4", job: "driver", staffId: RAMESH, from: "2027-01-16", to: null },
    ];
    const view = jobOn(week, names, "bus4", "driver", "2027-01-12");
    expect(view.now).toMatchObject({ name: "Suresh Yadav", to: "2027-01-15" });
    expect(view.next).toMatchObject([{ name: "Ramesh Kumar", from: "2027-01-16", to: null }]);
  });

  it("the day after a driver's last day the bus has no driver, until the next one starts", () => {
    const gap: CrewTurn[] = [
      { busId: "bus4", job: "driver", staffId: RAMESH, from: "2026-12-01", to: "2027-01-08" },
      { busId: "bus4", job: "driver", staffId: SURESH, from: "2027-01-11", to: null },
    ];
    const view = jobOn(gap, names, "bus4", "driver", "2027-01-09");
    expect(view.now).toBeNull();
    expect(view.next.map((t) => t.name)).toEqual(["Suresh Yadav"]);
  });
});

describe("the buses", () => {
  it("are listed as people number them: Bus 4 before Bus 10", () => {
    expect([{ name: "Bus 10" }, { name: "bus 7" }, { name: "Bus 4" }].sort(byBusName).map((b) => b.name)).toEqual(["Bus 4", "bus 7", "Bus 10"]);
  });
});

describe("the people to choose a driver or marshal from", () => {
  const person = (id: string, full_name: string | null, key: string | null, left_on: string | null = null) => ({
    id,
    full_name,
    left_on,
    staff_designations: key ? { name: key === "driver" ? "Driver" : "TGT", built_in_key: key } : null,
  });
  const buses = [{ id: "bus4", name: "Bus 4" }];

  it("those with a bus title are marked, and each says the bus they are on", () => {
    const listed = staffToChoose([person(SURESH, "Suresh Yadav", "driver"), person(RAMESH, "Ramesh Kumar", "driver"), person("rao", "Ms Rao", "tgt")], turns, buses, "2026-12-22");
    expect(listed.map((p) => [p.name, p.busTitle, p.onBus])).toEqual([
      ["Ms Rao", false, null],
      ["Ramesh Kumar", true, "Bus 4"],
      ["Suresh Yadav", true, "Bus 4"],
    ]);
  });

  it("whoever has left the school is not offered, and is still offered on their last day", () => {
    const rows = [person(RAMESH, "Ramesh Kumar", "driver", "2026-12-21"), person(SURESH, "Suresh Yadav", "driver", "2026-12-22"), person("x", " ", "driver")];
    expect(staffToChoose(rows, [], buses, "2026-12-22").map((p) => p.name)).toEqual(["Suresh Yadav"]);
  });

  it("the bus titles are ones Rahat ships", () => {
    for (const key of BUS_TITLES) expect(PRESET_POST_TITLES.map((d) => d.key), key).toContain(key);
  });
});
