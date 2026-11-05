// A month of Rahat jobs for NextGen's demo (#600; the Rahat bar plan, step
// 22; docs/rahat-bar.md, section 7). The demo video shows Rahat offering a teacher a
// skill on NextGen ("Keep as a skill … you did this the same way on 17 of
// the last 20 days"), and the offer comes only after a month of one job done
// the same way with Rahat's tools (migration
// 20261105120000_skills_from_habits.sql). NextGen's demo month
// (./demo-month.ts) holds page visits only, so here one Class teacher, 4-B's,
// gets a chat each school day of the demo: the teacher asked Rahat to mark
// the Section's register, Rahat read it, put it on a card, and the teacher
// approved it. On every sixth school day the teacher marks it on the
// register's page instead, so the job is steady without being every day.
// This is what section 9 of supabase/seed.sql does for the dev school's
// Sunita Teacher Test.
//
// The rows are made here and written through the connection the caller
// gives: ./demo-month.live.test.ts on NextGen's own stack (never
// production), and ./demo-month.integration.test.ts through the real nightly
// summary on a throwaway database.

import { registerSummary, REGISTER_TOOL } from "@/lib/agent/changes/register";
import { STEP_STOP } from "@/lib/agent/loop";
import type { AttendanceStatus } from "@/lib/attendance/register";
import { indiaTime, type SimYear } from "./simulated-year";

/** The Class teacher whose month the demo films Rahat's offer on: 4-B's. */
export const RAHAT_TEACHER = "class-teacher.4b@nextgen.test";

/** The routine the teacher's month makes, as habits' nightly summary keys it (its tools, every day). */
export const RAHAT_ROUTINE = "mark_register+section_attendance|*";

/**
 * The days the teacher marks the register with Rahat: the demo's school days, exam
 * days included as the register is, but every sixth, when the teacher marks it on
 * the register's page.
 */
export function rahatDays(days: SimYear["days"]): string[] {
  return days
    .filter((d) => d.kind === "school" || d.kind === "exam")
    .map((d) => d.date)
    .filter((_, i) => (i + 1) % 6 !== 0);
}

/** One child on the register that day, with the mark the teacher gave. */
export type RegisterChild = { studentId: string; name: string; status: AttendanceStatus };

/** One morning's job: a chat with one question, its answer and its steps. */
export type RahatJob = {
  day: string;
  title: string;
  askedAt: string;
  answeredAt: string;
  endedAt: string;
  question: string;
  answer: string;
  steps: { n: number; tool: string; does: "read" | "draft" | "change"; input: Record<string, unknown>; result: string; summary: string | null; doneAt: string }[];
};

const WORDS: Record<AttendanceStatus, string> = {
  present: "present",
  absent: "absent",
  approved_leave: "on approved leave",
  medical_leave: "on medical leave",
};

const later = (iso: string, seconds: number) => new Date(Date.parse(iso) + seconds * 1000).toISOString();

/** A person's words are at most 4,000 characters (rahat_messages_body_check): first names when whole names are longer. */
export const QUESTION_MAX = 4000;

function question(section: string, children: readonly RegisterChild[]): string {
  const said = (name: (c: RegisterChild) => string) => `Mark ${section}'s register: ${children.map((c) => `${name(c)} ${WORDS[c.status]}`).join(", ")}`;
  const whole = said((c) => c.name);
  return whole.length <= QUESTION_MAX ? whole : said((c) => c.name.split(" ")[0]!).slice(0, QUESTION_MAX).trimEnd();
}

/**
 * The teacher's job on one morning, as Rahat records it: they name each child, since a
 * teacher calls each child's name and Rahat never marks a Section at once
 * (tools/register.ts); Rahat reads the day's register (nobody marked yet),
 * drafts the card, and the teacher's Approve carries it out as the step after the
 * answer's own (card-records.ts), with the line "What Rahat did for you"
 * keeps (registerSummary).
 */
export function rahatRegisterJob(day: string, section: string, children: readonly RegisterChild[]): RahatJob {
  if (children.length === 0) throw new Error(`no child on ${section}'s register on ${day}`);
  const askedAt = new Date(indiaTime(day, 8, 10)).toISOString();
  const named = children.map((c) => ({ child: c.name, status: c.status }));
  return {
    day,
    title: `Mark ${section}'s register`,
    askedAt,
    answeredAt: later(askedAt, 20),
    endedAt: later(askedAt, 60),
    question: question(section, children),
    answer: `I have put ${section}'s register for today on a card for you to approve.`,
    steps: [
      {
        n: 1,
        tool: "section_attendance",
        does: "read",
        input: { section, from: day, to: day, child: null },
        result: `${section} on ${day}: 0 absent, ${children.length} not marked`,
        summary: null,
        doneAt: later(askedAt, 5),
      },
      {
        n: 2,
        tool: REGISTER_TOOL,
        does: "draft",
        input: { section, day, children: named },
        result: `Card waiting: ${children.length} ${children.length === 1 ? "child" : "children"} in ${section}`,
        summary: null,
        doneAt: later(askedAt, 15),
      },
      {
        n: STEP_STOP + 1,
        tool: REGISTER_TOOL,
        does: "change",
        input: {},
        result: "Done",
        summary: registerSummary(section, day, children),
        doneAt: later(askedAt, 60),
      },
    ],
  };
}

/** What a caller's connection needs: a query with numbered parameters. */
export type Query = (sql: string, params: unknown[]) => Promise<{ rows: Record<string, unknown>[] }>;

/** Writes the teacher's jobs, one chat, run, two messages and three steps each, as the Rahat bar would have. */
export async function writeRahatJobs(query: Query, schoolId: string, userId: string, jobs: readonly RahatJob[]): Promise<void> {
  for (const job of jobs) {
    const chat = (
      await query(
        `insert into public.rahat_chats (school_id, user_id, side, title, started_place, started_at, last_message_at)
         values ($1, $2, 'staff', $3, '/', $4, $5) returning id`,
        [schoolId, userId, job.title, job.askedAt, job.endedAt],
      )
    ).rows[0]!.id as string;
    const run = (
      await query(
        `insert into public.rahat_runs (school_id, user_id, side, chat_id, started_by, routed_by, kind, request_key, step_count, outcome, started_at, ended_at)
         values ($1, $2, 'staff', $3, 'asked', 'fixed', 'job', gen_random_uuid(), 2, 'done', $4, $5) returning id`,
        [schoolId, userId, chat, job.askedAt, job.endedAt],
      )
    ).rows[0]!.id as string;
    await query(
      `insert into public.rahat_messages (school_id, chat_id, n, author, body, run_id, sent_at)
       values ($1, $2, 1, 'person', $3, $4, $5), ($1, $2, 2, 'rahat', $6, $4, $7)`,
      [schoolId, chat, job.question, run, job.askedAt, job.answer, job.answeredAt],
    );
    for (const s of job.steps) {
      await query(
        `insert into public.rahat_steps (school_id, run_id, n, tool, does, input, result, summary, done_at)
         values ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, $9)`,
        [schoolId, run, s.n, s.tool, s.does, JSON.stringify(s.input), s.result, s.summary, s.doneAt],
      );
    }
  }
}
