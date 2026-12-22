import { describe, expect, it } from "vitest";
import { testLimit } from "@/lib/test-time";
import type { Place, RouteWithStops } from "./riders";
import { type Here, type Sheets, readBusSheet, sheetTime, stillFree } from "./upload";
import { UPLOAD_WORDS } from "./upload-words";
import { ahead } from "./view";

/**
 * Check 19 of the transport plan (22 December 2026): a school joins with a
 * sheet of 12 buses, 12 drivers, 12 marshals, its routes and 480 children's
 * stops. After the load Mr Khan (Transport in-charge) sees the same buses,
 * stops and children as on the sheet, and every line Rahat could not place (a
 * child it cannot find, a bus with more children than seats) is listed for
 * him, none guessed.
 */

const TODAY = "2026-12-22";
const why = UPLOAD_WORDS.why;

const BUSES = ["Bus", "Number plate", "Seats", "Driver", "Marshal"];
const STOPS = ["Route", "Bus", "Stop", "Pick-up", "Drop"];
const CHILDREN = ["Admission number", "Child", "Section", "Route", "Pick-up stop", "Drop stop"];

const RAMESH = { id: "ramesh", name: "Ramesh Kumar", email: null };
const KAVITA = { id: "kavita", name: "Kavita Devi", email: "kavita@school.test" };
const SURESH = { id: "suresh", name: "Suresh Yadav", email: "suresh@school.test" };
const AARAV = { id: "aarav", name: "Aarav Sharma", admissionNo: "1042", section: "6-B" };
const DIYA = { id: "diya", name: "Diya Nair", admissionNo: "1050", section: "1-A" };
const KABIR = { id: "kabir", name: "Kabir Khan", admissionNo: "1061", section: "6-B" };

/** A school with its staff and children in Rahat and no bus yet. */
const joining: Here = { buses: [], turns: [], staff: [RAMESH, KAVITA, SURESH], routes: [], places: [], children: [AARAV, DIYA, KABIR] };

const always = <V>(value: V) => ahead([{ from: "2026-04-01", to: null, value }], TODAY);
const never = ahead<string>([], TODAY);
const ROHINI: RouteWithStops = {
  route: { id: "rohini", name: "Rohini Sector 21", stopCount: 2, bus: always("bus-4") },
  stops: [
    { id: "market", name: "Sector 21 market", times: { to_school: always("07:05"), to_home: always("14:35") } },
    { id: "temple", name: "Shiv temple", times: { to_school: always("07:10"), to_home: never } },
  ],
};
/** The same school once Bus 4 is in Rahat, driven by Ramesh, with Aarav on it both ways. */
const running: Here = {
  ...joining,
  buses: [{ id: "bus-4", name: "Bus 4", numberPlate: "DL 1P C 4321", seats: 40 }],
  turns: [{ busId: "bus-4", job: "driver", staffId: "ramesh", from: "2026-04-01", to: null }],
  routes: [ROHINI],
  places: (["to_school", "to_home"] as const).map((trip): Place => ({ studentId: "aarav", stopId: "market", trip, from: "2026-04-01", to: null })),
};

const file = (sheets: { buses?: string[][]; stops?: string[][]; children?: string[][] }): Sheets => ({
  ...(sheets.buses ? { buses: [BUSES, ...sheets.buses] } : {}),
  ...(sheets.stops ? { stops: [STOPS, ...sheets.stops] } : {}),
  ...(sheets.children ? { children: [CHILDREN, ...sheets.children] } : {}),
});

function read(sheets: Sheets, here: Here = joining) {
  const got = readBusSheet(sheets, here, TODAY);
  if (!got.ok) throw new Error(got.error);
  return got.upload;
}
const left = (sheets: Sheets, here?: Here) => read(sheets, here).left.map((l) => [l.sheet, l.row, l.words]);

const BUS_4 = ["Bus 4", "DL 1P C 4321", "40", "Ramesh Kumar", "Kavita Devi"];
const MARKET = ["Rohini Sector 21", "Bus 4", "Sector 21 market", "7:05 am", "2:35 pm"];
const AARAVS = ["1042", "Aarav Sharma", "6-B", "Rohini Sector 21", "Sector 21 market", "Sector 21 market"];

describe("check 19: a new school's present buses come in from its own sheet", () => {
  it("12 buses, 12 drivers, 12 marshals, 12 routes and 480 children's stops are all taken as the sheet has them", { timeout: testLimit(20_000) }, () => {
    const n = Array.from({ length: 12 }, (_, i) => i + 1);
    const pupils = Array.from({ length: 480 }, (_, i) => ({ id: `child-${i}`, name: `Child ${i}`, admissionNo: String(2000 + i), section: "4-A" }));
    const here: Here = {
      ...joining,
      staff: n.flatMap((b) => [
        { id: `driver-${b}`, name: `Driver ${b}`, email: null },
        { id: `marshal-${b}`, name: `Marshal ${b}`, email: null },
      ]),
      children: pupils,
    };
    const got = read(
      file({
        buses: n.map((b) => [`Bus ${b}`, `DL 1P C ${4300 + b}`, "40", `Driver ${b}`, `Marshal ${b}`]),
        stops: n.flatMap((b) => [1, 2, 3, 4].map((s) => [`Route ${b}`, `Bus ${b}`, `Stop ${s}`, `7:0${s} am`, `2:3${s} pm`])),
        children: pupils.map((p, i) => [p.admissionNo, p.name, "4-A", `Route ${(i % 12) + 1}`, `Stop ${(i % 4) + 1}`, `Stop ${(i % 4) + 1}`]),
      }),
      here,
    );
    expect(got.left).toEqual([]);
    expect([got.buses.length, got.crew.length, got.routes.length, got.stops.length, got.children.length]).toEqual([12, 24, 12, 48, 480]);
    expect(got.buses[3]).toMatchObject({ name: "Bus 4", plate: "DL 1P C 4304", seats: 40 });
    expect(got.crew.filter((c) => c.bus === got.buses[3]!.ref).map((c) => [c.job, c.staffId])).toEqual([["driver", "driver-4"], ["marshal", "marshal-4"]]);
    expect(got.routes[3]).toMatchObject({ name: "Route 4", bus: got.buses[3]!.ref });
    const stop = got.stops.find((s) => s.route === got.routes[3]!.ref && s.name === "Stop 2")!;
    expect(stop.times).toEqual({ to_school: "07:02", to_home: "14:32" });
    // Child 3 rides Route 4 and boards at Stop 4.
    expect(got.children[3]).toMatchObject({ student: "child-3", places: [{ stop: got.stops.find((s) => s.route === got.routes[3]!.ref && s.name === "Stop 4")!.ref, trips: ["to_school", "to_home"] }] });
  });

  it("a child Rahat cannot find is listed with the line's number, and the other children are still taken", () => {
    const got = read(file({ buses: [BUS_4], stops: [MARKET], children: [AARAVS, ["9999", "Riya Sen", "6-B", ...AARAVS.slice(3)]] }));
    expect(got.children.map((c) => c.student)).toEqual(["aarav"]);
    expect(got.left).toEqual([{ sheet: "children", row: 3, words: "No child in a Section today has the admission number 9999." }]);
  });

  it("a bus with more children than seats is listed, and Rahat does not choose who stays off it", () => {
    const small = ["Bus 4", "", "1", "", ""];
    const got = read(file({ buses: [small], stops: [MARKET], children: [AARAVS, ["1050", "Diya Nair", "1-A", ...AARAVS.slice(3)]] }));
    expect(got.children).toEqual([]);
    expect(got.stops).toHaveLength(1);
    expect(got.left.map((l) => l.words)).toEqual([
      "2 children on the route Rohini Sector 21 on the way to school, and Bus 4 has 1 seat. Rahat does not choose who stays off, so none of the sheet's children on this route is put on it.",
      "2 children on the route Rohini Sector 21 on the way home, and Bus 4 has 1 seat. Rahat does not choose who stays off, so none of the sheet's children on this route is put on it.",
    ]);
  });

  it("the children already on the bus are counted with the sheet's, on every day to come", () => {
    const here = { ...running, buses: [{ ...running.buses[0]!, seats: 2 }] };
    const one = [["1050", "", "", ...AARAVS.slice(3)]];
    expect(read(file({ children: one }), here).children.map((c) => c.student)).toEqual(["diya"]);
    const both = [...one, ["1061", "", "", ...AARAVS.slice(3)]];
    expect(left(file({ children: both }), here)[0]).toEqual(["children", null, why.tooMany("Rohini Sector 21", "to_school", 2, "Bus 4", 1, true)]);
    // A smaller bus runs the route for a week in January: that week counts too.
    const january: Here = {
      ...here,
      buses: [{ ...running.buses[0]!, seats: 40 }, { id: "van", name: "Van", numberPlate: null, seats: 1 }],
      routes: [{ ...ROHINI, route: { ...ROHINI.route, bus: ahead([{ from: "2026-04-01", to: "2027-01-10", value: "bus-4" }, { from: "2027-01-11", to: "2027-01-15", value: "van" }, { from: "2027-01-16", to: null, value: "bus-4" }], TODAY) } }],
    };
    expect(read(file({ children: one }), january).children).toEqual([]);
  });

  it("uploading the same sheet again adds nothing twice", () => {
    const got = read(file({ buses: [["bus 4", "dl 1p c 4321", "40", "Ramesh Kumar", ""]], stops: [MARKET], children: [AARAVS] }), running);
    expect([got.buses, got.crew, got.routes, got.stops, got.children, got.left]).toEqual([[], [], [], [], [], []]);
    expect(got.already).toBe(3);
  });

  it("the corrected line of a sheet uploaded again is added beside what is there", () => {
    const got = read(file({ stops: [MARKET, ["Rohini Sector 21", "Bus 4", "Metro gate", "7:20 am", ""]], children: [AARAVS, ["1050", "Diya Nair", "1-A", "Rohini Sector 21", "Metro gate", "Sector 21 market"]] }), running);
    expect(got.left).toEqual([]);
    expect(got.routes).toEqual([]);
    expect(got.stops).toMatchObject([{ route: "rohini", name: "Metro gate", times: { to_school: "07:20", to_home: null } }]);
    expect(got.children).toMatchObject([{ student: "diya", places: [{ stop: got.stops[0]!.ref, trips: ["to_school"] }, { stop: "market", trips: ["to_home"] }] }]);
  });
});

describe("a line that says something else than Rahat is listed, and Rahat stays as it is", () => {
  it("a route the sheet gives another bus than Rahat has takes none of the sheet's new stops and children, so no family reads the wrong bus", () => {
    const sheets = (bus: string) =>
      file({
        buses: [["Bus 9", "", "30", "", ""]],
        stops: [["Rohini Sector 21", bus, "Metro gate", "7:20 am", ""], ["Rohini Sector 21", "", "Sector 21 market", "7:05 am", "2:35 pm"]],
        children: [["1050", "", "", "Rohini Sector 21", "Metro gate", ""], ["1061", "", "", "Rohini Sector 21", "Sector 21 market", ""]],
      });
    const got = read(sheets("Bus 9"), running);
    const reason = why.routeDiffers("Rohini Sector 21", "Bus 4");
    expect([got.stops, got.children]).toEqual([[], []]);
    expect(got.left.map((l) => [l.sheet, l.row, l.words])).toEqual([["stops", 2, reason], ["stops", 3, reason], ["children", 2, reason], ["children", 3, reason]]);
    const same = read(sheets("Bus 4"), running);
    expect([same.left, same.stops.length, same.children.length]).toEqual([[], 1, 2]);
  });

  it("a bus with other seats, a stop with another time, a route with another bus and a child with another stop", () => {
    const sheets = file({
      buses: [["Bus 4", "", "48", "", ""], ["Bus 9", "", "30", "", ""]],
      stops: [["Rohini Sector 21", "Bus 9", "Sector 21 market", "6:55 am", "2:35 pm"]],
      children: [["1042", "Aarav Sharma", "6-B", "Rohini Sector 21", "Shiv temple", ""]],
    });
    const got = read(sheets, running);
    expect(got.buses.map((b) => b.name)).toEqual(["Bus 9"]);
    expect([got.routes, got.stops, got.children]).toEqual([[], [], []]);
    expect(got.left.map((l) => [l.sheet, l.row, l.words])).toEqual([
      ["buses", 2, why.busDiffers("Bus 4", 40, "DL 1P C 4321")],
      ["stops", 2, why.routeDiffers("Rohini Sector 21", "Bus 4")],
      ["children", 2, why.routeDiffers("Rohini Sector 21", "Bus 4")],
    ]);
    const rightBus = file({ stops: [["Rohini Sector 21", "Bus 4", "Sector 21 market", "6:55 am", "2:35 pm"]], children: [["1042", "Aarav Sharma", "6-B", "Rohini Sector 21", "Shiv temple", ""]] });
    expect(left(rightBus, running)).toEqual([
      ["stops", 2, why.stopDiffers("Sector 21 market", { to_school: "07:05", to_home: "14:35" })],
      ["children", 2, why.ridesAlready("to_school", "Sector 21 market")],
    ]);
  });

  it("a line that is right today but ends or changes on a later day in Rahat is listed, since the sheet means it for good", () => {
    const until = <V>(value: V, next: V[] = []) => ahead([{ from: "2026-04-01", to: "2027-01-15", value }, ...next.map((v) => ({ from: "2027-01-16", to: null, value: v }))], TODAY);
    const whole = file({ buses: [["Bus 4", "", "", "Ramesh Kumar", ""]], stops: [MARKET], children: [AARAVS] });
    expect(left(whole, running)).toEqual([]);
    const ends = (part: Partial<Here>) => left(whole, { ...running, buses: [...running.buses, { id: "bus-7", name: "Bus 7", numberPlate: null, seats: 40 }], ...part });
    expect(ends({ places: running.places.map((p) => (p.trip === "to_home" ? { ...p, to: "2027-01-15" } : p)) })).toEqual([["children", 2, why.ridesPlanned("to_home")]]);
    expect(ends({ turns: [{ ...running.turns[0]!, to: "2027-01-15" }] })).toEqual([["buses", 2, why.jobPlanned("driver", "Bus 4")]]);
    expect(ends({ routes: [{ ...ROHINI, route: { ...ROHINI.route, bus: until("bus-4", ["bus-7"]) } }] })).toEqual([["stops", 2, why.routePlanned("Rohini Sector 21")]]);
    const market = { ...ROHINI.stops[0]!, times: { to_school: until("07:05", ["07:15"]), to_home: always("14:35") } };
    expect(ends({ routes: [{ ...ROHINI, stops: [market, ROHINI.stops[1]!] }] })).toEqual([["stops", 2, why.stopPlanned("Sector 21 market")]]);
  });

  it("a child who is to join another stop on a later day is left as planned", () => {
    const here: Here = { ...running, places: [{ studentId: "diya", stopId: "market", trip: "to_school", from: "2027-01-04", to: null }] };
    expect(left(file({ children: [["1050", "", "", "Rohini Sector 21", "Sector 21 market", ""]] }), here)).toEqual([["children", 2, why.ridesPlanned("to_school")]]);
  });
});

describe("the driver and the marshal are found on the school's staff list, never guessed", () => {
  const crew = (driver: string, marshal: string, here?: Here) => read(file({ buses: [["Bus 9", "", "40", driver, marshal]] }), here);

  it("by name, by email, or as the template's list writes them", () => {
    expect(crew("ramesh kumar", "KAVITA@school.test").crew.map((c) => c.staffId)).toEqual(["ramesh", "kavita"]);
    expect(crew("Suresh Yadav (suresh@school.test)", "").crew.map((c) => c.staffId)).toEqual(["suresh"]);
  });

  it("a driver who is not on the staff list is listed, and the bus still comes in", () => {
    const got = crew("Mohan Lal", "Kavita Devi");
    expect(got.buses.map((b) => b.name)).toEqual(["Bus 9"]);
    expect(got.crew.map((c) => [c.job, c.staffId])).toEqual([["marshal", "kavita"]]);
    expect(got.left.map((l) => l.words)).toEqual(["Driver: nobody who works here today is called “Mohan Lal”. The admin adds staff in School set-up."]);
  });

  it("two colleagues of one name are told apart by email", () => {
    const here = { ...joining, staff: [...joining.staff, { id: "ramesh-2", name: "Ramesh Kumar", email: "ramesh2@school.test" }] };
    expect(crew("Ramesh Kumar", "", here).left.map((l) => l.words)).toEqual([why.sameName("driver", "Ramesh Kumar")]);
    expect(crew("ramesh2@school.test", "", here).crew.map((c) => c.staffId)).toEqual(["ramesh-2"]);
  });

  it("one person written for two jobs gets neither", () => {
    const got = read(file({ buses: [["Bus 4", "", "40", "Ramesh Kumar", ""], ["Bus 9", "", "40", "Suresh Yadav", "Ramesh Kumar"]] }));
    expect(got.crew.map((c) => c.staffId)).toEqual(["suresh"]);
    expect(got.left.map((l) => [l.row, l.words])).toEqual([[2, why.twoJobs("driver", "Ramesh Kumar", 3)], [3, why.twoJobs("marshal", "Ramesh Kumar", 2)]]);
  });

  it("a job someone has already, or a person who has a job on another bus, is left as it is", () => {
    expect(left(file({ buses: [["Bus 4", "", "", "Suresh Yadav", ""], ["Bus 9", "", "30", "", "Ramesh Kumar"]] }), running)).toEqual([
      ["buses", 2, why.jobTaken("driver", "Bus 4", "Ramesh Kumar")],
      ["buses", 3, why.elsewhere("marshal", "Ramesh Kumar", "Bus 4")],
    ]);
  });
});

describe("a child is found by admission number, or by name and Section", () => {
  const child = (admissionNo: string, name: string, section: string, here: Here = running) => read(file({ children: [[admissionNo, name, section, "Rohini Sector 21", "Sector 21 market", ""]] }), here);
  const words = (got: ReturnType<typeof child>) => got.left.map((l) => l.words);

  it("a name with its Section finds the child, however the Section is written", () => {
    expect(child("", "diya nair", "Class 1 A").children.map((c) => c.student)).toEqual(["diya"]);
    expect(words(child("", "Diya Nair", "2-A"))).toEqual([why.noChildName("Diya Nair", "2-A")]);
  });

  it("a name alone is not enough, and neither is a name two children of the Section share", () => {
    expect(words(child("", "Diya Nair", ""))).toEqual([why.noNumber]);
    const twins = { ...running, children: [...running.children, { ...DIYA, id: "diya-2", admissionNo: "1051" }] };
    expect(words(child("", "Diya Nair", "1-A", twins))).toEqual([why.twoChildren("Diya Nair", "1-A")]);
  });

  it("an admission number written beside another child's name is listed, so nobody is put on the wrong bus", () => {
    expect(words(child("1061", "Diya Nair", "1-A"))).toEqual([why.otherChild("1061", "Kabir Khan", "6-B")]);
    // A middle name or initial on the sheet is the same child.
    expect(child("1050", "Diya S. Nair", "1-A").children.map((c) => c.student)).toEqual(["diya"]);
    // With no name beside it, the Section has to agree.
    expect(words(child("1061", "", "1-A"))).toEqual([why.otherChild("1061", "Kabir Khan", "6-B")]);
  });

  it("two children who share a first name are not taken for one another when the admission number is mistyped", () => {
    const here = { ...running, children: [...running.children, { id: "kaif", name: "Mohd Kaif", admissionNo: "1071", section: "6-B" }, { id: "arif", name: "Mohd Arif", admissionNo: "1017", section: "4-A" }] };
    expect(words(child("1071", "Mohd Arif", "4-A", here))).toEqual([why.otherChild("1071", "Mohd Kaif", "6-B")]);
    expect(words(child("1071", "Mohd Arif", "", here))).toEqual([why.otherChild("1071", "Mohd Kaif", "6-B")]);
    // The right name with another Section is asked too.
    expect(words(child("1071", "Mohd Kaif", "4-A", here))).toEqual([why.otherChild("1071", "Mohd Kaif", "6-B")]);
    expect(child("1071", "Mohd. Kaif", "Class VI-B", here).children.map((c) => c.student)).toEqual(["kaif"]);
    expect(child("1071", "Mohd", "", here).children.map((c) => c.student)).toEqual(["kaif"]);
  });

  it("admission numbers that differ only in where the slash stands are two children", () => {
    const here = { ...running, children: [...running.children, { id: "first", name: "Riya Sen", admissionNo: "12/3", section: "2-A" }, { id: "second", name: "Zoya Ali", admissionNo: "1/23", section: "2-B" }] };
    expect(child("12/3", "", "", here).children.map((c) => c.student)).toEqual(["first"]);
    expect(child(" 1/23 ", "Zoya Ali", "2-B", here).children.map((c) => c.student)).toEqual(["second"]);
    expect(words(child("123", "", "", here))).toEqual([why.noChildNumber("123")]);
  });

  it("a child on two lines with different stops is put on neither; one line for each journey is fine", () => {
    const two = [["1050", "", "", "Rohini Sector 21", "Sector 21 market", ""], ["1050", "", "", "Rohini Sector 21", "Shiv temple", ""]];
    expect(read(file({ children: two }), running).children).toEqual([]);
    expect(left(file({ children: two }), running)).toEqual([["children", 2, why.childTwice(3)], ["children", 3, why.childTwice(2)]]);
    const ways = [["1050", "", "", "Rohini Sector 21", "Shiv temple", ""], ["1050", "", "", "Rohini Sector 21", "", "Sector 21 market"]];
    const got = read(file({ children: ways }), running);
    expect(got.left).toEqual([]);
    expect(got.children.flatMap((c) => c.places)).toEqual([{ stop: "temple", trips: ["to_school"] }, { stop: "market", trips: ["to_home"] }]);
  });

  it("the same line twice is taken once", () => {
    const line = ["1050", "", "", "Rohini Sector 21", "Sector 21 market", "Sector 21 market"];
    const got = read(file({ children: [line, line] }), running);
    expect(got.children).toHaveLength(1);
    expect(got.left.map((l) => [l.row, l.words])).toEqual([[3, why.childTwice(2)]]);
  });

  it("a child with no route written has no bus, and is counted, not listed", () => {
    const got = read(file({ children: [["1050", "Diya Nair", "1-A", "", "", ""]] }), running);
    expect([got.children, got.left, got.noBus, got.already]).toEqual([[], [], 1, 0]);
  });

  it("a stop or a route that is not there, or a journey the bus does not stop on, is listed", () => {
    const one = (route: string, up: string, down: string) => left(file({ children: [["1050", "", "", route, up, down]] }), running).map((l) => l[2]);
    expect(one("Dwarka", "Metro", "")).toEqual([why.unknownRoute("Dwarka")]);
    expect(one("Rohini Sector 21", "Metro", "")).toEqual([why.unknownStop("Metro", "Rohini Sector 21")]);
    expect(one("Rohini Sector 21", "", "Shiv temple")).toEqual([why.stopNotUsed("Shiv temple", "to_home")]);
    expect(one("Rohini Sector 21", "", "")).toEqual([why.noStop]);
    expect(one("", "Sector 21 market", "")).toEqual([why.missing("Route")]);
  });
});

describe("the routes, their stops and times", () => {
  const stops = (rows: string[][]) => read(file({ buses: [BUS_4, ["Bus 9", "", "30", "", ""]], stops: rows }));

  it("a route needs a bus, written on one of its lines at least", () => {
    const got = stops([MARKET, ["Rohini Sector 21", "", "Shiv temple", "7:10 am", ""]]);
    expect([got.routes.length, got.stops.length, got.left.length]).toEqual([1, 2, 0]);
    expect(stops([["Dwarka", "", "Metro", "7:10 am", ""]]).left.map((l) => l.words)).toEqual([why.noBusNamed("Dwarka")]);
    expect(stops([["Dwarka", "Bus 12", "Metro", "7:10 am", ""]]).left.map((l) => l.words)).toEqual([why.unknownBus("Bus 12")]);
  });

  it("a route the sheet gives two buses is left out with all its stops", () => {
    const got = stops([MARKET, ["Rohini Sector 21", "Bus 9", "Shiv temple", "7:10 am", ""]]);
    expect([got.routes, got.stops]).toEqual([[], []]);
    expect(got.left.map((l) => [l.row, l.words])).toEqual([[2, why.twoBuses("Rohini Sector 21")], [3, why.twoBuses("Rohini Sector 21")]]);
  });

  it("a stop on two lines with different times is left out, and the same line twice is taken once", () => {
    const other = [...MARKET.slice(0, 3), "7:15 am", "2:35 pm"];
    expect(stops([MARKET, other]).left.map((l) => [l.row, l.words])).toEqual([[2, why.differ(3)], [3, why.differ(2)]]);
    const again = stops([MARKET, MARKET]);
    expect([again.stops.length, again.left.map((l) => l.words)]).toEqual([1, [why.twice(2)]]);
  });

  it("Gali 2/1 and Gali 21 are two stops, while Gali 2-1 is Gali 2/1 written another way", () => {
    const got = stops([["Rohini", "Bus 4", "Gali 2/1", "7:05 am", ""], ["Rohini", "Bus 4", "Gali 21", "7:10 am", ""], ["rohini", "BUS-4", "Metro gate", "7:20 am", ""]]);
    expect([got.left, got.stops.map((s) => s.name), got.routes.length]).toEqual([[], ["Gali 2/1", "Gali 21", "Metro gate"], 1]);
    const here: Here = { ...running, routes: [{ ...ROHINI, stops: [{ ...ROHINI.stops[0]!, name: "Gali 21" }] }] };
    const more = read(file({ stops: [["Rohini Sector 21", "", "Gali 2/1", "7:05 am", "2:35 pm"]], children: [["1050", "", "", "Rohini Sector 21", "Gali 2-1", ""]] }), here);
    expect(more.stops.map((s) => s.name)).toEqual(["Gali 2/1"]);
    expect(more.children[0]!.places).toEqual([{ stop: more.stops[0]!.ref, trips: ["to_school"] }]);
  });

  it("a time that could be the morning or the afternoon is asked, never guessed", () => {
    const at = (up: string, down: string) => stops([["Rohini Sector 21", "Bus 4", "Sector 21 market", up, down]]).left.map((l) => l.words);
    expect(at("7:05", "2:35")).toEqual([why.amOrPm("Drop", "2:35")]);
    expect(at("7:05 am", "half past two")).toEqual([why.time("Drop", "half past two")]);
    expect(at("7:05 am", "6:10 am")).toEqual([why.dropFirst]);
    // A drop at half past five is the afternoon to a school, and 05:30 to a clock; the nursery's 11:30 is plain.
    expect(at("7:05", "5:30")).toEqual([why.amOrPm("Drop", "5:30")]);
    expect(at("", "5:30")).toEqual([why.amOrPm("Drop", "5:30")]);
    expect(at("", "11:30")).toEqual([]);
    expect(at("", "")).toEqual([why.noTime]);
  });

  it("reads a time as people and Excel write it", () => {
    for (const [words, time] of [["7:05 am", "07:05"], ["07:05", "07:05"], ["7.05", "07:05"], ["2:35 PM", "14:35"], ["2:35 p.m.", "14:35"], ["12:10 pm", "12:10"], ["14:35", "14:35"], ["7 am", "07:00"], ["30/12/1899 14:35", "14:35"], ["0.607638888889", "14:35"]] as const) {
      expect(sheetTime(words, "to_school"), words).toEqual({ time });
    }
    for (const words of ["2:35", "02:35", "30/12/1899 02:35"]) expect(sheetTime(words, "to_school"), words).toBe("amOrPm");
    for (const words of ["5:30", "09:45", "30/12/1899 05:30"]) expect(sheetTime(words, "to_home"), words).toBe("amOrPm");
    for (const [words, time] of [["5:30 am", "05:30"], ["17:30", "17:30"], ["10:15", "10:15"]] as const) expect(sheetTime(words, "to_home"), words).toEqual({ time });
    for (const words of ["7:5", "7.3", "25:00", "13:05 am", "soon", "7"]) expect(sheetTime(words, "to_school"), words).toBe("none");
  });
});

describe("the file itself", () => {
  it("the headings may stand under a title, in any order, and in the words schools use", () => {
    const got = read({ buses: [["Transport 2026-27"], [], ["Seating capacity", "Bus No.", "Driver's name", "Registration No.", "Conductor"], ["40", "Bus 4", "Ramesh Kumar", "DL 1P C 4321", "Kavita Devi"]] });
    expect(got.buses).toMatchObject([{ row: 4, name: "Bus 4", plate: "DL 1P C 4321", seats: 40 }]);
    expect(got.crew).toHaveLength(2);
  });

  it("a file with none of the three sheets, a sheet with no headings, or an empty one is refused in words", () => {
    const refused = (sheets: Sheets) => {
      const got = readBusSheet(sheets, joining, TODAY);
      return got.ok ? null : got.error;
    };
    expect(refused({})).toBe(UPLOAD_WORDS.errors.noSheets);
    expect(refused({ stops: [["Rohini", "Bus 4"]] })).toBe("The sheet Stops needs the headings Route and Stop in its first rows. Start from the template.");
    expect(refused({ buses: [BUSES] })).toBe(UPLOAD_WORDS.errors.empty);
    expect(refused({ children: [CHILDREN, ...Array.from({ length: 10_001 }, () => AARAVS)] })).toBe("The sheet Children has more than 10,000 lines.");
  });

  it("a school of 6,000 children can upload the template that lists every one of them", { timeout: testLimit(20_000) }, () => {
    const pupils = Array.from({ length: 6000 }, (_, i) => ({ id: `child-${i}`, name: `Child ${i}`, admissionNo: String(2000 + i), section: "4-A" }));
    const got = read(file({ children: [...pupils.map((p) => [p.admissionNo, p.name, p.section, "", "", ""]), AARAVS] }), { ...running, places: [], children: [...pupils, AARAV] });
    expect([got.noBus, got.children.map((c) => c.student), got.left]).toEqual([6000, ["aarav"], []]);
  });

  it("a heading Rahat does not know is said, so a sheet's drivers are never dropped in silence", () => {
    const got = read({ buses: [["Bus No.", "Seats", "Driver & phone", "Helper", "Remarks"], ["Bus 4", "40", "Ramesh Kumar", "Kavita Devi", ""]] });
    expect(got.buses).toHaveLength(1);
    expect(got.left).toEqual([
      { sheet: "buses", row: 1, words: why.heading("Driver & phone", ["Number plate", "Driver", "Marshal"]) },
      { sheet: "buses", row: 1, words: why.heading("Helper", ["Number plate", "Driver", "Marshal"]) },
    ]);
    // The school's own notes beside the columns Rahat reads are its own.
    expect(read({ buses: [[...BUSES, "Remarks"], [...BUS_4, "New tyres"]] }).left).toEqual([]);
  });

  it("a sheet left empty in the template does not stop the others", () => {
    expect(read({ buses: [BUSES, BUS_4], stops: [STOPS], children: [] }).buses).toHaveLength(1);
  });

  it("a bus with no name, or with seats that are no number, is listed", () => {
    expect(left(file({ buses: [["", "", "40", "", ""], ["Bus 5", "", "forty", "", ""], ["Bus 6", "", "", "", ""], ["Bus 7", "", "0", "", ""]] }))).toEqual([
      ["buses", 2, why.missing("Bus")],
      ["buses", 3, why.seats("forty")],
      ["buses", 4, why.missing("Seats")],
      ["buses", 5, why.seats("0")],
    ]);
  });
});

describe("what a colleague sets on a page while the sheet is being saved stays", () => {
  const whole = file({ buses: [BUS_4], stops: [MARKET], children: [AARAVS, ["1050", "Diya Nair", "1-A", "Rohini Sector 21", "Sector 21 market", ""]] });
  const got = read(whole);

  it("a child given a stop meanwhile is listed and not placed, one with a stop on the other journey only is", () => {
    expect(stillFree.children(got.children, [])).toEqual({ free: got.children, left: [] });
    const meanwhile: Place[] = [
      { studentId: "aarav", stopId: "temple", trip: "to_home", from: TODAY, to: null },
      { studentId: "diya", stopId: "temple", trip: "to_home", from: TODAY, to: null },
    ];
    expect(stillFree.children(got.children, meanwhile)).toEqual({ free: got.children.filter((c) => c.student === "diya"), left: [{ sheet: "children", row: 2, words: why.placedMeanwhile }] });
  });

  it("a bus whose driver was named meanwhile, or a person given a job, is listed and not written over", () => {
    const id = () => "bus-4";
    expect(stillFree.crew(got.crew, [], id)).toEqual({ free: got.crew, left: [] });
    const named = [{ busId: "bus-4", job: "driver" as const, staffId: "suresh", from: TODAY, to: null }];
    expect(stillFree.crew(got.crew, named, id)).toEqual({ free: got.crew.filter((c) => c.job === "marshal"), left: [{ sheet: "buses", row: 2, words: why.namedMeanwhile("driver") }] });
    const elsewhere = [{ busId: "bus-7", job: "driver" as const, staffId: "kavita", from: TODAY, to: null }];
    expect(stillFree.crew(got.crew, elsewhere, id)).toEqual({ free: got.crew.filter((c) => c.job === "driver"), left: [{ sheet: "buses", row: 2, words: why.namedMeanwhile("marshal") }] });
  });
});
