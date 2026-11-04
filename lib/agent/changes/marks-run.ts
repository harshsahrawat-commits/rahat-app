/**
 * The server's half of a marks card (./marks.ts holds the pure half): saving
 * exactly the approved marks, and undoing them. Each mark is saved by the
 * mark sheet's own action, saveMark(), under the person's own sign-in in the
 * school of the address, so the database decides exactly as for a mark typed
 * into the sheet (the group's teachers who enter marks, a test not yet
 * published, a mark within the maximum, a child of the group).
 *
 * A child whose mark is already the one asked for is left alone. If one mark
 * is refused, the marks already saved for this card are put back before the
 * card says it failed, so a failed card changed nothing.
 *
 * Undo looks at every mark first. If anyone changed one since (another mark,
 * a note, or saved again), every mark is left as it is and the person is
 * told so. Otherwise each child's mark goes back to what it was: the number,
 * absent, or none (saveMark with an empty mark, as clearing its box does).
 * A test published since refuses, in the sheet's own words.
 *
 * The action and the read are handed in, so the tests run without a
 * database.
 */

import { saveMark } from "@/app/actions/marks";
import { formatMarks, markValue } from "@/lib/marks/sheet";
import { readData } from "@/lib/supabase/read-guard";
import type { ServerSupabase } from "../tools/context";
import type { ChangeContext, ChangeRuntime } from "./carry-out";
import { SheetMarks, marksSummary, sameMark } from "./marks";

/** A child's mark on the test, as the sheet holds it now. */
export type SheetMarkNow = { id: string; mark: string | null; notes: string | null; updatedAt: string };

export type MarksActions = {
  save: typeof saveMark;
  /** The marks of these children on the test, by child. */
  read(db: ServerSupabase, where: { testId: string; studentIds: readonly string[] }): Promise<Map<string, SheetMarkNow>>;
};

/** A row's mark as the card keeps it: "18", "absent", or null for none. */
function asCardMark(row: { status: string; obtained_marks: number | null }): string | null {
  const v = markValue(row);
  return v.kind === "absent" ? "absent" : v.kind === "marks" ? formatMarks(v.value) : null;
}

export async function readSheetMarks(db: ServerSupabase, where: { testId: string; studentIds: readonly string[] }): Promise<Map<string, SheetMarkNow>> {
  const rows =
    readData(await db.from("marks").select("id, student_id, status, obtained_marks, notes, updated_at").eq("assessment_id", where.testId).in("student_id", [...where.studentIds])) ?? [];
  return new Map(rows.map((r) => [r.student_id, { id: r.id, mark: asCardMark(r), notes: r.notes, updatedAt: r.updated_at }] as const));
}

const REAL: MarksActions = { save: saveMark, read: readSheetMarks };

/** One mark Rahat saved, as its change step keeps it for Undo. */
type Saved = { studentId: string; name: string; markId: string; mark: string; updatedAt: string; was: string | null };

const WORDS = {
  nothing: "The mark sheet already shows these marks, so nothing was changed.",
  refused: (name: string, why: string) => `Rahat couldn't save ${name}'s mark: ${why}`,
  partial: "Some marks were saved before that and could not be put back. Check the mark sheet.",
  lost: "Rahat can't find the marks it saved.",
} as const;

const now = (m: SheetMarkNow | undefined) => m?.mark ?? null;

function saved(v: unknown): Saved[] | null {
  if (!Array.isArray(v)) return null;
  const out: Saved[] = [];
  for (const m of v) {
    if (m === null || typeof m !== "object") return null;
    const r = m as Record<string, unknown>;
    if (typeof r.studentId !== "string" || typeof r.markId !== "string" || typeof r.mark !== "string" || typeof r.updatedAt !== "string") return null;
    if (r.was !== null && typeof r.was !== "string") return null;
    out.push({ studentId: r.studentId, name: typeof r.name === "string" ? r.name : "", markId: r.markId, mark: r.mark, updatedAt: r.updatedAt, was: r.was });
  }
  return out;
}

export function marksRuntime(actions: MarksActions = REAL): ChangeRuntime {
  /** Puts each child's mark back as it was. Answers whether every one went back. */
  async function putBack(ctx: ChangeContext, testId: string, marks: readonly { studentId: string; was: string | null }[]): Promise<{ ok: true } | { ok: false; words: string }> {
    for (const m of marks) {
      const back = await actions.save(ctx.slug, { testId, studentId: m.studentId, mark: m.was ?? "" });
      if (!back.ok) return { ok: false, words: back.error };
    }
    return { ok: true };
  }

  return {
    async carryOut(final, ctx) {
      const parsed = SheetMarks.safeParse(final);
      if (!parsed.success) return { ok: false, reason: "not_valid", words: "The children or their marks were not right." };
      const { testId, test, group, marks } = parsed.data;
      const ids = marks.map((m) => m.studentId);
      const before = await actions.read(ctx.db, { testId, studentIds: ids });
      const toSave = marks.filter((m) => now(before.get(m.studentId)) !== sameMark(m.mark));
      if (toSave.length === 0) return { ok: false, reason: "nothing_to_change", words: WORDS.nothing };

      const done: typeof toSave = [];
      for (const m of toSave) {
        const result = await actions.save(ctx.slug, { testId, studentId: m.studentId, mark: sameMark(m.mark) });
        if (result.ok) {
          done.push(m);
          continue;
        }
        // Put back what this card already saved, so a failed card changed nothing.
        if (done.length > 0) {
          const back = await putBack(
            ctx,
            testId,
            done.map((d) => ({ studentId: d.studentId, was: now(before.get(d.studentId)) })),
          );
          if (!back.ok) return { ok: false, reason: "partly_done", words: `${WORDS.refused(m.name, result.error)} ${WORDS.partial}` };
        }
        return { ok: false, reason: "refused", words: WORDS.refused(m.name, result.error) };
      }

      // What the sheet holds now, for Undo to compare with.
      let after: Map<string, SheetMarkNow>;
      try {
        after = await actions.read(ctx.db, { testId, studentIds: done.map((d) => d.studentId) });
      } catch {
        after = new Map();
      }
      const kept: Saved[] = done.flatMap((d) => {
        const n = after.get(d.studentId);
        return n && n.mark !== null ? [{ studentId: d.studentId, name: d.name, markId: n.id, mark: n.mark, updatedAt: n.updatedAt, was: now(before.get(d.studentId)) }] : [];
      });
      return {
        ok: true,
        summary: marksSummary(test, group, done),
        before: { testId, marks: done.map((d) => ({ studentId: d.studentId, mark: now(before.get(d.studentId)) })) },
        after: { testId, test, group, marks: kept },
        undoWith: kept.length === done.length ? { testId, marks: kept } : { testId, marks: [] },
      };
    },

    async undo(change, ctx) {
      const testId = typeof change.undoWith?.testId === "string" ? change.undoWith.testId : null;
      const marks = saved(change.undoWith?.marks);
      if (!testId || !marks || marks.length === 0) return { ok: false, words: WORDS.lost };

      const current = await actions.read(ctx.db, { testId, studentIds: marks.map((m) => m.studentId) });
      const unchanged = marks.every((m) => {
        const n = current.get(m.studentId);
        return n !== undefined && n.id === m.markId && n.mark === m.mark && n.updatedAt === m.updatedAt;
      });
      if (!unchanged) return { ok: true, outcome: "changed_since" };

      const back = await putBack(ctx, testId, marks);
      if (!back.ok) return { ok: false, words: back.words };
      return { ok: true, outcome: "undone" };
    },
  };
}

