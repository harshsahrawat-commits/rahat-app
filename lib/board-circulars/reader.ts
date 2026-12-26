/**
 * The reader of a board circular (docs/board-circulars.md, "The reader"; the
 * plan the owner agreed on 31 October 2026): for each circular the watcher
 * kept (./watch.ts), one bounded Claude call reads Rahat's copy of the PDF and
 * writes the two plain lines, an account of it for the judgments, and the
 * sentence that gives its last date, word for word; JEV then answers the
 * typed questions about that account (./judgments.ts), and code reads the
 * date from the quote (./dates.ts) and decides. The reading is one row of
 * board_circular_readings.
 *
 * On Rahat's clock, as service_role, a few circulars a run, those not
 * tried yet first and then the oldest, only those kept in the last
 * KEPT_WAITING_DAYS days that have no reading yet, only in the READ_HOURS
 * hours from the watcher's own hour, and only while there is time. A circular with no copy (a link that is not a PDF) is shown
 * by its title alone and never read. Without ANTHROPIC_API_KEY nothing is
 * read; without TypeSafe's key the judgments fall back to what code can tell.
 *
 * Nothing here throws: a failed reading is logged and tried on the next run.
 * Only a failure of the circular's own counts against it: Claude refused it or
 * gave no usable answer. After READ_DAYS mornings of those it is left alone,
 * shown by its title. No credit, a bad key, too many calls or Anthropic being
 * down holds nothing against it: it waits for a later morning (#1812, where a
 * day without credit would have left every circular unread for good). No answer
 * in the full time may be either, so it is tried once a morning; own failures
 * and those together cost at most MOST_TRIES tries. One cut off sooner, because
 * the run was ending, counts for nothing; a run has time for one such at most. What each circular met is kept in the
 * run's clock_runs summary (misses, by a public circular's id), so no new table
 * is needed, and the one tried longest ago goes first, so none holds up the rest.
 */

import Anthropic, { AnthropicError, APIConnectionTimeoutError } from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import { CIRCULAR_EFFORT, DEFAULT_MODEL } from "@/lib/ai-models";
import { claudeFetch, noteClaudeFailure, type ClaudeTrouble } from "@/lib/claude-credit";
import type { Asker } from "@/lib/jev/system-one";
import { addDays, todayInIndia } from "@/lib/attendance/register";
import { actByFrom, datesIn } from "./dates";
import { decide, decideWithoutJudge, QUESTIONS, type Judged } from "./judgments";
import { BOARD_BUCKET, CHECK_FROM_HOUR, hourInIndia, MOST_A_DAY } from "./watch";

type Db = SupabaseClient<Database>;

/** The most circulars read in one run of the clock. */
export const READS_A_RUN = 5;

const SYSTEM_PROMPT = `You read a circular from India's Central Board of Secondary Education (CBSE) for the principal of a CBSE-affiliated school, who has two seconds to see whether it matters to her school.

Write in plain English, even when the circular is in Hindi or in both languages. Say only what the circular says; never add advice, opinion or anything it does not state.

- lines: exactly two short sentences, each under 25 words. The first says what the circular is about. The second says what it asks of schools and by when, with the date written out, or, when it asks nothing of schools, "For information: schools need do nothing." An invitation, an offer or a voluntary programme that schools may take up or leave asks nothing of schools; so does a report of something that has happened.
- account: a faithful plain account of the circular in at most 150 words: who it is for, which Classes, students or staff it concerns, what schools must do, any dates, and whether it is about examinations, marks or report cards.
- last_date_quote: the circular's own sentence or phrase, copied word for word, that holds the last date by which schools must do something, with that date written in it (for example "from 09.11.2026 to 19.12.2026", not "by the last date of the examinations"). When the date is in a table, copy the table's row. Null when the circular gives no such date. Never a date you worked out.`;

const ReadingSchema = z.object({
  lines: z.array(z.string()).describe("Exactly two short plain sentences."),
  account: z.string().describe("A faithful plain account, at most 150 words."),
  last_date_quote: z.string().nullable().describe("The circular's own words giving the last date for schools, or null."),
});

export type Lines = {
  summary: string;
  account: string;
  lastDateQuote: string | null;
  /** The tokens the reading took, for the cost the by-hand check reports. */
  usage?: { inputTokens: number; outputTokens: number };
};

/** The two lines as one summary: trimmed, the first two kept, within the table's 600 characters. */
export function summaryOf(lines: readonly string[]): string | null {
  const kept = lines.map((l) => l.replace(/\s+/g, " ").trim()).filter((l) => l !== "").slice(0, 2);
  if (kept.length === 0) return null;
  return kept.join("\n").slice(0, 600).trim();
}

/**
 * Why a reading gave no word on the circular itself: Claude could not be asked,
 * no answer came in the full time a reading may take ("slow"), or it was cut
 * off sooner because the clock's run was ending ("short").
 */
export type ReaderTrouble = ClaudeTrouble | "slow" | "short";
/** The troubles the next circular would meet too, so they end the hour's readings. */
const ENDS_THE_HOUR: ReadonlySet<ReaderTrouble | null> = new Set<ReaderTrouble>(["credit", "setup", "busy"]);

/** The longest one reading may take, and the shortest worth starting. */
export const READ_TIMEOUT_MS = 60_000;
export const SHORTEST_READ_MS = 20_000;
/** JEV's worst after a reading: 15 seconds, one retry after a short pause. */
export const JUDGE_WORST_MS = 35_000;
/** Room after the judgment to save the row. */
const SAVE_MS = 5_000;

/**
 * Claude reads one circular's PDF, within `timeoutMs` and with no retry, so a
 * reading never outlasts the clock's run. Null when Claude could not read this
 * circular; `trouble` when it could not be asked, or did not answer in time. The
 * reason is logged.
 */
export async function readCircularPdf(
  pdf: Uint8Array,
  circular: { title: string; publishedOn: string | null },
  timeoutMs: number = READ_TIMEOUT_MS,
): Promise<Lines | { trouble: ReaderTrouble } | null> {
  if (!process.env.ANTHROPIC_API_KEY) return null;
  try {
    const client = new Anthropic({ timeout: timeoutMs, maxRetries: 0, fetch: claudeFetch });
    const response = await client.messages.parse({
      model: DEFAULT_MODEL,
      // Two lines, an account and a quote, with room for the thinking before them.
      max_tokens: 4000,
      system: SYSTEM_PROMPT,
      messages: [
        {
          role: "user",
          content: [
            { type: "document", source: { type: "base64", media_type: "application/pdf", data: Buffer.from(pdf).toString("base64") } },
            { type: "text", text: `CBSE's list gives it as: "${circular.title}"${circular.publishedOn ? `, dated ${circular.publishedOn}` : ""}.\n\nRead the circular above.` },
          ],
        },
      ],
      output_config: { effort: CIRCULAR_EFFORT, format: zodOutputFormat(ReadingSchema) },
    });
    if (response.stop_reason === "refusal" || !response.parsed_output) return null;
    const out = response.parsed_output;
    const summary = summaryOf(out.lines);
    if (!summary) return null;
    const quote = out.last_date_quote?.trim() || null;
    return {
      summary,
      account: out.account.trim().slice(0, 2000),
      lastDateQuote: quote,
      usage: { inputTokens: response.usage.input_tokens, outputTokens: response.usage.output_tokens },
    };
  } catch (e) {
    console.error("[board-circulars] reading failed:", e instanceof Anthropic.APIError || e instanceof AnthropicError ? e.message : "unknown error");
    const trouble = noteClaudeFailure(e);
    // In the full time: a circular too long to read, or Anthropic hanging; the
    // error does not say which. In less, the next hour has the full time to give.
    if (e instanceof APIConnectionTimeoutError) return { trouble: timeoutMs < READ_TIMEOUT_MS ? "short" : "slow" };
    return trouble && { trouble };
  }
}

/** The judgments about Claude's account of the circular, JEV's when there is a judge. */
export async function judgeCircular(
  asker: Asker | null,
  circular: { title: string; publishedOn: string | null },
  lines: Lines,
): Promise<Judged> {
  const quoted = actByFrom(lines.lastDateQuote, circular.publishedOn);
  const judged = await judgeOrNot(asker, circular, lines, quoted);
  // The reader's own "For information" is the decision: a judge is not asked
  // to overrule the line the principal reads. The Classes stay the judge's.
  if (saysForInformation(lines.summary)) return { ...judged, action: "info", actBy: null };
  return judged;
}

/** The second of the two lines, or null when there is one. */
export function secondLine(summary: string): string | null {
  return summary.split("\n")[1]?.trim() || null;
}

/**
 * Whether the second line is the prompt's own words for a circular that asks
 * nothing of schools. Only those words count: "For information and necessary
 * action: ... by 21.10.2026" asks something, and keeps its deadline.
 */
export function saysForInformation(summary: string): boolean {
  return /^for information:\s*schools need do nothing\b/i.test(secondLine(summary) ?? "");
}

/**
 * The day to act by that the second line names, only when it names one date
 * or one span ("from 09.11.2026 to 19.12.2026", its last day). Two dates that
 * are not one span ("by 21 October 2026 for the examinations from 15 February
 * 2027") give none, since the later may be no deadline.
 */
export function secondLineActBy(line: string | null, publishedOn: string | null): string | null {
  if (!line) return null;
  const count = new Set(datesIn(line)).size;
  if (count === 1) return actByFrom(line, publishedOn);
  if (count === 2 && /\bfrom\b.*\b(to|till|until)\b/i.test(line)) return actByFrom(line, publishedOn);
  return null;
}

async function judgeOrNot(
  asker: Asker | null,
  circular: { title: string; publishedOn: string | null },
  lines: Lines,
  actBy: string | null,
): Promise<Judged> {
  if (!asker) return decideWithoutJudge(actBy);
  const state = { circular: { title: circular.title, dated: circular.publishedOn, account: lines.account } };
  try {
    // With a judge that reads it as asking by a date, a quote that holds no
    // date gives way to the date the second line names: both are the
    // circular's words read in code, never a date worked out. Without a judge
    // only the quote counts, since a second line's dates may be no deadline.
    return decide(await asker.ask(state, QUESTIONS), actBy ?? secondLineActBy(secondLine(lines.summary), circular.publishedOn));
  } catch (e) {
    console.error("[board-circulars] judging failed:", e instanceof Error ? e.message : "unknown error");
    return decideWithoutJudge(actBy);
  }
}

export type ReaderDeps = {
  read: typeof readCircularPdf;
  asker: Asker | null;
  now: () => Date;
  /** Start no reading at or after this time (ms since 1970). */
  stopBy: number;
  /** Every reading, its judgment and its row done by this time: the end of the clock's run, less a margin. */
  endBy: number;
};

export type ReaderClock = {
  read: number;
  /** Tries that gave no reading, whatever the reason. */
  failed: number;
  waiting: number;
  /** What each circular tried without a reading met, by its id: "own" is its own fault. Later runs count and order by these. */
  misses: Record<string, ReaderTrouble | "own">;
  /** The last trouble met, when there was one. */
  trouble: ReaderTrouble | null;
};

/**
 * The mornings a circular may fail by its own fault before it is left alone.
 * Also the days, counting the one it was kept, that a principal's lists wait
 * for its lines before showing it by its title (./items.ts).
 */
export const READ_DAYS = 2;
/** The days, counting the one it was kept, that a circular waits for a morning Claude can be asked. */
export const KEPT_WAITING_DAYS = 14;
/** The hours of the morning the reader runs, from the watcher's hour. */
export const READ_HOURS = 4;
/** The most tries one circular may cost: its own failures and the answers that did not come in time. */
export const MOST_TRIES = READ_DAYS * READ_HOURS;

export async function runReaderClock(db: Db, deps: ReaderDeps): Promise<ReaderClock> {
  const out: ReaderClock = { read: 0, failed: 0, waiting: 0, misses: {}, trouble: null };
  if (!process.env.ANTHROPIC_API_KEY && deps.read === readCircularPdf) return out;
  const hour = hourInIndia(deps.now());
  if (hour < CHECK_FROM_HOUR || hour >= CHECK_FROM_HOUR + READ_HOURS) return out;
  const today = todayInIndia(deps.now());
  const since = `${addDays(today, -(KEPT_WAITING_DAYS - 1))}T00:00:00+05:30`;
  const kept = await db
    .from("board_circulars")
    .select("id, title, published_on, file_path, board_circular_readings(id)")
    .not("file_path", "is", null)
    .gte("found_at", since)
    .order("found_at", { ascending: true })
    // Every one the watcher can keep in those days, the ones already read included.
    .limit(KEPT_WAITING_DAYS * MOST_A_DAY);
  if (kept.error) {
    console.error("[clock] reading CBSE's kept circulars failed:", kept.error.code, kept.error.message);
    return { ...out, failed: 1 };
  }
  const noReading = (kept.data ?? []).filter((c) => (c.board_circular_readings ?? []).length === 0);
  if (noReading.length === 0) return out;
  const tries = await earlierTries(db, since);
  // Without the earlier tries, one already left alone would be paid for again.
  if (!tries) return { ...out, failed: 1, waiting: noReading.length };
  const unread = noReading
    .filter((c) => mayTry(tries.get(c.id) ?? [], today))
    .sort((a, b) => lastTried(tries.get(a.id)) - lastTried(tries.get(b.id)));
  let asked = 0;
  for (const c of unread) {
    // What a reading may take: what is left of the run once the judgment and
    // the save are allowed for. Too little, and it waits for the next hour.
    const room = Math.min(READ_TIMEOUT_MS, deps.endBy - Date.now() - JUDGE_WORST_MS - SAVE_MS);
    if (ENDS_THE_HOUR.has(out.trouble) || asked >= READS_A_RUN || Date.now() >= deps.stopBy || room < SHORTEST_READ_MS) {
      out.waiting += 1;
      continue;
    }
    const file = await db.storage.from(BOARD_BUCKET).download(c.file_path!);
    if (file.error || !file.data) {
      console.error("[clock] opening a CBSE circular's copy failed:", file.error?.message ?? "no data");
      out.failed += 1;
      continue;
    }
    const circular = { title: c.title, publishedOn: c.published_on };
    asked += 1;
    const lines = await deps.read(new Uint8Array(await file.data.arrayBuffer()), circular, room);
    if (!lines) {
      out.failed += 1;
      out.misses[c.id] = "own";
      continue;
    }
    if ("trouble" in lines) {
      out.failed += 1;
      out.trouble = lines.trouble;
      out.misses[c.id] = lines.trouble;
      continue;
    }
    const judged = await judgeCircular(deps.asker, circular, lines);
    const saved = await db.from("board_circular_readings").insert({
      circular_id: c.id,
      summary: lines.summary,
      action: judged.action,
      act_by: judged.actBy,
      stages: judged.stages,
      every_class: judged.everyClass,
      about_assessment: judged.aboutAssessment,
      model: DEFAULT_MODEL,
      judgments: { ...judged.answers, last_date_quote: lines.lastDateQuote } as Json,
    });
    if (saved.error) {
      console.error("[clock] keeping a CBSE circular's reading failed:", saved.error.code, saved.error.message);
      out.failed += 1;
      // Paid for, and most likely refused for what it says: bounded like the circular's own.
      out.misses[c.id] = "own";
      continue;
    }
    out.read += 1;
  }
  return out;
}

type Try = { at: number; day: string; met: unknown };

/** Whether a circular may be tried again today, by what its earlier tries met. */
function mayTry(tries: readonly Try[], today: string): boolean {
  const counted = tries.filter((t) => t.met === "own" || t.met === "slow");
  const ownDays = new Set(counted.filter((t) => t.met === "own" && t.day < today).map((t) => t.day));
  return ownDays.size < READ_DAYS && counted.length < MOST_TRIES && !counted.some((t) => t.met === "slow" && t.day === today);
}

/** When a circular was last tried (ms), 0 when never. */
function lastTried(tries: readonly Try[] = []): number {
  return Math.max(0, ...tries.map((t) => t.at));
}

/** Each circular's tries that gave no reading, from the clock's runs since `since`; null when they cannot be read. */
async function earlierTries(db: Db, since: string): Promise<Map<string, Try[]> | null> {
  const runs = await db.from("clock_runs").select("started_at, misses:summary->boardReading->misses").gte("started_at", since);
  if (runs.error) {
    console.error("[clock] reading the circulars' earlier tries failed:", runs.error.code, runs.error.message);
    return null;
  }
  const tries = new Map<string, Try[]>();
  for (const run of runs.data ?? []) {
    const misses: unknown = run.misses;
    if (typeof misses !== "object" || misses === null) continue;
    const at = Date.parse(run.started_at);
    for (const [id, met] of Object.entries(misses)) tries.set(id, [...(tries.get(id) ?? []), { at, day: todayInIndia(new Date(at)), met }]);
  }
  return tries;
}

/** One word for the clock's run: failed when every reading tried failed. */
export function readerOutcome(r: ReaderClock): "ok" | "partial" | "failed" {
  if (r.failed === 0) return "ok";
  return r.read === 0 ? "failed" : "partial";
}
