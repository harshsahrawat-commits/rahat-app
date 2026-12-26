import { describe, expect, it } from "vitest";
import { placesToMove, ridersOf, ridersOn, rideAt, seatsLeft, stopsForTrip, stopsOf, type Place, type RouteWithStops } from "./riders";
import type { Ahead, Stop } from "./view";

const TODAY = "2026-12-22";
const AARAV = "aarav";
const DIYA = "diya";
const KABIR = "kabir";
const names = new Map([AARAV, DIYA, KABIR].map((id) => [id, { name: id }]));
const place = (studentId: string, stopId: string, trip: Place["trip"], from: string, to: string | null = null): Place => ({ studentId, stopId, trip, from, to });
const always = <V,>(value: V): Ahead<V> => ({ now: { from: "2026-07-01", to: null, value }, next: [] });
const never: Ahead<string> = { now: { from: TODAY, to: null, value: null }, next: [] };

/** Bus 4 runs Rohini Sector 21 up to 10 January, Bus 9 from the 11th to the 15th, then Bus 4 again. */
const rohini: RouteWithStops = {
  route: {
    id: "rohini",
    name: "Rohini Sector 21",
    stopCount: 2,
    bus: {
      now: { from: "2026-07-01", to: "2027-01-10", value: "bus4" },
      next: [
        { from: "2027-01-11", to: "2027-01-15", value: "bus9" },
        { from: "2027-01-16", to: null, value: "bus4" },
      ],
    },
  },
  stops: [
    { id: "market", name: "Sector 21 market", times: { to_school: always("07:05"), to_home: always("14:35") } },
    { id: "metro", name: "Rohini West metro", times: { to_school: always("07:15"), to_home: never } },
  ],
};

describe("a child's stops, today and as planned", () => {
  it("check 2: Aarav is on no bus up to 3 January, and boards at Sector 21 market from the 4th, both ways", () => {
    const places = [place(AARAV, "market", "to_school", "2027-01-04"), place(AARAV, "market", "to_home", "2027-01-04")];
    const stops = stopsOf(places, AARAV, TODAY);
    expect(stops.to_school).toEqual({ now: { from: TODAY, to: "2027-01-03", value: null }, next: [{ from: "2027-01-04", to: null, value: "market" }] });
    expect(stops.to_home.next).toMatchObject([{ from: "2027-01-04", value: "market" }]);
    expect(stopsOf(places, AARAV, "2027-01-04").to_school.now.value).toBe("market");
  });

  it("check 3: a child may ride one bus to school and another home", () => {
    const stops = stopsOf([place(DIYA, "market", "to_school", "2026-07-01"), place(DIYA, "tower", "to_home", "2026-07-01")], DIYA, TODAY);
    expect([stops.to_school.now.value, stops.to_home.now.value]).toEqual(["market", "tower"]);
  });

  it("a ride says the stop, the time, the route and the bus of that day", () => {
    expect(rideAt([rohini], "market", "to_school", TODAY)).toEqual({ stop: "Sector 21 market", at: "07:05", routeId: "rohini", route: "Rohini Sector 21", busId: "bus4" });
    expect(rideAt([rohini], "market", "to_school", "2027-01-11")?.busId).toBe("bus9");
    expect(rideAt([rohini], "gone", "to_school", TODAY)).toBeNull();
  });

  it("a child is only offered stops the bus is at on that journey", () => {
    expect(stopsForTrip([rohini], "to_school")[0]!.stops.map((s) => s.name)).toEqual(["Sector 21 market", "Rohini West metro"]);
    expect(stopsForTrip([rohini], "to_home")[0]!.stops.map((s) => s.name)).toEqual(["Sector 21 market"]);
    expect(stopsForTrip([{ ...rohini, stops: [] }], "to_school")).toEqual([]);
  });
});

describe("the printed Bus list", () => {
  it("holds the children who ride on its day alone, in the order the bus meets them, whoever rides one way only among them", () => {
    const places = [
      place(KABIR, "metro", "to_school", "2026-07-01", "2027-01-08"),
      place(DIYA, "market", "to_home", "2026-07-01"),
      place(AARAV, "market", "to_school", "2027-01-04"),
    ];
    const on = (day: string) => ridersOn(places, rohini.stops, names, day).map((r) => r.id);
    // Aarav joins on 4 January, and 8 January is Kabir's last day.
    expect(on(TODAY)).toEqual([KABIR, DIYA]);
    expect(on("2027-01-03")).toEqual([KABIR, DIYA]);
    expect(on("2027-01-04")).toEqual([AARAV, KABIR, DIYA]);
    expect(on("2027-01-08")).toEqual([AARAV, KABIR, DIYA]);
    expect(on("2027-01-09")).toEqual([AARAV, DIYA]);
  });

  it("says a child's stop of that day, when they are at another stop for some days", () => {
    const places = [
      place(AARAV, "market", "to_school", "2026-07-01", "2027-01-10"),
      place(AARAV, "metro", "to_school", "2027-01-11", "2027-01-15"),
      place(AARAV, "market", "to_school", "2027-01-16"),
    ];
    const stopOn = (day: string) => ridersOn(places, rohini.stops, names, day)[0]!.stops.to_school.now.value;
    expect(["2027-01-10", "2027-01-11", "2027-01-15", "2027-01-16"].map(stopOn)).toEqual(["market", "metro", "metro", "market"]);
  });

  it("puts the metro's children first from 11 to 15 January, when the bus is at the market only at 7:25", () => {
    const market: Stop = {
      ...rohini.stops[0]!,
      times: {
        to_school: {
          now: { from: "2026-07-01", to: "2027-01-10", value: "07:05" },
          next: [{ from: "2027-01-11", to: "2027-01-15", value: "07:25" }, { from: "2027-01-16", to: null, value: "07:05" }],
        },
        to_home: always("14:35"),
      },
    };
    const places = [place(AARAV, "market", "to_school", "2026-07-01"), place(DIYA, "metro", "to_school", "2026-07-01")];
    const on = (day: string) => ridersOn(places, [market, rohini.stops[1]!], names, day).map((r) => r.id);
    expect(["2027-01-10", "2027-01-11", "2027-01-15", "2027-01-16"].map(on)).toEqual([[AARAV, DIYA], [DIYA, AARAV], [DIYA, AARAV], [AARAV, DIYA]]);
  });

  it("puts the metro's children first from 11 to 15 January for the two stops of the way home alone, when the bus reaches the market only at 2:55 pm", () => {
    const market: Stop = {
      ...rohini.stops[0]!,
      times: {
        to_school: never,
        to_home: {
          now: { from: "2026-07-01", to: "2027-01-10", value: "14:35" },
          next: [{ from: "2027-01-11", to: "2027-01-15", value: "14:55" }, { from: "2027-01-16", to: null, value: "14:35" }],
        },
      },
    };
    const metro: Stop = { ...rohini.stops[1]!, times: { to_school: never, to_home: always("14:45") } };
    const places = [place(AARAV, "market", "to_home", "2026-07-01"), place(DIYA, "metro", "to_home", "2026-07-01")];
    const on = (day: string) => ridersOn(places, [market, metro], names, day).map((r) => r.id);
    expect(["2027-01-10", "2027-01-11", "2027-01-15", "2027-01-16"].map(on)).toEqual([[AARAV, DIYA], [DIYA, AARAV], [DIYA, AARAV], [AARAV, DIYA]]);
  });

  it("puts a stop with no time on the way to school that day after the ones the bus is at", () => {
    const market: Stop = { ...rohini.stops[0]!, times: { to_school: { now: { from: "2026-07-01", to: "2027-01-10", value: "07:05" }, next: [{ from: "2027-01-11", to: null, value: null }] }, to_home: always("14:35") } };
    const places = [place(AARAV, "market", "to_home", "2026-07-01"), place(DIYA, "metro", "to_school", "2026-07-01")];
    // On the way home Aarav gets off at the market, where the bus does not stop in the morning from the 11th.
    expect(ridersOn(places, [market, rohini.stops[1]!], names, "2027-01-11").map((r) => r.id)).toEqual([DIYA, AARAV]);
  });
});

describe("the children of a route", () => {
  it("come in the order the bus meets them: by stop, then by name, with one who joins later among them", () => {
    const places = [
      place(KABIR, "metro", "to_school", "2026-07-01"),
      place(DIYA, "market", "to_school", "2026-07-01"),
      place(DIYA, "market", "to_home", "2026-07-01"),
      place(AARAV, "market", "to_school", "2027-01-04"),
      place(AARAV, "market", "to_home", "2027-01-04"),
    ];
    const riders = ridersOf(places, rohini.stops, names, TODAY);
    expect(riders.map((r) => r.id)).toEqual([AARAV, DIYA, KABIR]);
    expect(riders.find((r) => r.id === KABIR)!.stops.to_home.now.value).toBeNull();
  });

  it("who board at one stop come by where they get off, before their names are looked at", () => {
    const places = [
      place(AARAV, "market", "to_school", "2026-07-01"),
      place(AARAV, "metro", "to_home", "2026-07-01"),
      place(DIYA, "market", "to_school", "2026-07-01"),
      place(DIYA, "market", "to_home", "2026-07-01"),
    ];
    expect(ridersOf(places, rohini.stops, names, TODAY).map((r) => r.id)).toEqual([DIYA, AARAV]);
  });

  it("leave out one whose days on the route are over", () => {
    expect(ridersOf([place(KABIR, "metro", "to_school", "2026-07-01", "2026-12-21")], rohini.stops, names, TODAY)).toEqual([]);
    expect(ridersOf([place(KABIR, "metro", "to_school", "2026-07-01", TODAY)], rohini.stops, names, TODAY)).toHaveLength(1);
  });
});

describe("the seats left on a route", () => {
  const seats = new Map([
    ["bus4", 2],
    ["bus9", 1],
  ]);

  it("check 4: one of two leaves the bus on 5 January, so a seat is free from the 6th; each journey is counted on its own", () => {
    const places = [place(AARAV, "market", "to_school", "2026-07-01"), place(DIYA, "market", "to_school", "2026-07-01", "2027-01-05")];
    const bus = always("bus4");
    expect(seatsLeft(bus, seats, places, "to_school", TODAY)).toEqual({
      now: { from: TODAY, to: "2027-01-05", value: 0 },
      next: [{ from: "2027-01-06", to: null, value: 1 }],
    });
    expect(seatsLeft(bus, seats, places, "to_home", TODAY)).toEqual({ now: { from: TODAY, to: null, value: 2 }, next: [] });
  });

  it("the days Bus 9 runs the route are counted with Bus 9's seats, and a child to come takes a seat from the first day", () => {
    const places = [place(AARAV, "market", "to_school", "2026-07-01"), place(DIYA, "market", "to_school", "2027-01-20")];
    const left = seatsLeft(rohini.route.bus, seats, places, "to_school", TODAY);
    expect([left.now, ...left.next].map((s) => [s.from, s.value])).toEqual([
      [TODAY, 1],
      ["2027-01-11", 0],
      ["2027-01-16", 1],
      ["2027-01-20", 0],
    ]);
  });

  it("a day with no bus has no seats to count", () => {
    expect(seatsLeft(never, seats, [], "to_school", TODAY).now.value).toBeNull();
  });
});

describe("the children ticked on a route, and what Move saves for each", () => {
  const FROM = "2027-01-11";
  const BOTH_TO_METRO = [{ stop: "metro", trips: ["to_school", "to_home"] as Place["trip"][] }];
  const ON_ROUTE = [
    place(AARAV, "market", "to_school", "2026-07-01"),
    place(AARAV, "market", "to_home", "2026-07-01"),
    // Kabir rides this route only to school; his way home is on another route, so it is not among this route's places.
    place(KABIR, "market", "to_school", "2026-07-01"),
  ];

  it("a journey a child doesn't ride on the route stays as it is, so nobody is given a ride they never had", () => {
    expect(placesToMove([AARAV, KABIR], BOTH_TO_METRO, ON_ROUTE, FROM, null)).toEqual([
      { student: AARAV, stop: "metro", trips: ["to_school", "to_home"] },
      { student: KABIR, stop: "metro", trips: ["to_school"] },
    ]);
  });

  it("a child with neither chosen journey on the route can't be moved, and then nobody is", () => {
    expect(placesToMove([AARAV, KABIR], [{ stop: "metro", trips: ["to_home"] }], ON_ROUTE, FROM, null)).toBeNull();
    expect(placesToMove([AARAV, DIYA], BOTH_TO_METRO, ON_ROUTE, FROM, null)).toBeNull();
  });

  it("a child who is to leave the bus on 14 January can be moved up to that day, and not for good or past it", () => {
    const leaving = [place(DIYA, "market", "to_school", "2026-07-01", "2027-01-14")];
    const metro = [{ stop: "metro", trips: ["to_school"] as Place["trip"][] }];
    expect(placesToMove([DIYA], metro, leaving, FROM, "2027-01-14")).toEqual([{ student: DIYA, stop: "metro", trips: ["to_school"] }]);
    expect(placesToMove([DIYA], metro, leaving, FROM, "2027-01-15")).toBeNull();
    expect(placesToMove([DIYA], metro, leaving, FROM, null)).toBeNull();
  });

  it("a child who joins on 12 January can be moved from that day, and not from the day before", () => {
    const joining = [place(DIYA, "market", "to_school", "2027-01-12")];
    const metro = [{ stop: "metro", trips: ["to_school"] as Place["trip"][] }];
    expect(placesToMove([DIYA], metro, joining, "2027-01-12", null)).toHaveLength(1);
    expect(placesToMove([DIYA], metro, joining, FROM, null)).toBeNull();
  });

  it("a child on another stop of the same route for some of the days rides it on all of them, and moves", () => {
    const twoStops = [
      place(DIYA, "market", "to_school", "2026-07-01", "2027-01-12"),
      place(DIYA, "metro", "to_school", "2027-01-13", "2027-01-13"),
      place(DIYA, "market", "to_school", "2027-01-14"),
    ];
    expect(placesToMove([DIYA], [{ stop: "metro", trips: ["to_school"] }], twoStops, FROM, null)).toHaveLength(1);
  });
});
