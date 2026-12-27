import { afterEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";
import { LEAVING_LIST_WORDS } from "@/lib/school/leaving-stands";
import { readFilesReceiver, readGivenBack, readLeavingStands, readStillPointing } from "./leaving-read";

/**
 * Who receives a leaver's working files, as her page in School set-up shows
 * the admin's choice (leaver_files, L7a) beside the colleagues Rahat still
 * accepts (files_receiver_choices(), L7b). Mrs Sharma is leaving; the admin
 * chose Mr Rao, who has since been given a last day of his own, so Rahat no
 * longer offers him, though the choice stands until he has gone.
 */

const SCHOOL = "00000000-0000-4000-8000-000000000001";
const STAFF = [
  { id: "sharma", full_name: "Meena Sharma", email: null, user_id: "u-sharma" },
  { id: "rao", full_name: "Vikram Rao", email: null, user_id: "u-rao" },
  { id: "iyer", full_name: "Anita Iyer", email: null, user_id: "u-iyer" },
];

const read = (chosen: string | null, signedIn: string | null = "u-iyer", leaver = "sharma") =>
  readFilesReceiver(
    createMockSupabase({
      user: signedIn ? { id: signedIn } : undefined,
      responses: {
        "leaver_files.select": { data: chosen ? [{ chosen_id: chosen, passed_to: null, passed_at: null }] : [], error: null },
        "rpc.files_receiver_choices": { data: ["iyer"], error: null },
        "staff.select": { data: STAFF, error: null },
      },
    }) as never,
    SCHOOL,
    leaver,
  );

describe("who receives a leaver's working files, on her page", () => {
  it("keeps showing Mr Rao, whom the admin chose before he was given a last day of his own, rather than Nobody chosen", async () => {
    const view = await read("rao");
    expect(view.chosenId).toBe("rao");
    expect(view.earlier).toEqual({ id: "rao", name: "Vikram Rao" });
    expect(view.colleagues).toEqual([{ id: "iyer", name: "Anita Iyer" }]);
  });

  it("has no earlier choice when the colleague chosen is still on offer, or nobody was chosen", async () => {
    expect((await read("iyer")).earlier).toBeNull();
    expect((await read(null)).earlier).toBeNull();
  });
  it("on Mrs Sharma's own page, now that she is a leaving admin, says Mr Joshi (the school's other admin) chose Mrs Iyer, rather than offering her the box (Harsh, 16 December 2026)", async () => {
    const view = await read("iyer", "u-sharma");
    expect(view.ownLine).toBe(LEAVING_LIST_WORDS.filesOwnChosen("Anita Iyer"));
  });

  it("on her own page, says the colleague another admin chose before he was given a last day of his own", async () => {
    expect((await read("rao", "u-sharma")).ownLine).toBe(LEAVING_LIST_WORDS.filesOwnChosen("Vikram Rao"));
  });

  it("on her own page with nobody chosen yet, says the next admin, whom the principal names, chooses", async () => {
    expect((await read(null, "u-sharma")).ownLine).toBe(LEAVING_LIST_WORDS.filesOwn);
  });

  it("on another admin's view of Mrs Sharma's page, offers the box and no own-page line", async () => {
    expect((await read(null, "u-iyer")).ownLine).toBeNull();
    expect((await read(null, null)).ownLine).toBeNull();
  });
});

describe("what stands on a leaver, on her page once her last day is saved", () => {
  const stands = (day: string | null, from: string) =>
    readLeavingStands(
      createMockSupabase({
        responses: {
          "rpc.staff_leaving_stands": {
            data: [{ item: "lesson", ref: "g6a", on_day: from, until_day: null, title: null, person_id: "verma", group_id: "g6a", period_id: null, dept_id: null, takers: [] }],
            error: null,
          },
          "staff.select": { data: [{ id: "verma", full_name: "Rohan Verma", email: null }], error: null },
        },
      }) as never,
      SCHOOL,
      "gupta",
      day,
    );

  it("leaves out Hindi 6-A once Mr Verma, to whom Mrs Gupta handed it, has begun teaching it", async () => {
    expect(await stands(null, "2026-01-01")).toEqual([]);
  });

  it("still lists Hindi 6-A, handed to Mr Verma from a day to come, and lists it while a day is being typed", async () => {
    expect((await stands(null, "2099-01-01")).map((i) => i.kind)).toEqual(["lesson"]);
    expect((await stands("2025-12-31", "2026-01-01")).map((i) => i.kind)).toEqual(["lesson"]);
  });
});

describe("the house, club or team a leaver is in charge of, on their page", () => {
  // Mrs Sharma is in charge of the Chess Club alone, and of the house Udaigiri with Mr Rao.
  const row = (ref: string, takers: string[]) => ({
    item: "student_group", ref, on_day: null, until_day: null, title: null, person_id: null, group_id: null, period_id: null, dept_id: null, takers,
  });
  const groups = { data: [{ id: "chess", kind: "club", name: "Chess Club" }, { id: "udaigiri", kind: "house", name: "Udaigiri" }], error: null };

  it("names the Chess Club, with nobody after her, and Udaigiri, with Mr Rao", async () => {
    const items = await readLeavingStands(
      createMockSupabase({
        responses: {
          "rpc.staff_leaving_stands": { data: [row("chess", []), row("udaigiri", ["rao"])], error: null },
          "staff.select": { data: STAFF, error: null },
          "student_groups.select": groups,
        },
      }) as never,
      SCHOOL,
      "sharma",
      "2099-01-01",
    );
    expect(items).toEqual([
      { kind: "studentGroup", name: "Chess Club", of: "club", takers: [] },
      { kind: "studentGroup", name: "Udaigiri", of: "house", takers: ["Vikram Rao"] },
    ]);
  });

  it("from the day after her last day, names the Chess Club that nobody has taken on", async () => {
    const loose = { item: "student_group", ref: "chess", on_day: null, title: null, group_id: null, period_id: null, dept_id: null };
    const items = await readStillPointing(
      createMockSupabase({ responses: { "rpc.leaver_loose_ends": { data: [loose], error: null }, "student_groups.select": groups } }) as never,
      SCHOOL,
      "sharma",
    );
    expect(items).toEqual([{ kind: "studentGroup", name: "Chess Club", of: "club" }]);
  });
});

describe("the bus a last day leaves without its driver or marshal, on the same list", () => {
  const row = (bus: string, job: string, from: string, to: string | null = null, then: string | null = null) => ({ bus, job, valid_from: from, valid_to: to, then_staff_id: then });
  const stands = (jobs: { data: unknown; error: { message: string } | null }, others: unknown[] = []) =>
    readLeavingStands(
      createMockSupabase({
        responses: {
          "rpc.staff_leaving_stands": { data: others, error: null },
          "rpc.bus_jobs_left_by": jobs,
          "staff.select": { data: [{ id: "suresh", full_name: "Suresh Kumar", email: null }, { id: "verma", full_name: "Rohan Verma", email: null }], error: null },
        },
      }) as never,
      SCHOOL,
      "ramesh",
      "2027-02-20",
    );

  it("lists Bus 4 without Ramesh (driver) when nothing else stands on him, Suresh having it afterwards, and Bus 10 after Bus 9", async () => {
    const jobs = [row("Bus 10", "driver", "2027-04-01"), row("Bus 4", "driver", "2027-02-21", "2027-02-28", "suresh"), row("Bus 9", "driver", "2027-03-01", "2027-03-31")];
    expect(await stands({ data: jobs, error: null })).toEqual([
      { kind: "bus", bus: "Bus 4", job: "driver", from: "2027-02-21", to: "2027-02-28", after: "Suresh Kumar" },
      { kind: "bus", bus: "Bus 9", job: "driver", from: "2027-03-01", to: "2027-03-31", after: null },
      { kind: "bus", bus: "Bus 10", job: "driver", from: "2027-04-01", to: null, after: null },
    ]);
  });

  it("lists it beside what else stands on the person", async () => {
    const lesson = { item: "lesson", ref: "g6a", on_day: "2027-02-21", until_day: null, title: null, person_id: "verma", group_id: "g6a", period_id: null, dept_id: null, takers: [] };
    const items = await stands({ data: [row("Bus 4", "marshal", "2027-02-21")], error: null }, [lesson]);
    expect(items.map((i) => i.kind).sort()).toEqual(["bus", "lesson"]);
  });

  it("fails rather than leaving the bus out when Rahat cannot read the buses", async () => {
    await expect(stands({ data: null, error: { message: "connection lost" } })).rejects.toThrow();
  });
});

describe("a substitution request still open on a leaver, on their page (#753)", () => {
  afterEach(() => vi.useRealTimers());

  // Mrs Rao (teacher; Class teacher of 4-A) asked Mr Khan (teacher) on 9 November to take 4-A's attendance that day; he never did, and he is leaving.
  const stands = () =>
    readLeavingStands(
      createMockSupabase({
        responses: {
          "rpc.staff_leaving_stands": {
            data: [{ item: "request", ref: "r1", on_day: "2026-11-09", until_day: null, title: "Take 4-A's attendance today", person_id: null, group_id: null, period_id: null, dept_id: null, takers: ["rao"] }],
            error: null,
          },
          "staff.select": { data: [{ id: "rao", full_name: "Meena Rao", email: null }], error: null },
        },
      }) as never,
      SCHOOL,
      "khan",
    );

  it("names it by its day from 10 November: Take 4-A's attendance on Monday, 9 November 2026", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-10T04:30:00Z"));
    expect(await stands()).toEqual([{ kind: "request", title: "Take 4-A's attendance on Monday, 9 November 2026", takers: ["Meena Rao"] }]);
  });

  it("still says today on 9 November itself", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-09T10:00:00Z"));
    expect((await stands()).map((i) => (i.kind === "request" ? i.title : i.kind))).toEqual(["Take 4-A's attendance today"]);
  });

  it("names it by its day too when it moved to the office and Mrs Iyer, who is leaving, is handling it there", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-10T04:30:00Z"));
    const handling = await readLeavingStands(
      createMockSupabase({
        responses: {
          "rpc.staff_leaving_stands": {
            data: [{ item: "handling", ref: "r1", on_day: "2026-11-09", until_day: null, title: "Take 4-A's attendance today", person_id: null, group_id: null, period_id: null, dept_id: "office", takers: [] }],
            error: null,
          },
          "departments.select": { data: [{ id: "office", name: "Office", built_in_key: "office" }], error: null },
        },
      }) as never,
      SCHOOL,
      "iyer",
    );
    expect(handling.map((i) => (i.kind === "handling" ? i.title : i.kind))).toEqual(["Take 4-A's attendance on Monday, 9 November 2026"]);
  });

  it("says Mrs Sharma's salary question to Mr Arun goes to Finance after his last day, and one with nobody to take it to the office (#1561)", async () => {
    const read = await readLeavingStands(
      createMockSupabase({
        responses: {
          "rpc.staff_leaving_stands": {
            data: [
              { item: "request", ref: "r1", on_day: "2026-12-23", until_day: null, title: "October 2026 salary not received", person_id: null, group_id: null, period_id: null, dept_id: "fin", takers: [] },
              { item: "request", ref: "r2", on_day: null, until_day: null, title: "Fee receipt", person_id: null, group_id: null, period_id: null, dept_id: "off", takers: [] },
            ],
            error: null,
          },
          "departments.select": {
            data: [
              { id: "fin", name: "Finance", built_in_key: "finance" },
              { id: "off", name: "Office", built_in_key: "office" },
            ],
            error: null,
          },
        },
      }) as never,
      SCHOOL,
      "arun",
    );
    expect(read).toEqual([
      { kind: "request", title: "October 2026 salary not received", takers: [], dept: "Finance" },
      { kind: "request", title: "Fee receipt", takers: [], dept: "the office" },
    ]);
  });
});

describe("what still points at a leaver the day after their last day, on their page", () => {
  const row = (item: string, over: Record<string, string | null> = {}) => ({
    item,
    ref: null,
    on_day: null,
    title: null,
    group_id: null,
    period_id: null,
    dept_id: null,
    ...over,
  });
  const read = (rows: ReturnType<typeof row>[]) =>
    readStillPointing(
      createMockSupabase({
        responses: {
          "rpc.leaver_loose_ends": { data: rows, error: null },
          "teaching_groups.select": { data: [{ id: "g7b", kind: "whole_section", name: null, subject_id: "hindi", closed_on: null }], error: null },
          "teaching_group_sections.select": { data: [{ teaching_group_id: "g7b", section_id: "s7b" }], error: null },
          "sections.select": {
            data: [
              { id: "s7b", name: "B", class_level_id: "c7" },
              { id: "s6b", name: "B", class_level_id: "c6" },
            ],
            error: null,
          },
          "class_levels.select": {
            data: [
              { id: "c7", name: "Class 7", short_name: "7" },
              { id: "c6", name: "Class 6", short_name: "6" },
            ],
            error: null,
          },
          "subjects.select": { data: [{ id: "hindi", name: "Hindi" }], error: null },
          "departments.select": {
            data: [
              { id: "fin", name: "Finance", built_in_key: null },
              { id: "off", name: "Office", built_in_key: "office" },
            ],
            error: null,
          },
        },
      }) as never,
      SCHOOL,
      "gupta",
    );

  it("check 1: names Mrs Gupta's Hindi in 7-B and 6-B's Class teacher post, in that order", async () => {
    expect(await read([row("class_teacher", { ref: "s6b" }), row("lesson", { ref: "g7b", group_id: "g7b" })])).toEqual([
      { kind: "lesson", lesson: "Hindi, 7-B" },
      { kind: "classTeacher", section: "6-B" },
    ]);
  });

  it("check 8: names Mr Verma's headship of Finance and its Payslips job", async () => {
    expect(await read([row("job", { ref: "j1", title: "Payslips", dept_id: "fin" }), row("head", { ref: "m1", dept_id: "fin" })])).toEqual([
      { kind: "head", dept: "Finance" },
      { kind: "job", title: "Payslips", dept: "Finance" },
    ]);
  });

  it("names the Office as the Office, and lists nothing when nothing points at them (the day itself is check 3, on a real database)", async () => {
    expect(await read([row("head", { ref: "m2", dept_id: "off" })])).toEqual([{ kind: "head", dept: "the Office" }]);
    expect(await read([])).toEqual([]);
  });
});

describe("what Mrs Sharma's last day, taken back, gave back of the clubs she was in charge of (#1791)", () => {
  const charge = (id: string, group: string) => ({
    id,
    staff_id: "sharma",
    code: "club_in_charge",
    section_id: null,
    class_level_id: null,
    subject_id: null,
    class_level_ids: null,
    department_ids: null,
    student_group_id: group,
    valid_from: "2026-04-01",
    valid_to: "2026-12-10",
  });
  const end = (id: string, last_change: string, removed_row: unknown = null) => ({ kind: "responsibility", row_id: id, last_change, head_stays_ended: false, removed_row });
  const readBack = (ends: ReturnType<typeof end>[], charges: ReturnType<typeof charge>[]) =>
    readGivenBack(
      createMockSupabase({
        responses: {
          "staff_leaving_ends.select": { data: ends, error: null },
          // One page of them, then nothing.
          "responsibility_assignments.select": (chain) => ({ data: chain.some((c) => c.method === "range" && c.args[0] === 0) ? charges : [] }),
          "student_groups.select": {
            data: [
              { id: "chess", kind: "club", name: "Chess Club", closed_on: "2026-12-15" },
              { id: "football", kind: "team", name: "Football", closed_on: null },
            ],
          },
        },
      }) as never,
      SCHOOL,
      "sharma",
      "2026-12-23T06:00:00Z",
      new Map([["club_in_charge", "Club or activity in-charge"]]),
    );

  it("says the Chess Club, closed since, has closed, and that someone else holds the Football team, which runs", async () => {
    expect(await readBack([end("a", "taken"), end("b", "taken")], [charge("a", "chess"), charge("b", "football")])).toEqual([
      { label: "Club or activity in-charge, Chess Club", change: "taken", headStaysEnded: false, groupClosed: true },
      { label: "Club or activity in-charge, Football", change: "taken", headStaysEnded: false },
    ]);
  });

  it("says so too of one that was to begin after her last day, which the last day had taken away", async () => {
    expect(await readBack([end("a", "taken", { row: charge("a", "chess") })], [])).toEqual([
      { label: "Club or activity in-charge, Chess Club", change: "taken", headStaysEnded: false, groupClosed: true },
    ]);
  });
});

// Harsh, 26 December 2026: a person is in only one of the Office, Finance, HR and IT, a teacher in none, the admin in the Office alone.
describe("why an old place in a department stays ended after a last day is cleared", () => {
  const DEPARTMENTS = { office: { name: "Office", built_in_key: "office" }, finance: { name: "Finance", built_in_key: "finance" }, medical: { name: "Medical", built_in_key: "medical" } };
  type Key = keyof typeof DEPARTMENTS;
  const place = (id: string, key: Key, valid_from: string, valid_to: string | null) => ({ id, department_id: key, valid_from, valid_to, departments: DEPARTMENTS[key] });
  /** Another person's place and another school's, which an unfiltered read would bring in too. */
  const NOT_HERS = [
    { ...place("rao", "office", "2026-04-01", null), staff_id: "rao", school_id: SCHOOL },
    { ...place("elsewhere", "office", "2026-04-01", null), staff_id: "gupta", school_id: "another-school" },
  ];
  const asked = (rows: Record<string, unknown>[]) => (chain: { method: string; args: unknown[] }[]) => ({
    data: rows.filter((r) => chain.every((c) => (c.method === "eq" ? r[c.args[0] as string] === c.args[1] : c.method === "in" ? (c.args[1] as unknown[]).includes(r[c.args[0] as string]) : true))),
  });
  const readBack = (role: string, places: ReturnType<typeof place>[], removed: { key: Key; from: string } | null = null) =>
    readGivenBack(
      createMockSupabase({
        responses: {
          "staff_leaving_ends.select": {
            data: [
              {
                kind: "department",
                row_id: "old",
                last_change: "taken",
                head_stays_ended: false,
                ended_to: "2026-12-10",
                removed_row: removed ? { row: { id: "old", department_id: removed.key, valid_from: removed.from } } : null,
              },
            ],
            error: null,
          },
          "department_members.select": asked([...NOT_HERS, ...places.map((p) => ({ ...p, staff_id: "gupta", school_id: SCHOOL }))]),
          "departments.select": { data: removed ? [{ id: removed.key, ...DEPARTMENTS[removed.key] }] : [] },
          "staff.select": { data: { role } },
        },
      }) as never,
      SCHOOL,
      "gupta",
      "2026-12-23T06:00:00Z",
      new Map(),
    );
  const old = place("old", "finance", "2026-04-01", "2026-12-10");
  const said = { label: "their place in Finance", change: "taken", headStaysEnded: false, dept: "Finance" };

  it("names the Office that Mrs Gupta was put in since, and a teacher's or the admin's kind of account", async () => {
    expect(await readBack("office", [old, place("new", "office", "2026-12-15", null)])).toEqual([{ ...said, inOther: "the Office" }]);
    expect(await readBack("teacher", [old])).toEqual([{ ...said, keptOut: "teacher" }]);
    expect(await readBack("admin", [old])).toEqual([{ ...said, keptOut: "admin" }]);
  });

  it("keeps saying she was put back in Finance by hand when she was, and never blames Medical or a place in the Office that had ended", async () => {
    expect(await readBack("office", [old, place("again", "finance", "2026-12-15", null), place("medical", "medical", "2026-04-01", null)])).toEqual([said]);
    expect(await readBack("office", [old, place("past", "office", "2025-04-01", "2026-03-31")])).toEqual([said]);
  });

  it("never blames a place in the Office that ended on the very day her place in Finance did, since hers would have come back only for the day after", async () => {
    expect(await readBack("office", [old, place("past", "office", "2026-04-01", "2026-12-10")])).toEqual([said]);
    expect(await readBack("office", [old, place("past", "office", "2026-04-01", "2026-12-11")])).toEqual([{ ...said, inOther: "the Office" }]);
  });

  it("blames neither Medical, nor somebody else's place in the Office, nor one at another school", async () => {
    expect(await readBack("office", [old, place("medical", "medical", "2026-04-01", null)])).toEqual([said]);
  });

  it("says so too of a place that was to begin after her last day, which the last day had taken away", async () => {
    expect(await readBack("office", [place("new", "office", "2026-12-15", null)], { key: "finance", from: "2027-01-01" })).toEqual([{ ...said, inOther: "the Office" }]);
  });
});
