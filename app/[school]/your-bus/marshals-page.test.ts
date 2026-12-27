// What stands on Your bus for Kavita (marshal of Bus 4), who taps each child,
// and for Ramesh (driver of Bus 4), who only reads (docs/transport.md, "The
// marshal's page"; checks 7 and 9 to 14 of the plan). Which taps there are is
// lib/transport/bus-day.test.ts; here it is what each of the two is shown of
// them. Rendered on the server, because vitest in this repository has no DOM.

import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BusDay, Rider } from "@/lib/transport/bus-day";
import type { OnTheBus } from "./use-bus-day";

const { mockBus } = vi.hoisted(() => ({ mockBus: vi.fn() }));
vi.mock("./use-bus-day", () => ({ useBusDay: mockBus }));

import BusToday, { EarlierTaps, marshalsHand } from "./BusToday";

const at = (clock: string) => Date.parse(`2027-01-04T${clock}:00+05:30`);
const child = (id: string, name: string, over: Partial<Rider> = {}): Rider => ({
  id, route: "r1", trip: "to_home", student: id, name, section: "1-A", notListed: false, stop: "market", whyNot: null, isNew: false,
  needsPerson: true, state: null, mark: null, at: null, atStop: null, to: null, note: null, ...over,
});
const AARAV = child("aarav", "Aarav Test", { section: "7-A", needsPerson: false });
const DIYA = child("diya", "Diya Test", { stop: "temple" });
const DAY: BusDay = {
  day: "2027-01-04",
  readAt: at("14:05"),
  stops: [
    { route: "r1", routeName: "Rohini", id: "market", name: "Sector 21 market", to_school: "07:05:00", to_home: "14:40:00" },
    { route: "r1", routeName: "Rohini", id: "temple", name: "Shiv temple", to_school: "07:15:00", to_home: "14:30:00" },
  ],
  journeys: [],
  riders: [AARAV, DIYA],
  safety: [{ route: "r1", trip: "to_home", student: "diya", bloodGroup: "B+", allergies: "Peanuts", phones: [{ name: "Priya Test", relation: "mother", phone: "98000 00001" }], mayCollect: [{ kind: "person", id: "p1", name: "Meena Verma", relation: "grandmother" }] }],
};
const ON = { route: "r1", trip: "to_home" as const, startedAt: at("14:00"), leftAt: null, finishedAt: null };

/** What the phone of this person shows, as text with each button in brackets; a button that cannot be pressed is struck out. */
function phone(job: "driver" | "marshal", day: Partial<BusDay> = {}, over: Partial<OnTheBus> = {}): string {
  answer({ day: { ...DAY, ...day }, ...over });
  return asText(createElement(BusToday, { first: DAY, school: { id: "s1", slug: "sunrise" }, user: "u1", job }));
}
const answer = (over: Partial<OnTheBus>) => mockBus.mockReturnValue({ day: DAY, waiting: 0, refused: [], signal: "ok", over: false, tap: () => true, readRefused: () => {}, ...over });
function asText(page: ReactElement): string {
  return renderToStaticMarkup(page)
    .replace(/<button[^>]*\sdisabled=""[^>]*>(.*?)<\/button>/g, " ~$1~ ")
    .replace(/<button[^>]*>(.*?)<\/button>/g, (_, inside: string) => ` [${inside.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()}] `)
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

beforeEach(() => vi.clearAllMocks());

describe("Your bus in Ramesh's (driver) hand", () => {
  it("shows each child with name, Section and whether on board, and nothing to tap but To school and To home", () => {
    const seen = phone("driver", { journeys: [ON], riders: [{ ...AARAV, state: "on", mark: "m1", at: at("14:03") }, DIYA] });
    expect(seen.match(/\[[^\]]*\]|~[^~]*~/g)).toEqual(["[To school]", "[To home]"]);
    expect(seen).toContain("Aarav Test 7-A On board, 2:03 pm");
    expect(seen).toContain("1 on board, 1 with no tap yet");
    for (const secret of ["Peanuts", "B+", "98000 00001", "Meena Verma"]) expect(seen).not.toContain(secret);
  });
});

describe("Your bus in Kavita's (marshal) hand", () => {
  it("before the journey the only step is Start, and no child can be tapped yet", () => {
    const seen = phone("marshal");
    expect(seen).toContain("[Start]");
    for (const later of ["[On board]", "[Not here]", "Set off", "Bus empty", "[Not listed]"]) expect(seen).not.toContain(later);
  });

  it("at the school gate the children stand by name, each with On board and Not here, and Set off waits for the ones with no tap", () => {
    const seen = phone("marshal", { journeys: [ON], riders: [{ ...AARAV, state: "on", mark: "m1", at: at("14:03") }, DIYA] });
    expect(seen).toContain("[Diya Test 1-A ▾] Shiv temple [On board] [Not here]");
    expect(seen).toContain("On board, 2:03 pm [Undo]");
    expect(seen).toContain("Not here is saved with its time. Tell the school too"); // nobody is told by Rahat until their own pages show it
    expect(seen).toContain("~Set off~ The bus can leave when each of these has a tap: Diya Test.");
    expect(phone("marshal", { journeys: [ON], riders: [{ ...AARAV, state: "on" }, { ...DIYA, state: "not_here" }] })).toContain("[Set off] Tap when the bus leaves the school.");
  });

  it("on the way home a small child is handed over or nobody came, a bigger one gets off, and Bus empty waits while anyone is on board", () => {
    const seen = phone("marshal", { journeys: [{ ...ON, leftAt: at("14:10") }], riders: [{ ...AARAV, state: "on", mark: "m1" }, { ...DIYA, state: "on", mark: "m2" }] });
    expect(seen).toMatch(/2:30 pm Shiv temple \[Diya Test 1-A ▾\] On board \[Undo\] \[Hand over\] \[Nobody came\]/);
    expect(seen).toMatch(/2:40 pm Sector 21 market \[Aarav Test 7-A ▾\] On board \[Undo\] \[Got off\]/);
    expect(seen).toContain("~Bus empty~ Not yet: Aarav Test, Diya Test.");
    const done = phone("marshal", { journeys: [{ ...ON, leftAt: at("14:10") }], riders: [{ ...AARAV, state: "off" }, { ...DIYA, state: "handed", to: "Meena Verma", at: at("14:34"), atStop: "Shiv temple" }] });
    expect(done).toContain("Handed to Meena Verma, 2:34 pm at Shiv temple");
    expect(done).toContain("[Bus empty] Walk to the back and look at every seat first.");
  });

  it("in the morning everyone on board gets off at the school with one tap, All off", () => {
    const morning = { ...ON, trip: "to_school" as const, startedAt: at("07:00") };
    const riders = [AARAV, DIYA].map((r) => ({ ...r, trip: "to_school" as const, state: "on" as const }));
    expect(phone("marshal", { journeys: [morning], riders })).toContain("At the school [All off] Tap when all 2 got off at the school.");
    expect(phone("marshal", { journeys: [morning], riders: riders.map((r) => ({ ...r, state: "off" as const })) })).toContain("Nobody is on board.");
  });

  it("nothing can be tapped once the bus is empty, or on the list of a day gone by", () => {
    const riders: Rider[] = [{ ...AARAV, state: "off", mark: "m1" }, { ...DIYA, state: "not_here", mark: "m2" }];
    for (const seen of [phone("marshal", { journeys: [{ ...ON, leftAt: at("14:10"), finishedAt: at("15:00") }], riders }), phone("marshal", { journeys: [ON], riders }, { over: true })]) {
      for (const button of ["[On board]", "[Undo]", "[Set off]", "[Bus empty]", "[Start]", "[Not listed]"]) expect(seen).not.toContain(button);
    }
  });
});

describe("what Diya's (1-A) name opens for Kavita (marshal): blood group, allergies, phones", () => {
  const opens = (day: Partial<BusDay>, over: Partial<OnTheBus> = {}) => {
    answer({ day: { ...DAY, ...day }, ...over });
    return marshalsHand(mockBus()).safetyOf(DIYA)?.allergies ?? null;
  };

  it("while the bus is on its way they are there; once the bus is empty, and on the list of a day gone by, they are shut", () => {
    expect(opens({ journeys: [ON] })).toBe("Peanuts");
    expect(opens({ journeys: [ON] }, { signal: "none", waiting: 1 })).toBe("Peanuts");
    expect(opens({ journeys: [{ ...ON, finishedAt: at("15:00") }] })).toBeNull();
    expect(opens({ journeys: [ON] }, { over: true, signal: "none" })).toBeNull();
  });
});

describe("what stands above the list when a tap has not reached Rahat", () => {
  it("nothing while everything goes through", () => {
    expect(phone("marshal").startsWith("[To school]")).toBe(true);
  });

  it("with no signal, how many taps wait; with none waiting, from when the list is", () => {
    expect(phone("marshal", {}, { signal: "none", waiting: 2 })).toContain("No signal. 2 taps are not sent.");
    expect(phone("driver", {}, { signal: "none" })).toContain("No signal. The list is from 2:05 pm.");
  });

  it("a refused tap with the child's name and why, until she has read it", () => {
    const refused = [{ tap: { id: "t1", route: "r1", trip: "to_home" as const, day: "2027-01-04", what: "handed" as const, madeAt: 0, who: "diya" }, answer: "bus_tap_person" }];
    expect(phone("marshal", {}, { refused })).toContain("Rahat did not save this tap Diya Test, Hand over: This person may not collect the child any more. [OK]");
  });
});

describe("Your bus on the day after a teacher's one day as the marshal, with taps left on the phone", () => {
  const page = (over: Partial<OnTheBus>) => {
    answer({ day: { ...DAY, stops: [], riders: [], journeys: [] }, ...over });
    return asText(createElement(EarlierTaps, { day: "2027-01-05", school: { id: "s1", slug: "sunrise" }, user: "u1" }));
  };

  it("says that they wait for the signal or the sign-in, and only asks Rahat while there are any", () => {
    expect(page({ signal: "none", waiting: 2 })).toBe("No signal. 2 taps are not sent. They go by themselves when the signal is back.");
    expect(page({ signal: "signed_out", waiting: 1 })).toContain("You are signed out.");
    expect(mockBus.mock.calls.at(-1)!.at(-1)).toBe(false);
  });

  it("shows what Rahat refused, and nothing at all once every tap has gone", () => {
    expect(page({ refused: [{ tap: { id: "t1", route: "r1", trip: "to_home", day: "2027-01-04", what: "empty", madeAt: 0 }, answer: "bus_tap_on_board" }] })).toContain("Bus empty: A child is still on board. [OK]");
    expect(page({})).toBe("");
    expect(page({ signal: "none" })).toBe("");
  });
});
