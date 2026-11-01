import { describe, expect, it } from "vitest";
import { newNotesFrom, readNoteVersions, stillNews, type NoteVersion } from "./new-notes";

/**
 * Which notes on record are news to a teacher (the memory plan, Q3): the
 * rules, without a database. Who may read the notes is row-level security's
 * business (record_notes_read, covered by the tenant-isolation suite).
 */

const TODAY = "2026-11-10";
const ME = "staff-me";

function version(over: Partial<NoteVersion> = {}): NoteVersion {
  return {
    id: "v1",
    chain_id: "c1",
    replaces_id: null,
    replaced_at: null,
    student_id: "priya",
    writer_staff_id: "staff-ritu",
    writer_name: "Ritu Sharma",
    until_on: null,
    noted_at: "2026-11-09T05:00:00Z",
    ...over,
  };
}

describe("a colleague's note on a child's record", () => {
  it("is news, once, with its writer, its child and when it was written", () => {
    expect(newNotesFrom([version()], { staffId: ME, today: TODAY })).toEqual([
      { chainId: "c1", studentId: "priya", writerName: "Ritu Sharma", notedAt: "2026-11-09T05:00:00Z" },
    ]);
  });

  it("is never news to the person who wrote it", () => {
    expect(newNotesFrom([version({ writer_staff_id: ME })], { staffId: ME, today: TODAY })).toEqual([]);
  });

  it("is still news when its writer has left the school", () => {
    expect(newNotesFrom([version({ writer_staff_id: null })], { staffId: ME, today: TODAY })).toHaveLength(1);
  });

  it("stays the same news when it is corrected: one item, from when it was first written", () => {
    const first = version({ id: "v1", replaced_at: "2026-11-10T04:00:00Z" });
    const corrected = version({ id: "v2", replaces_id: "v1", noted_at: "2026-11-10T04:00:00Z" });
    expect(newNotesFrom([corrected, first], { staffId: ME, today: TODAY })).toEqual([
      { chainId: "c1", studentId: "priya", writerName: "Ritu Sharma", notedAt: "2026-11-09T05:00:00Z" },
    ]);
  });

  it("is old news when it was first written before the 30 days, even if corrected inside them", () => {
    // Only the correction is in the window: the read starts 31 days back.
    const corrected = version({ id: "v2", replaces_id: "v1", noted_at: "2026-11-05T04:00:00Z" });
    expect(newNotesFrom([corrected], { staffId: ME, today: TODAY })).toEqual([]);
  });

  it("leaves the list once it is marked no longer true", () => {
    expect(newNotesFrom([version({ until_on: "2026-11-10" })], { staffId: ME, today: TODAY })).toEqual([]);
  });

  it("is not about a child when it is on an application, so it is not told here", () => {
    expect(newNotesFrom([version({ student_id: null })], { staffId: ME, today: TODAY })).toEqual([]);
  });

  it("lists the newest first", () => {
    const older = version({ chain_id: "c1", noted_at: "2026-11-01T05:00:00Z" });
    const newer = version({ id: "v9", chain_id: "c2", noted_at: "2026-11-08T05:00:00Z" });
    expect(newNotesFrom([older, newer], { staffId: ME, today: TODAY }).map((n) => n.chainId)).toEqual(["c2", "c1"]);
  });
});

describe("how long a note stays news", () => {
  it("is 30 days counted in India: day 30 is in, day 31 is out", () => {
    expect(stillNews("2026-10-12T05:00:00Z", TODAY)).toBe(true); // 12 Oct is day 30
    expect(stillNews("2026-10-11T05:00:00Z", TODAY)).toBe(false); // day 31
  });

  it("counts the day it was written in India, not in UTC", () => {
    // 20:00 UTC on 11 October is 01:30 on 12 October in India: day 30.
    expect(stillNews("2026-10-11T20:00:00Z", TODAY)).toBe(true);
  });
});

describe("reading the versions", () => {
  /**
   * A stand-in for the database that answers at most `cap` rows at a time,
   * as the API does (supabase/config.toml, max_rows), and only the rows of
   * the children asked for, in the order and range asked for.
   */
  function capped(all: NoteVersion[], cap: number) {
    const asked: { children: string[]; from: number; to: number }[] = [];
    const supabase = {
      from: () => {
        let children: string[] = [];
        const q = {
          select: () => q,
          eq: () => q,
          gte: () => q,
          order: () => q,
          in: (_: string, ids: string[]) => ((children = ids), q),
          range: (from: number, to: number) => {
            asked.push({ children, from, to });
            const rows = all.filter((v) => children.includes(v.student_id!)).sort((a, b) => a.id.localeCompare(b.id));
            return Promise.resolve({ data: rows.slice(from, Math.min(to + 1, from + cap)), error: null });
          },
        };
        return q;
      },
    };
    return { supabase: supabase as unknown as Parameters<typeof readNoteVersions>[0], asked };
  }

  const many = (n: number, child: string) =>
    Array.from({ length: n }, (_, i) => version({ id: `${child}-${String(i).padStart(5, "0")}`, chain_id: `${child}-${i}`, student_id: child }));

  it("reads every version, page by page, when there are more than one read can answer", () => {
    const { supabase, asked } = capped(many(2345, "priya"), 1000);
    return readNoteVersions(supabase, { schoolId: "s", children: ["priya"], from: "2026-11-01" }).then((rows) => {
      expect(rows).toHaveLength(2345);
      expect(new Set(rows.map((r) => r.id)).size).toBe(2345);
      expect(asked.map((a) => a.from)).toEqual([0, 1000, 2000, 2345]);
    });
  });

  it("still reads every version when the cap is smaller than a page", () => {
    const { supabase } = capped(many(250, "priya"), 100);
    return readNoteVersions(supabase, { schoolId: "s", children: ["priya"], from: "2026-11-01" }).then((rows) => expect(rows).toHaveLength(250));
  });

  it("asks a hundred children at a time", () => {
    const children = Array.from({ length: 150 }, (_, i) => `child-${i}`);
    const { supabase, asked } = capped([...many(3, "child-0"), ...many(2, "child-149")], 1000);
    return readNoteVersions(supabase, { schoolId: "s", children, from: "2026-11-01" }).then((rows) => {
      expect(rows).toHaveLength(5);
      expect(asked.filter((a) => a.from === 0).map((a) => a.children.length)).toEqual([100, 50]);
    });
  });
});
