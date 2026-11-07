/**
 * The diary, for every member of staff: Rahat proposes an entry in the
 * person's own diary at this school (My memory), a promise with the day it
 * is due or a note, as a card. It writes nothing itself: the card waits for
 * Approve, Edit or Decline, and only an approved version is written, under
 * the person's own sign-in (lib/agent/changes/diary.ts, ./carry-out.ts in
 * that folder).
 *
 * An entry about a child, or about that child's parent, is filed under the
 * child, when the child is one the person may write about in their diary:
 * the same rule as My memory's (children_in_scope('pupils.details'), which
 * memory_about_checks enforces again when the entry is saved). When two
 * such children fit the name, Rahat asks which (the owner, 6 November 2026,
 * answering #622).
 *
 * The register's tools, the other half of the plan's "the register and the
 * diary" (pull request 9), are in ./register.ts. The reads are handed in, so
 * the tests run without a database.
 */

import { z } from "zod";
import { searchChildren, type ChildWithPlace, type Reader } from "@/app/[school]/students/read";
import { readData } from "@/lib/supabase/read-guard";
import { CARD_WAITING } from "../cards";
import { DIARY_TOOL, diaryChange, DiaryEntry } from "../changes/diary";
import { whereInWords } from "./children";
import type { ServerSupabase, StaffToolContext } from "./context";
import type { AnyRahatTool, RahatTool, ToolOutcome } from "./shape";

export type DiaryReads = {
  searchChildren: typeof searchChildren;
  /** Of these children, the ones the person may write about in their diary. */
  mayWriteAbout(db: ServerSupabase, schoolId: string, ids: string[]): Promise<Set<string>>;
};

/** The most rows one read answers (max_rows, supabase/config.toml, as on hosted). */
export const SCOPE_PAGE = 1000;

/**
 * Of these children, the ones the person may write about in their diary:
 * those children_in_scope('pupils.details') holds. A principal's reach can
 * be more than one read answers, so the list is read a page at a time until
 * a page comes back short. Pages of a list that has no order of its own can
 * shift between reads, so once there was more than one page, a child not
 * seen in them is asked about by itself (codes_for_child, the same rule for
 * one child), and none is wrongly left out.
 */
export async function childrenIMayWriteAbout(db: ServerSupabase, schoolId: string, ids: string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  const asked = new Set(ids);
  const mine = new Set<string>();
  let paged = false;
  for (let from = 0; ; from += SCOPE_PAGE) {
    const page = readData(await db.rpc("children_in_scope", { p_code: "pupils.details" }).range(from, from + SCOPE_PAGE - 1)) ?? [];
    for (const id of page) if (asked.has(id)) mine.add(id);
    if (page.length < SCOPE_PAGE) break;
    paged = true;
    if (mine.size === asked.size) break;
  }
  if (paged) {
    const unseen = ids.filter((id) => !mine.has(id));
    const codes = await Promise.all(unseen.map(async (id) => readData(await db.rpc("codes_for_child", { s: schoolId, p_student: id })) ?? []));
    unseen.forEach((id, i) => {
      if (codes[i]!.includes("pupils.details")) mine.add(id);
    });
  }
  return mine;
}

export const REAL_DIARY_READS: DiaryReads = { searchChildren, mayWriteAbout: childrenIMayWriteAbout };

/** A child as the card names them: "Aarav Sharma, 4-A", or the name alone when not in a Section today. */
export function childOnCard(c: Pick<ChildWithPlace, "name" | "place">): string {
  const named = c.place.kind === "in" ? `${c.name}, ${c.place.label}` : c.name;
  return named.length <= 120 ? named : `${named.slice(0, 119).trimEnd()}…`;
}

/** The child an entry or a reminder is filed under, from the name the person wrote, or why Rahat asks first. */
export type FiledUnder =
  | { ok: true; child: { studentId: string; about: string } | null; notFiled?: string }
  | { ok: false; outcome: ToolOutcome };

/**
 * The one child, among those the person may write about in their diary,
 * that the name fits: filed under them; none, filed under no child, said
 * so; more than one, Rahat asks which. Shared by the diary and reminders
 * (./reminders.ts), which keep the same rule.
 */
export async function childToFileUnder(ctx: StaffToolContext, reads: DiaryReads, name: string, what: "entry" | "reminder"): Promise<FiledUnder> {
  const reader: Reader = { supabase: ctx.db, schoolId: ctx.schoolId };
  const found = await reads.searchChildren(reader, name, ctx.today);
  if (found.more) {
    return {
      ok: false,
      outcome: {
        output: { notProposed: `More children are called "${name}" than Rahat can choose between. Ask the person for the child's full name or admission number.` },
        line: "Which child?",
      },
    };
  }
  const mine = await reads.mayWriteAbout(ctx.db, ctx.schoolId, found.children.map((c) => c.id));
  const fits = found.children.filter((c) => mine.has(c.id));
  if (fits.length > 1) {
    return {
      ok: false,
      outcome: {
        output: {
          whichChild: `More than one child fits "${name}". Ask the person which one, then propose again with that child's full name or admission number.`,
          children: fits.map((c) => ({ name: c.name, admissionNo: c.admissionNo, where: whereInWords(c.place) })),
        },
        line: "Which child?",
      },
    };
  }
  if (fits.length === 1) return { ok: true, child: { studentId: fits[0]!.id, about: childOnCard(fits[0]!) } };
  return { ok: true, child: null, notFiled: `No child called "${name}" is one this person may write about in their diary, so the ${what} is filed under no child.` };
}

type Input = { words: string; dueOn: string | null; child: string | null };

export function diaryTools(ctx: StaffToolContext, reads: DiaryReads = REAL_DIARY_READS): AnyRahatTool[] {
  const addToDiary: RahatTool<Input> = {
    name: DIARY_TOOL,
    does: "draft",
    description:
      "Proposes an entry in the person's own diary at this school, which only they read: a promise with the day it is due (\"Call Aarav's mother\", due 6 November 2026), or a note with no day. Use it when they ask Rahat to note something down, or to keep a promise with the day it is due. When they ask Rahat to remind them (\"remind me\"), use set_reminder instead. When the words are about a child, or a child's parent (\"Aarav's mother\"), give that child's name in child, as the person wrote it, and the entry is filed under the child; when it answers that more than one child fits, ask which. It writes nothing: the person sees a card and presses Approve, Edit or Decline. Write the words short, as the person would write them, in English.",
    input: z.object({
      words: z.string().min(1).max(500).describe("What to write in the diary, in the person's own voice"),
      dueOn: z.iso.date().nullable().describe("The day it is due, YYYY-MM-DD, for a promise; null for a note"),
      child: z
        .string()
        .trim()
        .min(1)
        .max(80)
        .nullable()
        .describe("The child the entry is about, or whose parent it is about, by name or admission number as the person wrote it; null when it is about no child"),
    }),
    async run(input) {
      const entry = DiaryEntry.safeParse({ words: input.words, dueOn: input.dueOn });
      if (!entry.success) return { output: { notProposed: "Give the words to write, and a due day as YYYY-MM-DD or null." }, line: "Nothing to propose" };
      if (entry.data.dueOn !== null && entry.data.dueOn < ctx.today) {
        return { output: { notProposed: `That day has passed (today is ${ctx.today}). Ask the person which day they mean.` }, line: "The day has passed" };
      }

      let proposal = entry.data;
      let notFiled: string | undefined;
      if (input.child) {
        const filed = await childToFileUnder(ctx, reads, input.child, "entry");
        if (!filed.ok) return filed.outcome;
        if (filed.child) proposal = { ...proposal, ...filed.child };
        notFiled = filed.notFiled;
      }
      return {
        output: { waiting: CARD_WAITING, ...(notFiled ? { notFiled } : {}) },
        line: "Card waiting: add to diary",
        card: { tool: DIARY_TOOL, title: diaryChange.title, proposal, cannotUndo: false },
      };
    },
  };
  return [addToDiary];
}
