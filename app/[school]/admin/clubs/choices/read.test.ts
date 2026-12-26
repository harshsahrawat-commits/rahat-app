import { describe, expect, it } from "vitest";
import { createMockSupabase, type CallRecord, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { readChoicesPage } from "./read";

/** What the page Club choices shows the admin. Who may write it is the database's (supabase/rls.integration.test.ts). */

const club = (id: string, name: string, more: object = {}) => ({ id, name, note: null, about: null, learns: null, places: null, all_classes: true, ...more });
/** The rows a read asks for with .range(), as the database hands them out: 1,000 at a time. */
const paged = (rows: unknown[]) => (chain: CallRecord[]) => {
  const [from, to] = chain.find((c) => c.method === "range")!.args as [number, number];
  return { data: rows.slice(from, to + 1) };
};
const full: MockResponses = {
  "student_groups.select": {
    data: [club("chess", "Chess Club"), club("robotics", "Robotics", { note: "Fridays, last period", about: "Build small robots", learns: "Motors and code", places: 30, all_classes: false })],
  },
  "student_group_classes.select": paged([{ group_id: "robotics", class_level_id: "c6" }, { group_id: "robotics", class_level_id: "c7" }]),
  "class_levels.select": { data: [{ id: "c6", name: "Class VI" }, { id: "c7", name: "Class VII" }] },
  "rpc.student_group_sizes": { data: [] },
};
/** What a table that holds these rows answers: the filters, the order and the limit of the read itself, as the database applies them. */
const table = (rows: readonly Record<string, unknown>[]) => (chain: CallRecord[]) => {
  let kept = [...rows];
  for (const { method, args } of chain) {
    const [column, value, third] = args as [string, unknown, unknown];
    if (method === "eq" || method === "is") kept = kept.filter((r) => r[column] === value);
    if (method === "not") kept = kept.filter((r) => r[column] !== third);
    if (method === "order") kept.sort((a, b) => String(a[column]).localeCompare(String(b[column])) * ((value as { ascending?: boolean } | undefined)?.ascending === false ? -1 : 1));
    if (method === "limit") kept = kept.slice(0, column as unknown as number);
  }
  if (!chain.some((c) => c.method === "maybeSingle")) return { data: kept };
  return kept.length > 1 ? { error: { message: "more than one row" } } : { data: kept[0] ?? null };
};
const read = (more: MockResponses = {}, today = "2026-12-22") => {
  const supabase = createMockSupabase({ responses: { ...full, ...more } });
  return { supabase, page: readChoicesPage(supabase as never, "school-1", today) };
};

describe("the page Club choices", () => {
  it("shows Robotics with its two lines, 30 places and its two Classes, and the Chess Club, still unwritten, for every Class", async () => {
    expect(await read().page).toEqual({
      clubs: [
        { id: "chess", name: "Chess Club", note: null, about: null, learns: null, places: null, everyClass: true, classes: [] },
        { id: "robotics", name: "Robotics", note: "Fridays, last period", about: "Build small robots", learns: "Motors and code", places: 30, everyClass: false, classes: ["c6", "c7"] },
      ],
      classes: [{ id: "c6", name: "Class VI" }, { id: "c7", name: "Class VII" }],
      round: null,
      placedOn: null,
      way: { placesBy: "draw", takeTurns: false },
    });
  });

  it("asks for this school's running clubs alone, never a house, a team or a closed club", async () => {
    const { supabase, page } = read();
    await page;
    const asked = supabase.callsFor("student_groups").filter((c) => c.method === "eq" || c.method === "is").map((c) => c.args);
    expect(asked).toEqual([["school_id", "school-1"], ["kind", "club"], ["closed_on", null]]);
  });

  it("a school with more than 1,000 club and Class rows still has every Class of Robotics, so saving it takes none away", async () => {
    const others = Array.from({ length: 1000 }, (_, i) => ({ group_id: `old-${i}`, class_level_id: "c6" }));
    const { clubs } = await read({ "student_group_classes.select": paged([...others, { group_id: "robotics", class_level_id: "c6" }, { group_id: "robotics", class_level_id: "c7" }]) }).page;
    expect(clubs[1]!.classes).toEqual(["c6", "c7"]);
  });

  it("a read that failed is an error, never a club that looks unwritten", async () => {
    for (const table of ["student_groups", "student_group_classes", "class_levels"]) {
      await expect(read({ [`${table}.select`]: { error: { message: "down" } } }).page, table).rejects.toThrow();
    }
  });
});

describe("the families' choice on the page Club choices", () => {
  const TODAY = "2026-12-22";
  const round = { id: "r1", last_day: "2027-01-05", places_by: "draw", take_turns: true, drawn_at: null as string | null };
  const child = (id: string, more: object = {}) => ({
    student_id: id,
    full_name: `${id} Test`,
    admission_no: null,
    section_id: "s8a",
    roll_no: null,
    on_rahat: true,
    offered: ["chess", "robotics"],
    clubs: null,
    answered: false,
    chosen_at: null,
    chosen_by_name: null,
    chosen_by_relation: null,
    now_in: [],
    turn: null,
    placed: false,
    place: null,
    choice: null,
    ...more,
  });
  const asked: MockResponses = {
    "club_choice_rounds.select": (chain: CallRecord[]) => ({ data: chain.some((c) => c.method === "not") ? null : round }),
    "club_choice_round_clubs.select": {
      data: [
        { student_groups: { id: "robotics", name: "Robotics", places: 30, closed_on: null } },
        { student_groups: { id: "chess", name: "Chess Club", places: null, closed_on: null } },
        { student_groups: { id: "dance", name: "Dance", places: 20, closed_on: "2026-12-21" } },
      ],
    },
    "sections.select": { data: [{ id: "s8a", name: "A", class_levels: { name: "Class VIII", short_name: "8" } }] },
    "rpc.club_round_children": { data: [
      child("Aarav", { clubs: ["robotics", "chess"], answered: true }),
      child("Rohan", { clubs: ["chess", "robotics"], answered: true, now_in: ["chess"] }),
      child("Meera", { on_rahat: false, section_id: null }),
    ] },
    // Seven play chess: Rohan, and six of Class IX, whom this round asks nothing.
    "rpc.student_group_sizes": { data: [{ group_id: "chess", children: 7 }, { group_id: "robotics", children: 0 }, { group_id: "udaigiri", children: 212 }] },
  };

  it("shows until when, that 2 of 3 have answered, how often each club is chosen first and second, and that Meera's family has not answered and is not on Rahat", async () => {
    const page = await read(asked, TODAY).page;
    expect(page.round).toEqual({
      id: "r1",
      lastDay: "2027-01-05",
      over: false,
      placesBy: "draw",
      takeTurns: true,
      drawnOn: null,
      asked: 3,
      answered: 2,
      notOnRahat: 1,
      clubs: [
        { id: "chess", name: "Chess Club", places: null, closed: false, choices: [1, 1, 0], now: 7 },
        { id: "dance", name: "Dance", places: 20, closed: true, choices: [0, 0, 0], now: 0 },
        { id: "robotics", name: "Robotics", places: 30, closed: false, choices: [1, 1, 0], now: 0 },
      ],
      notAnswered: [{ section: null, children: [{ id: "Meera", name: "Meera Test", onRahat: false }] }],
    });
  });

  it("counts every child who is in the Chess Club today, also the six of Class IX, a Class this round does not ask", async () => {
    expect((await read(asked, TODAY).page).round?.clubs.find((c) => c.id === "chess")?.now).toBe(7);
  });

  it("is over from the day after the last day, in India", async () => {
    expect((await read(asked, "2027-01-05").page).round?.over).toBe(false);
    expect((await read(asked, "2027-01-06").page).round?.over).toBe(true);
  });

  it("once the draw is made it says on which day in India, so that no other last day is offered", async () => {
    const drawn = { ...asked, "club_choice_rounds.select": (chain: CallRecord[]) => ({ data: chain.some((c) => c.method === "not") ? null : { ...round, drawn_at: "2027-01-06T19:30:00Z" } }) };
    expect((await read(drawn, "2027-01-07").page).round?.drawnOn).toBe("2027-01-07");
  });

  it("reads every child of a big school, past the thousand rows one read gives", async () => {
    const many = Array.from({ length: 2300 }, (_, i) => child(`c${i}`));
    expect((await read({ ...asked, "rpc.club_round_children": { data: many } }, TODAY).page).round?.asked).toBe(2300);
  });

  /** Two schools of one admin, two years of rounds each: school-1 has given places twice, stopped asking in June, and asks now. */
  const roundRow = (id: string, school: string, more: object) => ({ id, school_id: school, last_day: "2027-01-05", asked_at: "2025-04-01T05:00:00Z", places_by: "draw", take_turns: false, stopped_at: null, placed_at: null, ...more });
  const PLACED_2025 = roundRow("r25", "school-1", { asked_at: "2025-06-01T05:00:00Z", placed_at: "2025-06-30T19:00:00Z" });
  // 12:30 AM on 1 July in India.
  const PLACED_2026 = roundRow("r26", "school-1", { asked_at: "2026-06-01T05:00:00Z", placed_at: "2026-06-30T19:00:00Z", places_by: "first_come" });
  const STOPPED = roundRow("stopped", "school-1", { asked_at: "2026-09-01T05:00:00Z", stopped_at: "2026-09-02T05:00:00Z", take_turns: true });
  const GOING = roundRow("r1", "school-1", { asked_at: "2026-12-20T05:00:00Z", places_by: "school" });
  const OTHER_SCHOOL = [
    roundRow("other-placed", "school-2", { asked_at: "2026-11-01T05:00:00Z", placed_at: "2026-12-01T05:00:00Z" }),
    roundRow("other-going", "school-2", { asked_at: "2026-12-21T05:00:00Z", last_day: "2026-12-31" }),
  ];
  const rounds = (...rows: Record<string, unknown>[]): MockResponses => ({ "club_choice_rounds.select": table([...rows, ...OTHER_SCHOOL]) });

  it("shows this school's own round, neither stopped nor finished, with the clubs of that round alone: not last year's, nor the round of another school of the same admin", async () => {
    const { supabase, page } = read(
      {
        ...asked,
        ...rounds(PLACED_2025, PLACED_2026, STOPPED, GOING),
        "club_choice_round_clubs.select": table([
          { round_id: "r26", student_groups: { id: "robotics", name: "Robotics", places: 30, closed_on: null } },
          { round_id: "r26", student_groups: { id: "pottery", name: "Pottery", places: 12, closed_on: "2026-07-01" } },
          { round_id: "r1", student_groups: { id: "robotics", name: "Robotics", places: 30, closed_on: null } },
          { round_id: "other-going", student_groups: { id: "swimming", name: "Swimming", places: 8, closed_on: null } },
        ]),
      },
      TODAY,
    );
    expect((await page).round).toMatchObject({ id: "r1", lastDay: "2027-01-05", clubs: [{ id: "robotics" }] });
    expect((await page).round?.clubs).toHaveLength(1);
    expect(supabase.callsFor("rpc.club_round_children")[0]?.args).toEqual([{ p_round: "r1" }]);
  });

  it("asks for this school's Sections and the children in this school's clubs now, and no other school's", async () => {
    const { supabase, page } = read(asked, TODAY);
    await page;
    expect(supabase.callsFor("sections").filter((c) => c.method === "eq").map((c) => c.args)).toEqual([["school_id", "school-1"]]);
    expect(supabase.callsFor("rpc.student_group_sizes").map((c) => c.args)).toEqual([[{ p_school: "school-1" }]]);
  });

  it("names the day the last places were given, the newest of this school's, when no round is going, and none while one is", async () => {
    const { supabase, page } = read(rounds(PLACED_2025, PLACED_2026, STOPPED), TODAY);
    expect(await page).toMatchObject({ round: null, placedOn: "2026-07-01" });
    expect(supabase.callsFor("rpc.club_round_children")).toEqual([]);
    expect((await read({ ...asked, ...rounds(PLACED_2025, PLACED_2026, GOING) }, TODAY).page).placedOn).toBeNull();
    expect((await read(rounds(STOPPED), TODAY).page).placedOn).toBeNull();
  });

  it("a read that failed is an error, never a round nobody has answered", async () => {
    for (const at of ["club_choice_rounds.select", "club_choice_round_clubs.select", "sections.select", "rpc.club_round_children", "rpc.student_group_sizes"]) {
      await expect(read({ ...asked, [at]: { error: { message: "down" } } }, TODAY).page, at).rejects.toThrow();
    }
  });

  it("next year the form starts from how this school gave places last, also when it stopped asking: a draw that takes turns stays one", async () => {
    const way = async (...rows: Record<string, unknown>[]) => (await read(rounds(...rows), TODAY).page).way;
    expect(await way(PLACED_2025, PLACED_2026)).toEqual({ placesBy: "first_come", takeTurns: false });
    expect(await way(PLACED_2025, PLACED_2026, STOPPED)).toEqual({ placesBy: "draw", takeTurns: true });
    expect(await way()).toEqual({ placesBy: "draw", takeTurns: false });
  });
});
