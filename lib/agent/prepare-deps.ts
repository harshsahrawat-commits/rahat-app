/**
 * The real reads and runs for what Rahat prepares when a member of staff
 * arrives (POST /api/rahat/due wires them): their replies (./prepare.ts
 * holds the rule) and, for whoever admits children, the office's answers to
 * families' questions about their points (./prepare-answers.ts).
 *
 * Everything is read under the person's own sign-in: their conversations
 * through the Messages pages' own read (lib/requests/read.ts), so only the
 * conversations they are a side of; their own waiting cards and their own
 * runs, by the row rules of `rahat_cards` and `rahat_runs`. The run is the
 * socket's, as for a question the person typed (staffAsker and ask), with
 * only the tools that read and the reply card (`draft_reply`): it looks
 * things up as the person may, and proposes the reply and nothing else.
 * The answers are read the same way, from the questions and schemes the
 * entry-level pages read and the school's calendar, and run with the reads
 * and the answer card (`answer_admission_question`) alone.
 */

import { familiesToPrepare, PREPARED_ANSWER_TOOL, type OpenAnswer } from "@/lib/admissions/prepared-answers";
import type { StepCode, StepDate } from "@/lib/admissions/entry-scheme-rules";
import { todayInIndia } from "@/lib/attendance/register";
import { readSchoolCalendars } from "@/lib/calendar/read";
import { conversationsToPrepare, PREPARED_REPLY_TOOL } from "@/lib/requests/prepared";
import { idBatches, readRequests, staffMe } from "@/lib/requests/read";
import { readData } from "@/lib/supabase/read-guard";
import { queryWindowEnd, type QueryRound } from "@/lib/waiting/admissions-items";
import type { PrepareDeps } from "./prepare";
import type { PrepareAnswersDeps } from "./prepare-answers";
import { ask, type Asker, type SocketDeps } from "./socket";
import type { AnyRahatTool } from "./tools";
import type { ServerSupabase } from "./tools/context";

/** The tools a preparation may use: every read, and its one card (the reply card, unless named). */
export function preparingTools(tools: readonly AnyRahatTool[], card: string = PREPARED_REPLY_TOOL): AnyRahatTool[] {
  return tools.filter((t) => t.does === "read" || t.name === card);
}

type Who = { db: ServerSupabase; asker: Asker; deps: SocketDeps; tools: AnyRahatTool[] };

export function realPrepareDeps(who: Who, mode: "on_arrival" | "while_away" = "on_arrival"): PrepareDeps {
  const { db, asker } = who;
  return {
    userId: asker.userId,
    async waiting() {
      if (!asker.staffId) return [];
      // Rahat prepares no reply to a question the person's own family wrote (#934).
      const requests = await readRequests(db, [asker.schoolId], await staffMe(db, asker.staffId));
      return conversationsToPrepare(requests, asker.staffId, todayInIndia());
    },
    async replyCards(requestIds) {
      // Every open conversation waiting on the person is named (#960), in batches so no address grows too long.
      const rows: { proposal: unknown; created_at: string }[] = [];
      const now = new Date().toISOString();
      for (const batch of idBatches(requestIds)) {
        const page =
          readData(
            await db
              .from("rahat_cards")
              .select("proposal, created_at")
              .eq("school_id", asker.schoolId)
              .eq("side", "staff")
              .eq("tool", PREPARED_REPLY_TOOL)
              .eq("status", "waiting")
              .gt("expires_at", now)
              .in("proposal->>requestId", batch),
          ) ?? [];
        rows.push(...page);
      }
      const newest = new Map<string, string>();
      for (const r of rows) {
        const id = (r.proposal as Record<string, unknown> | null)?.requestId;
        if (typeof id !== "string") continue;
        const was = newest.get(id);
        if (was === undefined || Date.parse(r.created_at) > Date.parse(was)) newest.set(id, r.created_at);
      }
      return newest;
    },
    async started(keys) {
      // A key per waiting conversation, in batches like the cards above.
      const found = new Set<string>();
      for (const batch of idBatches(keys)) {
        const rows = readData(await db.from("rahat_runs").select("request_key").eq("school_id", asker.schoolId).in("request_key", batch)) ?? [];
        for (const r of rows) found.add(r.request_key);
      }
      return found;
    },
    async run({ conversation, requestKey, words, title, note }) {
      let runId: string | null = null;
      for await (const event of ask(
        { asker, words, chatId: null, place: null, requestKey, tools: preparingTools(who.tools), ahead: { title, note, startedBy: mode, about: conversation.id } },
        who.deps,
      )) {
        if (event.type === "start") runId = event.runId;
      }
      return runId;
    },
  };
}

/** How many open questions one read takes; the oldest first, and a visit prepares only a few families. */
const QUESTIONS_READ = 500;

/** How many keys one read of the runs names, to keep its address short. */
const KEYS_PER_READ = 100;

export function realPrepareAnswersDeps(who: Who & { admits: boolean }, mode: "on_arrival" | "while_away" = "on_arrival"): PrepareAnswersDeps {
  const { db, asker } = who;
  return {
    async waiting() {
      if (!who.admits) return [];
      // Each question with its family's application, in one read (the address
      // names no list of ids, however many wait).
      const questions =
        readData(
          await db
            .from("admission_questions")
            .select("id, round, asked_at, admission_applications(id, reference, first_name, last_name, entry_scheme_id)")
            .eq("school_id", asker.schoolId)
            .is("answered_at", null)
            .order("asked_at")
            .limit(QUESTIONS_READ),
        ) ?? [];
      if (questions.length === 0) return [];
      const [steps, calendars] = await Promise.all([
        db.from("entry_scheme_steps").select("scheme_id, step, starts_on, ends_on").eq("school_id", asker.schoolId),
        readSchoolCalendars(db, asker.schoolId),
      ]);
      const stepRows = readData(steps) ?? [];
      const stepsOf = (schemeId: string | null): StepDate[] =>
        stepRows.filter((d) => d.scheme_id === schemeId).map((d) => ({ step: d.step as StepCode, startsOn: d.starts_on, endsOn: d.ends_on }));
      const open: OpenAnswer[] = questions.flatMap((q) => {
        const a = q.admission_applications;
        if (!a) return [];
        return [
          {
            id: q.id,
            applicationId: a.id,
            reference: a.reference,
            child: [a.first_name, a.last_name].filter(Boolean).join(" "),
            askedAt: q.asked_at,
            windowEnd: queryWindowEnd(stepsOf(a.entry_scheme_id), q.round as QueryRound),
          },
        ];
      });
      return familiesToPrepare(open, calendars, todayInIndia());
    },
    async answerCards(questionIds) {
      if (questionIds.length === 0) return new Set();
      // The person's own waiting answer cards are few (each expires in 7
      // days), and a window may hold hundreds of questions, too many to name
      // in one address: read them all and keep the ones asked about.
      const rows =
        readData(
          await db
            .from("rahat_cards")
            .select("proposal")
            .eq("school_id", asker.schoolId)
            .eq("side", "staff")
            .eq("tool", PREPARED_ANSWER_TOOL)
            .eq("status", "waiting")
            .gt("expires_at", new Date().toISOString()),
        ) ?? [];
      const asked = new Set(questionIds);
      return new Set(
        rows.flatMap((r) => {
          const id = (r.proposal as Record<string, unknown> | null)?.questionId;
          return typeof id === "string" && asked.has(id) ? [id] : [];
        }),
      );
    },
    async started(keys) {
      // A key per family due, so a busy window names many: a few hundred to a read.
      const found = new Set<string>();
      for (let i = 0; i < keys.length; i += KEYS_PER_READ) {
        const rows = readData(await db.from("rahat_runs").select("request_key").eq("school_id", asker.schoolId).in("request_key", keys.slice(i, i + KEYS_PER_READ))) ?? [];
        for (const r of rows) found.add(r.request_key);
      }
      return found;
    },
    async run({ requestKey, words, title, note }) {
      let runId: string | null = null;
      for await (const event of ask(
        { asker, words, chatId: null, place: null, requestKey, tools: preparingTools(who.tools, PREPARED_ANSWER_TOOL), ahead: { title, note, startedBy: mode } },
        who.deps,
      )) {
        if (event.type === "start") runId = event.runId;
      }
      return runId;
    },
  };
}
