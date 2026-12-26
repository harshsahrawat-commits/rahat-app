import { describe, expect, it } from "vitest";
import { BUS_TITLES, ahead, byBusName, jobOn, routesOf, staffToChoose, stopsInOrder, type Ahead, type CrewTurn, type Route, type Stop } from "./view";
import { TRANSPORT_WORDS } from "./words";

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

  it("Kavita, whose post title is Marshal, is bus staff like a driver, a conductor and a bus attendant", () => {
    expect([...BUS_TITLES].sort()).toEqual(["bus_attendant", "conductor", "driver", "marshal"]);
    expect(staffToChoose([person("kavita", "Kavita Devi", "marshal")], [], buses, "2026-12-22").map((p) => p.busTitle)).toEqual([true]);
  });
});

describe("which bus runs a route, today and on the days to come", () => {
  const TODAY = "2026-12-22";

  it("Bus 9 runs Bus 4's route from 11 to 15 January, and Bus 4 runs it again from the 16th", () => {
    const got = ahead(
      [
        { from: "2027-01-16", to: null, value: "bus4" },
        { from: "2026-07-01", to: "2027-01-10", value: "bus4" },
        { from: "2027-01-11", to: "2027-01-15", value: "bus9" },
      ],
      TODAY,
    );
    expect(got.now).toEqual({ from: "2026-07-01", to: "2027-01-10", value: "bus4" });
    expect(got.next).toEqual([
      { from: "2027-01-11", to: "2027-01-15", value: "bus9" },
      { from: "2027-01-16", to: null, value: "bus4" },
    ]);
  });

  it("the days no bus runs it are said, in between and at the end", () => {
    const got = ahead(
      [
        { from: "2026-07-01", to: "2027-01-10", value: "bus4" },
        { from: "2027-01-16", to: "2027-03-31", value: "bus4" },
      ],
      TODAY,
    );
    expect(got.next).toEqual([
      { from: "2027-01-11", to: "2027-01-15", value: null },
      { from: "2027-01-16", to: "2027-03-31", value: "bus4" },
      { from: "2027-04-01", to: null, value: null },
    ]);
  });

  it("a route that begins on 4 January has no bus today, and one that never had a bus has none ahead", () => {
    expect(ahead([{ from: "2027-01-04", to: null, value: "bus4" }], TODAY)).toEqual({
      now: { from: TODAY, to: "2027-01-03", value: null },
      next: [{ from: "2027-01-04", to: null, value: "bus4" }],
    });
    expect(ahead([], TODAY)).toEqual({ now: { from: TODAY, to: null, value: null }, next: [] });
  });

  it("a bus still runs the route on its last day, and what is past is left out", () => {
    expect(ahead([{ from: "2026-07-01", to: TODAY, value: "bus4" }], TODAY).now.value).toBe("bus4");
    expect(ahead([{ from: "2026-07-01", to: "2026-12-21", value: "bus4" }], TODAY)).toEqual({ now: { from: TODAY, to: null, value: null }, next: [] });
  });

  it("a bus lists the routes it runs today and those it is to run", () => {
    const route = (id: string, bus: Ahead<string>): Route => ({ id, name: id, stopCount: 2, bus });
    const today = { now: { from: "2026-07-01", to: null, value: "bus4" }, next: [] };
    const later = { now: { from: "2026-07-01", to: "2027-01-10", value: "bus9" }, next: [{ from: "2027-01-11", to: null, value: "bus4" }] };
    const other = { now: { from: "2026-07-01", to: null, value: "bus9" }, next: [] };
    expect(routesOf("bus4", [route("Rohini", today), route("Pitampura", later), route("Dwarka", other)]).map((r) => [r.route.name, r.when.map((s) => s.from)])).toEqual([
      ["Rohini", ["2026-07-01"]],
      ["Pitampura", ["2027-01-11"]],
    ]);
  });

  it("Bus 4, in the workshop from 11 to 15 January, says on its page that it runs the route again from the 16th", () => {
    const bus = ahead([{ from: "2026-07-01", to: "2027-01-10", value: "bus4" }, { from: "2027-01-11", to: "2027-01-15", value: "bus9" }, { from: "2027-01-16", to: null, value: "bus4" }], TODAY);
    const rohini: Route = { id: "rohini", name: "Rohini Sector 21", stopCount: 2, bus };
    const [four] = routesOf("bus4", [rohini]);
    expect(TRANSPORT_WORDS.runs("Bus 4", four!.when, TODAY)).toEqual(["Up to 10 January 2027", "Bus 4 from 16 January 2027"]);
    expect(TRANSPORT_WORDS.runs("Bus 9", routesOf("bus9", [rohini])[0]!.when, TODAY)).toEqual(["Bus 9 from 11 January 2027 to 15 January 2027"]);
    // For good, from before today: nothing to add.
    expect(TRANSPORT_WORDS.runs("Bus 4", [{ from: "2026-07-01", to: null }], TODAY)).toEqual([]);
  });
});

describe("the stops of a route", () => {
  const always = (at: string | null): Ahead<string> => ({ now: { from: "2026-07-01", to: null, value: at }, next: [] });
  const stop = (name: string, toSchool: string | null, toHome: string | null): Stop => ({ id: name, name, times: { to_school: always(toSchool), to_home: always(toHome) } });

  it("come in the order the bus reaches them on the way to school, and a stop used only on the way home comes last", () => {
    const listed = stopsInOrder([
      stop("Temple gate", null, "14:20"),
      stop("Rohini West metro", "07:15", "14:25"),
      stop("Market gate", null, "14:10"),
      stop("Sector 21 market", "07:05", "14:35"),
    ]);
    expect(listed.map((s) => s.name)).toEqual(["Sector 21 market", "Rohini West metro", "Market gate", "Temple gate"]);
  });

  it("a stop that begins in January takes its place by the time it is to have", () => {
    const coming: Stop = {
      id: "new",
      name: "Sector 22 park",
      times: {
        to_school: { now: { from: "2026-12-22", to: "2027-01-03", value: null }, next: [{ from: "2027-01-04", to: null, value: "07:10" }] },
        to_home: always(null),
      },
    };
    expect(stopsInOrder([stop("Rohini West metro", "07:15", null), coming, stop("Sector 21 market", "07:05", null)]).map((s) => s.name)).toEqual([
      "Sector 21 market",
      "Sector 22 park",
      "Rohini West metro",
    ]);
  });
});
