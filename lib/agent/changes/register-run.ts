/**
 * The server's half of a register card (./register.ts holds the pure half):
 * making exactly the approved marks, and undoing them. Each mark is made by
 * the register's own action, markAttendance(), under the person's own
 * sign-in in the school of the address, so the database decides exactly as
 * for a tap on the register (who takes the register, the seven days, the
 * child placed in the Section that day, who marked it).
 *
 * A child whose mark is already the one asked for is left alone. If one
 * mark is refused, the marks already made for this card are put back
 * before the card says it failed, so a failed card changed nothing.
 *
 * Undo looks at every mark first. If anyone changed one since (another
 * mark, a note, or set again), every mark is left as it is and the person
 * is told so. Otherwise a child who had a mark is marked as before, and a
 * child who had none is unmarked through takeBackAttendanceMark()
 * (migration 20261104210000).
 *
 * The actions and the read are handed in, so the tests run without a
 * database.
 */

import { markAttendance, takeBackAttendanceMark } from "@/app/actions/attendance";
import { isAttendanceStatus, type AttendanceStatus } from "@/lib/attendance/register";
import { readData } from "@/lib/supabase/read-guard";
import type { ServerSupabase } from "../tools/context";
import type { ChangeContext, ChangeRuntime, JsonObject } from "./carry-out";
import { RegisterMarks, registerSummary } from "./register";

/** A child's mark on the day, as the register holds it now. */
export type MarkNow = { id: string; status: AttendanceStatus; notes: string | null; markedAt: string | null };

export type RegisterActions = {
  mark: typeof markAttendance;
  takeBack: typeof takeBackAttendanceMark;
  /** The marks of these children in the Section on the day, by child. */
  read(db: ServerSupabase, where: { sectionId: string; day: string; studentIds: readonly string[] }): Promise<Map<string, MarkNow>>;
};

export async function readMarks(db: ServerSupabase, where: { sectionId: string; day: string; studentIds: readonly string[] }): Promise<Map<string, MarkNow>> {
  const rows =
    readData(
      await db
        .from("attendance")
        .select("id, student_id, status, notes, marked_at")
        .eq("section_id", where.sectionId)
        .eq("day", where.day)
        .in("student_id", [...where.studentIds]),
    ) ?? [];
  const marks = new Map<string, MarkNow>();
  for (const r of rows) {
    if (isAttendanceStatus(r.status)) marks.set(r.student_id, { id: r.id, status: r.status, notes: r.notes, markedAt: r.marked_at });
  }
  return marks;
}

const REAL: RegisterActions = { mark: markAttendance, takeBack: takeBackAttendanceMark, read: readMarks };

/** One mark Rahat made, as its change step keeps it for Undo. */
type Made = { studentId: string; name: string; markId: string; status: AttendanceStatus; markedAt: string; notes: string | null; was: AttendanceStatus | null };

// The words a person reads speak of attendance, never of "marks", which in a
// school are a test's (lib/agent/briefing.ts says the same to Rahat).
const WORDS = {
  nothing: "The register already shows this attendance, so nothing was changed.",
  refused: (name: string, why: string) => `Rahat couldn't mark ${name}: ${why}`,
  partial: "Some children were marked before that and could not be put back. Check the register.",
  lost: "Rahat can't find the attendance it marked.",
} as const;

function made(v: unknown): Made[] | null {
  if (!Array.isArray(v)) return null;
  const out: Made[] = [];
  for (const m of v) {
    if (m === null || typeof m !== "object") return null;
    const r = m as Record<string, unknown>;
    if (typeof r.studentId !== "string" || typeof r.markId !== "string" || typeof r.markedAt !== "string" || typeof r.status !== "string" || !isAttendanceStatus(r.status)) return null;
    const was = r.was === null ? null : typeof r.was === "string" && isAttendanceStatus(r.was) ? r.was : undefined;
    if (was === undefined) return null;
    out.push({ studentId: r.studentId, name: typeof r.name === "string" ? r.name : "", markId: r.markId, status: r.status, markedAt: r.markedAt, notes: typeof r.notes === "string" ? r.notes : null, was });
  }
  return out;
}

export function registerRuntime(actions: RegisterActions = REAL): ChangeRuntime {
  /** Puts each child back as they were: marked as before, or unmarked. Answers whether every one went back, and whether any had changed since. */
  async function putBack(ctx: ChangeContext, sectionId: string, day: string, marks: readonly Made[]): Promise<{ ok: true; changedSince: boolean } | { ok: false; words: string }> {
    let changedSince = false;
    for (const m of marks) {
      if (m.was === null) {
        const back = await actions.takeBack(ctx.slug, { markId: m.markId });
        if (!back.ok) return { ok: false, words: back.error };
        if (back.outcome === "changed_since") changedSince = true;
      } else {
        const back = await actions.mark(ctx.slug, { sectionId, studentId: m.studentId, day, status: m.was });
        if (!back.ok) return { ok: false, words: back.error };
      }
    }
    return { ok: true, changedSince };
  }

  return {
    async carryOut(final, ctx) {
      const parsed = RegisterMarks.safeParse(final);
      if (!parsed.success) return { ok: false, reason: "not_valid", words: "The children or their marks were not right." };
      const { sectionId, section, day, marks } = parsed.data;
      const ids = marks.map((m) => m.studentId);
      const before = await actions.read(ctx.db, { sectionId, day, studentIds: ids });
      const toMake = marks.filter((m) => before.get(m.studentId)?.status !== m.status);
      if (toMake.length === 0) return { ok: false, reason: "nothing_to_change", words: WORDS.nothing };

      const done: typeof toMake = [];
      for (const m of toMake) {
        const result = await actions.mark(ctx.slug, { sectionId, studentId: m.studentId, day, status: m.status });
        if (result.ok) {
          done.push(m);
          continue;
        }
        // Put back what this card already marked, so a failed card changed nothing.
        if (done.length > 0) {
          const now = await actions.read(ctx.db, { sectionId, day, studentIds: done.map((d) => d.studentId) });
          const undo: Made[] = done.flatMap((d) => {
            const n = now.get(d.studentId);
            return n && n.markedAt ? [{ studentId: d.studentId, name: d.name, markId: n.id, status: n.status, markedAt: n.markedAt, notes: n.notes, was: before.get(d.studentId)?.status ?? null }] : [];
          });
          const back = undo.length === done.length ? await putBack(ctx, sectionId, day, undo) : ({ ok: false, words: "" } as const);
          if (!back.ok || back.changedSince) return { ok: false, reason: "partly_done", words: `${WORDS.refused(m.name, result.error)} ${WORDS.partial}` };
        }
        return { ok: false, reason: "refused", words: WORDS.refused(m.name, result.error) };
      }

      // What the register holds now, for Undo to compare with.
      let now: Map<string, MarkNow>;
      try {
        now = await actions.read(ctx.db, { sectionId, day, studentIds: done.map((d) => d.studentId) });
      } catch {
        now = new Map();
      }
      const kept: Made[] = done.flatMap((d) => {
        const n = now.get(d.studentId);
        return n && n.markedAt ? [{ studentId: d.studentId, name: d.name, markId: n.id, status: n.status, markedAt: n.markedAt, notes: n.notes, was: before.get(d.studentId)?.status ?? null }] : [];
      });
      const beforeState: JsonObject = { sectionId, day, marks: done.map((d) => ({ studentId: d.studentId, status: before.get(d.studentId)?.status ?? null })) };
      return {
        ok: true,
        summary: registerSummary(section, day, done),
        before: beforeState,
        after: { sectionId, section, day, marks: kept },
        undoWith: kept.length === done.length ? { sectionId, day, marks: kept } : { sectionId, day, marks: [] },
      };
    },

    async undo(change, ctx) {
      const sectionId = typeof change.undoWith?.sectionId === "string" ? change.undoWith.sectionId : null;
      const day = typeof change.undoWith?.day === "string" ? change.undoWith.day : null;
      const marks = made(change.undoWith?.marks);
      if (!sectionId || !day || !marks || marks.length === 0) return { ok: false, words: WORDS.lost };

      const now = await actions.read(ctx.db, { sectionId, day, studentIds: marks.map((m) => m.studentId) });
      const unchanged = marks.every((m) => {
        const n = now.get(m.studentId);
        return n !== undefined && n.id === m.markId && n.status === m.status && n.markedAt === m.markedAt && (n.notes ?? null) === (m.notes ?? null);
      });
      if (!unchanged) return { ok: true, outcome: "changed_since" };

      const back = await putBack(ctx, sectionId, day, marks);
      if (!back.ok) return { ok: false, words: back.words };
      return { ok: true, outcome: back.changedSince ? "changed_since" : "undone" };
    },
  };
}
