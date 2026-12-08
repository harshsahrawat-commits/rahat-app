import { describe, expect, it } from "vitest";
import type { RequestSummary } from "@/lib/requests/read";
import type { StaffActor } from "@/lib/school/staff-actor";
import { readHandlerNames, readJoining } from "./office-today-read";

type Row = Record<string, unknown>;

/**
 * A stand-in database that answers the reads readJoining makes and, like
 * PostgREST (max_rows = 1000 in supabase/config.toml), hands back at most
 * 1,000 rows a read without saying so.
 */
function fakeSupabase(tables: Record<string, Row[]>) {
  return {
    from(table: string) {
      const filters: ((r: Row) => boolean)[] = [];
      let order: string | null = null;
      let from = 0;
      let to = Infinity;
      const q = {
        select: () => q,
        eq: (c: string, v: unknown) => (filters.push((r) => r[c] === v), q),
        neq: (c: string, v: unknown) => (filters.push((r) => r[c] !== v), q),
        gt: (c: string, v: string) => (filters.push((r) => String(r[c]) > v), q),
        lte: (c: string, v: string) => (filters.push((r) => String(r[c]) <= v), q),
        in: (c: string, vs: unknown[]) => (filters.push((r) => vs.includes(r[c])), q),
        is: (c: string, v: unknown) => (filters.push((r) => (r[c] ?? null) === v), q),
        order: (c: string) => ((order = c), q),
        range: (a: number, b: number) => ((from = a), (to = b), q),
        then(resolve: (v: { data: Row[]; error: null }) => unknown) {
          let rows = (tables[table] ?? []).filter((r) => filters.every((f) => f(r)));
          if (order) rows = [...rows].sort((a, b) => String(a[order!]).localeCompare(String(b[order!])));
          // The database's own order without an "order": here, newest rows first, so a cut drops the oldest places.
          else rows = [...rows].sort((a, b) => String(b.id ?? "").localeCompare(String(a.id ?? "")));
          rows = rows.slice(from, Math.min(to + 1, from + 1000));
          return Promise.resolve({ data: rows, error: null }).then(resolve);
        },
      };
      return q;
    },
  };
}

describe("Which children the office's box says join the school, when the week before a session is long", () => {
  it("in the week before 1 April does not say a child promoted from 8-A who has been at the school since Nursery joins 9-B, and still names the one new child, even when their places pass 1,000 rows", async () => {
    const today = "2027-03-27";
    const enrollments: Row[] = [];
    const students: Row[] = [];
    let id = 0;
    const pad = (n: number) => String(n).padStart(6, "0");
    // 100 children in Classes 8 to 12, each with 11 places since Nursery and a promotion on 1 April 2027: 1,200 rows.
    for (let c = 0; c < 100; c += 1) {
      const sid = `old-${c}`;
      students.push({ id: sid, school_id: "s", full_name: `Old child ${c}`, archived_at: null });
      for (let y = 0; y < 11; y += 1) {
        enrollments.push({ id: pad(id++), school_id: "s", student_id: sid, admission_id: `adm-${sid}`, section_id: "old", valid_from: `${2016 + y}-04-01`, status: "promoted" });
      }
      enrollments.push({ id: `z${pad(id++)}`, school_id: "s", student_id: sid, admission_id: `adm-${sid}`, section_id: "9b", valid_from: "2027-04-01", status: "active" });
    }
    // Riya Sharma joins 5-A on 1 April: her only place.
    students.push({ id: "riya", school_id: "s", full_name: "Riya Sharma", archived_at: null });
    enrollments.push({ id: `z${pad(id++)}`, school_id: "s", student_id: "riya", admission_id: "adm-riya", section_id: "5a", valid_from: "2027-04-01", status: "active" });
    const supabase = fakeSupabase({
      enrollments,
      students,
      sections: [
        { id: "9b", school_id: "s", name: "B", class_levels: { name: "Class 9", short_name: "9" } },
        { id: "5a", school_id: "s", name: "A", class_levels: { name: "Class 5", short_name: "5" } },
      ],
    });
    const joining = await readJoining({ supabase, schoolId: "s" } as unknown as StaffActor, today);
    expect(joining.map((c) => c.name)).toEqual(["Riya Sharma"]);
  });
});

describe("The colleague the office's box names beside a family's message", () => {
  const handledBy = (claimedBy: string | null) => ({ recipient: { claimedBy } }) as unknown as RequestSummary;
  const actor = (supabase: ReturnType<typeof fakeSupabase>) => ({ supabase, schoolId: "s", staffId: "mrs-gupta" }) as unknown as StaffActor;

  it("reads Mrs Das's name from this school's staff, once, and leaves out Mrs Gupta herself and the messages nobody is handling", async () => {
    const staff: Row[] = [
      { id: "mrs-das", school_id: "s", full_name: "  Mrs Das " },
      // Someone of another school with the same id, who must never be named here.
      { id: "mrs-das", school_id: "other", full_name: "Mrs Elsewhere" },
      { id: "mrs-gupta", school_id: "s", full_name: "Mrs Gupta" },
      { id: "no-name", school_id: "s", full_name: "  " },
    ];
    const names = await readHandlerNames(actor(fakeSupabase({ staff })), [handledBy("mrs-das"), handledBy("mrs-das"), handledBy("mrs-gupta"), handledBy(null), handledBy("no-name")]);
    expect([...names]).toEqual([["mrs-das", "Mrs Das"]]);
  });

  it("reads nothing when nobody is handling any of the messages", async () => {
    const reads: string[] = [];
    const supabase = { from: (table: string) => (reads.push(table), fakeSupabase({}).from(table)) };
    expect(await readHandlerNames(actor(supabase as never), [handledBy(null)])).toEqual(new Map());
    expect(reads).toEqual([]);
  });
});
