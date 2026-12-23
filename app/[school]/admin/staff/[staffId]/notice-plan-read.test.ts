import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type CallRecord, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { readNoticePlan } from "./notice-plan-read";

/**
 * The read behind the plan for the notice period (docs/leaving.md, "The plan
 * for the notice period"): what the plan is made from. Which rows the admin
 * may read is the database's rule, proven in the tenant-isolation suite; the
 * real-database cases there compare the plan with what apply_notice_plan()
 * accepts. Here, that the read asks for the rows those cases rely on.
 *
 * Mrs Gupta's last day is Thursday 31 December, so her classes are handed
 * over from Friday 1 January 2027. She teaches English to 3-A on Mondays in
 * Period 1 and to 3-B on Mondays in Period 2, and is 3-B's Class teacher.
 * Mr Verma teaches English to 4-A on Mondays in Period 3, so he is free for
 * both. Mr Das teaches 3-B Maths on Tuesdays in Period 1 and holds no post.
 */

const SCHOOL = "00000000-0000-4000-8000-000000000001";
const TODAY = "2026-11-30";

const arg = (chain: CallRecord[], method: string, column?: string) =>
  chain.find((c) => c.method === method && (column === undefined || c.args[0] === column))?.args;
const selected = (chain: CallRecord[]) => String(arg(chain, "select")?.[0] ?? "");

/** One page of rows, then none: the reads go on until a page comes back empty. */
const once = (rows: unknown[]) => (chain: CallRecord[]) => ({ data: (arg(chain, "range")?.[0] ?? 0) === 0 ? rows : [] });

const lesson = (id: string, staff: string, group: string, weekday: number, period: string) => ({
  id,
  period_id: period,
  weekday,
  teaching_group_id: group,
  staff_id: staff,
  room_id: null,
  valid_from: "2026-04-01",
  valid_to: null,
});
const LESSONS = [lesson("l1", "gupta", "g3a", 1, "p1"), lesson("l2", "gupta", "g3b", 1, "p2"), lesson("l3", "verma", "g4a", 1, "p3"), lesson("l4", "das", "gm3b", 2, "p1")];
const post = (staff: string, section: string, from: string, to: string | null = null) => ({ staff_id: staff, section_id: section, valid_from: from, valid_to: to });
const HER_POST = post("gupta", "s3b", "2026-04-01", "2026-12-31");

function responses(over: { posts?: unknown[]; substitutions?: unknown[] } = {}): MockResponses {
  return {
    "academic_sessions.select": { data: [{ id: "y26", name: "2026-27", starts_on: "2026-04-01", ends_on: "2027-03-31" }] },
    "timetable_periods.select": {
      data: [
        { id: "p1", name: "Period 1", starts_at: "08:00:00", ends_at: "08:40:00" },
        { id: "p2", name: "Period 2", starts_at: "08:40:00", ends_at: "09:20:00" },
        { id: "p3", name: "Period 3", starts_at: "09:20:00", ends_at: "10:00:00" },
      ],
    },
    // The session's lessons, and the lessons behind a substitution (asked for by id).
    "lessons.select": (chain) => (arg(chain, "in", "id") ? { data: LESSONS.filter((l) => (arg(chain, "in", "id")![1] as string[]).includes(l.id)) } : once(LESSONS)(chain)),
    "teaching_groups.select": once([
      { id: "g3a", kind: "whole_section", name: null, subject_id: "english", closed_on: null },
      { id: "g3b", kind: "whole_section", name: null, subject_id: "english", closed_on: null },
      { id: "g4a", kind: "whole_section", name: null, subject_id: "english", closed_on: null },
      { id: "gm3b", kind: "whole_section", name: null, subject_id: "maths", closed_on: null },
    ]),
    "sections.select": once([
      { id: "s3a", name: "A", class_level_id: "c3" },
      { id: "s3b", name: "B", class_level_id: "c3" },
      { id: "s4a", name: "A", class_level_id: "c4" },
    ]),
    "class_levels.select": once([
      { id: "c3", name: "Class 3", short_name: "3" },
      { id: "c4", name: "Class 4", short_name: "4" },
    ]),
    "subjects.select": once([
      { id: "english", name: "English" },
      { id: "maths", name: "Maths" },
    ]),
    "rooms.select": once([]),
    "teaching_group_sections.select": once([
      { teaching_group_id: "g3a", section_id: "s3a" },
      { teaching_group_id: "g3b", section_id: "s3b" },
      { teaching_group_id: "g4a", section_id: "s4a" },
      { teaching_group_id: "gm3b", section_id: "s3b" },
    ]),
    "staff.select": (chain) => {
      const people = [
        { id: "gupta", full_name: "Asha Gupta", email: null, role: "teacher", left_on: "2026-12-31", joined_on: null },
        { id: "verma", full_name: "Amit Verma", email: null, role: "teacher", left_on: null, joined_on: null },
        { id: "das", full_name: "Sunil Das", email: null, role: "teacher", left_on: null, joined_on: null },
        { id: "office", full_name: "Office", email: null, role: "admin", left_on: null, joined_on: null },
      ];
      // Her own row, asked for by id.
      if (arg(chain, "eq", "id")) return { data: people.find((p) => p.id === arg(chain, "eq", "id")![1]) ?? null };
      return once(people)(chain);
    },
    "responsibility_assignments.select": once(over.posts ?? [HER_POST]),
    "substitutions.select": (chain) => (selected(chain).includes("lesson_id") && arg(chain, "gte", "on_date")?.[1] === "2027-01-01" ? once(over.substitutions ?? [])(chain) : once([])(chain)),
    "notice_plan_changes.select": once([]),
    "school_settings.select": { data: [] },
  };
}

const read = async (r: MockResponses) => {
  const supabase = createMockSupabase({ user: { id: "u" }, responses: r });
  const page = await readNoticePlan(supabase as never, SCHOOL, "gupta", TODAY, []);
  return { page, calls: (supabase as unknown as { callsFor: (t: string) => CallRecord[] }).callsFor };
};

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("what the plan for Mrs Gupta's notice period is made from", () => {
  it("From Friday 1 January, Mr Verma takes 3-A and 3-B in his free periods and Mr Das is proposed as 3-B's next Class teacher", async () => {
    const { page } = await read(responses());
    expect(page.kind).toBe("plan");
    if (page.kind !== "plan") return;
    expect(page.plan.handoverOn).toBe("2027-01-01");
    expect(page.plan.groups.map((g) => [g.label, g.takenBy?.name ?? null])).toEqual([
      ["English, 3-A", "Amit Verma"],
      ["English, 3-B", "Amit Verma"],
    ]);
    expect(page.plan.nextClassTeacher).toEqual([{ sectionId: "s3b", label: "3-B", standIn: { staffId: "das", name: "Sunil Das", periodsAWeek: 1 } }]);
  });

  it("reads every Class teacher post that has not ended before her last day, also one the admin has named from Friday 15 January, and then proposes nobody for 3-B", async () => {
    const { page, calls } = await read(responses({ posts: [HER_POST, post("das", "s3b", "2027-01-15")] }));
    expect(page.kind === "plan" ? page.plan.nextClassTeacher : null).toEqual([]);
    // The plan's own read of the posts (other reads of the table, such as the staff list's, are not this one).
    const all = calls("responsibility_assignments");
    const at = all.findIndex((c) => c.method === "select" && String(c.args[0]).includes("valid_from"));
    const next = all.findIndex((c, i) => i > at && c.method === "select");
    const asked = all.slice(at, next === -1 ? undefined : next);
    expect(at).toBeGreaterThanOrEqual(0);
    expect(asked).toContainEqual(expect.objectContaining({ method: "or", args: ["valid_to.is.null,valid_to.gte.2026-12-31"] }));
    // No limit to posts that have begun by some day: a post from a later day must be seen.
    expect(asked.some((c) => c.method === "lte" && c.args[0] === "valid_from")).toBe(false);
  });

  it("counts Mr Verma busy on Mondays in Period 1 when he is booked to substitute Mrs Gupta's own 3-A lesson on Monday 4 January", async () => {
    const { page } = await read(responses({ substitutions: [{ id: "sub1", lesson_id: "l1", on_date: "2027-01-04", staff_id: "verma" }] }));
    expect(page.kind === "plan" ? page.plan.groups.find((g) => g.groupId === "g3a")?.takenBy : undefined).toBeNull();
  });
});

// Mrs Sharma is on leave from 1 December to 31 March and Apply gave Mr Verma her 4-A lesson on Mondays in Period 1,
// which is when Mrs Gupta's 3-A meets: only moving that lesson would let him take 3-A.
describe("a swap never moves a lesson a long leave's plan gave a colleague (#1766)", () => {
  const lent = (id: string, from = "2026-12-01") => ({ ...lesson(id, "verma", "g4a", 1, "p1"), valid_from: from, valid_to: "2027-03-31" });
  const change = { staff_id: "verma", teaching_group_id: "g4a", from_on: "2026-12-01", to_on: "2027-03-31", ended_on: null, lesson_ids: ["l3"] };
  const swapFor3A = async (running: unknown[], recorded: unknown[], changes: unknown[]) => {
    const { page } = await read({
      ...responses(),
      "lessons.select": (chain) => (arg(chain, "in", "id") ? { data: recorded } : once([LESSONS[0], LESSONS[1], ...running, LESSONS[3]])(chain)),
      "leave_plan_changes.select": once(changes),
    });
    return page.kind === "plan" ? (page.plan.groups.find((g) => g.groupId === "g3a")?.swap?.staffId ?? null) : "no plan";
  };

  it("offers the swap when the Period 1 lesson is Mr Verma's own", async () => {
    expect(await swapFor3A([lent("l3")], [], [])).toBe("verma");
  });

  it("offers none when Apply on Mrs Sharma's plan gave him that lesson", async () => {
    expect(await swapFor3A([lent("l3")], [lent("l3")], [change])).toBeNull();
  });

  it("offers none after that lesson's room changed, reading the recorded lesson that has ended by its id", async () => {
    const ended = { ...lent("l3"), valid_to: "2026-12-15" };
    expect(await swapFor3A([lent("l3b", "2026-12-16")], [ended], [change])).toBeNull();
  });
});

// Apply already gave Mr Verma 3-A on Mondays in Period 1, and Mrs Sharma's long leave's plan gave him 4-A in Period 3.
describe("the plan for the classes left counts what was already handed to Mr Verma (#1743)", () => {
  const handedLesson = (id: string, group: string, period: string) => ({ ...lesson(id, "verma", group, 1, period), valid_from: "2027-01-01" });
  const h1 = handedLesson("h1", "g3a", "p1");
  const applied = { id: "n1", kind: "group", teaching_group_id: "g3a", section_id: null, staff_id: "verma", from_on: "2027-01-01", last_change: "applied", made_lessons: ["h1"], whole_lessons: [] };
  const lentChange = { leave_staff_id: "sharma", staff_id: "verma", teaching_group_id: "g4a", from_on: "2026-12-01", to_on: "2027-03-31", ended_on: null, lesson_ids: ["l3"] };
  const lent = { ...lesson("l3", "verma", "g4a", 1, "p3"), valid_from: "2026-12-01", valid_to: "2027-03-31" };
  const taker3B = async (verma4A: unknown, recorded: unknown[], changes: unknown[]) => {
    const running = [LESSONS[1], h1, verma4A, LESSONS[3]];
    const { page } = await read({
      ...responses(),
      "lessons.select": (chain) => (arg(chain, "in", "id") ? { data: recorded } : once(running)(chain)),
      "notice_plan_changes.select": once([applied]),
      "leave_plan_changes.select": once(changes),
    });
    return page.kind === "plan" ? (page.plan.groups.find((g) => g.groupId === "g3b")?.takenBy?.staffId ?? null) : "no plan";
  };

  it("offers him 3-B when only the one class was handed to him", async () => {
    expect(await taker3B(LESSONS[2], [h1], [])).toBe("verma");
  });

  it("offers him nothing more on Mondays once two were, the school's most extra periods a day", async () => {
    expect(await taker3B(lent, [h1, lent], [lentChange])).toBeNull();
  });

  it("counts both when the admin has since given Mr Verma a class the long leave's plan gave Mr Das", async () => {
    expect(await taker3B(lent, [h1, lent], [{ ...lentChange, staff_id: "das" }])).toBeNull();
  });
});
