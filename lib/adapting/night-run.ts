/**
 * The nightly run on Rahat's clock (docs/adapting-plan.md, sections 5.3 and
 * 7; capability 6, A6). N7's night.ts and night-batch.ts do the thinking with
 * no database and no clock; this file gives them both.
 *
 * Every quarter of an hour from 8 PM to 9 AM in India, the database's
 * rahat-night job calls /api/clock/night (migration 20261127200000), which
 * calls runNightClock. Each call:
 *
 * 1. From 8 PM to 5 AM, keeps the night of every case with something new
 *    since its last saved night, and not yet sent tonight, exactly as it was
 *    read (case_night_runs), because the answer names the case's rows by
 *    short names only that copy can turn back into rows; then sends the
 *    nights kept as one Message Batch. A night is kept before it is sent, so
 *    one the table refuses is never paid for, and a batch that could not be
 *    sent goes again with the next call. A case is sent once a night: a case
 *    with nothing new at 8 PM goes in a later call's batch once something
 *    comes in, but what comes in after a case was read waits for the next
 *    night.
 * 2. Reads each batch sent tonight. Once one has ended, each night is saved
 *    into its case in one go (case_night_save), recorded as failed with why,
 *    or marked to be asked again directly. From 5 AM a batch still running
 *    is asked to stop, so what it had not reached comes back to be asked
 *    again.
 * 3. Asks directly, as single calls, the nights to be asked again: at most
 *    two tries each, a few at a time, and only early in the call, so the
 *    morning's questions and the owner's brief are not a day late.
 *
 * Before a case's night is kept, the case's copy in Supermemory is brought
 * up to date and searched for what lies near each new source in meaning
 * (case-copy.ts, A7), which the night reads as hints; with no copy, or no
 * time left for it in this call, the night goes without them.
 *
 * A night still open from an earlier evening is recorded as failed, out of
 * time. Nothing is sent to anyone: questions go out in the morning, after
 * the owner has seen them (A9). For the server only.
 */

import { hasAnythingNew, type FindingRef, type NightCase, type NightFinding, type NightQuestion, type NightResult, type NightSource, type NightThought, type NightUsage, thinkNight } from "./night";
import { collectNights, startNights, type SentBefore } from "./night-batch";
import { caseDocuments, onboardingCopy, relatedFor, syncCaseCopy } from "./case-copy";
import type { MemoryCopy } from "@/lib/memory/copy.mjs";
import type { createAdminClient } from "@/lib/supabase/admin";

type Admin = ReturnType<typeof createAdminClient>;

/** India's offset from UTC, in minutes: the clock's hours are the school's. */
const INDIA_MINUTES = 330;
/** Nights are sent from this hour of the evening... */
export const SEND_FROM_HOUR = 20;
/** ...until this hour of the morning, when a batch still running is stopped and what it did not answer is asked directly. */
export const LAST_SAFE_HOUR = 5;
/** After this hour nothing more is done for the night (the database stops calling). */
export const DONE_HOUR = 9;
/** Direct calls for one night, at most. */
export const MAX_ATTEMPTS = 2;
/** Direct calls started in one call of the clock, at most. */
export const DIRECT_PER_CALL = 5;
/**
 * How long one call of the clock may start work on the case's copy in
 * Supermemory before it sends the nights without more of it. A call already
 * running is not cut short (each waits at most 15 seconds, tried twice), so
 * this stays well inside the minute after which no direct call is started.
 */
export const COPY_BUDGET_MS = 25_000;

export type NightPhase = "send" | "late" | "idle";

/**
 * Where the clock stands in India's time: the evening the night belongs to
 * ("YYYY-MM-DD"), and whether nights may still be sent (from 8 PM to 5 AM),
 * only finished (5 AM to 9 AM), or neither.
 */
export function indiaClock(now: Date): { nightOn: string; phase: NightPhase } {
  const local = new Date(now.getTime() + INDIA_MINUTES * 60_000);
  const hour = local.getUTCHours();
  const today = local.toISOString().slice(0, 10);
  const yesterday = new Date(local.getTime() - 86_400_000).toISOString().slice(0, 10);
  if (hour >= SEND_FROM_HOUR) return { nightOn: today, phase: "send" };
  if (hour < LAST_SAFE_HOUR) return { nightOn: yesterday, phase: "send" };
  if (hour < DONE_HOUR) return { nightOn: yesterday, phase: "late" };
  return { nightOn: yesterday, phase: "idle" };
}

/** The day of a moment in India, "YYYY-MM-DD". */
export function indiaDay(at: string): string {
  return new Date(new Date(at).getTime() + INDIA_MINUTES * 60_000).toISOString().slice(0, 10);
}

/** One case as case_night_read() returns it. */
export type CaseRead = {
  /** The database's moment of the read: what is added after it is the next night's. */
  read_at?: string;
  people: { id: string; name: string; role: string; stopped: boolean }[];
  sources: {
    id: string;
    kind: NightSource["kind"];
    person_id: string | null;
    received_at: string;
    /** When it came into the case, which is later than received_at for a note about an earlier day. */
    added_at: string;
    title: string | null;
    body: string | null;
    replies_to: string[];
  }[];
  findings: {
    id: string;
    source_id: string;
    sentence: string;
    kind: NightFinding["kind"];
    page: number | null;
    outcome: NightFinding["outcome"];
    place: string | null;
    same_as: string | null;
    added_at: string;
    /** The night that wrote or sorted it; null for one no night has sorted yet. */
    night_id: string | null;
  }[];
  questions: { id: string; person_id: string; body: string; sent_at: string | null; answered: boolean; withdrawn: boolean }[];
  contradictions: { about: string; finding_ids: string[] }[];
};

/**
 * The night of one case, as N7 reads it. What a removed person said, and
 * the findings of a removed source, are left out (the database already left
 * out removed people and sources and struck findings), and so are questions
 * to a removed person and links to anything left out. A source is new when
 * it was added to the case after the last saved night read the case (a note
 * typed today about an earlier day included), or when it has a finding no
 * night has sorted yet that was added since (a document read after that
 * night); the night's own findings are not new again the next evening.
 * `since` is null before the first night, when everything is new.
 */
export function nightCaseFrom(read: CaseRead, schoolName: string, nightOn: string, since: string | null): NightCase {
  const after = (at: string) => since === null || new Date(at).getTime() > new Date(since).getTime();
  const people = new Set(read.people.map((p) => p.id));
  const sources = read.sources.filter((s) => s.person_id === null || people.has(s.person_id));
  const sourceIds = new Set(sources.map((s) => s.id));
  const findingRows = read.findings.filter((f) => sourceIds.has(f.source_id));
  const findingIds = new Set(findingRows.map((f) => f.id));
  const questionRows = read.questions.filter((q) => people.has(q.person_id));
  const questionIds = new Set(questionRows.map((q) => q.id));
  const readSince = new Set(findingRows.filter((f) => f.night_id === null && after(f.added_at)).map((f) => f.source_id));

  const state = (q: CaseRead["questions"][number]): NightQuestion["state"] =>
    q.answered ? "answered" : q.withdrawn ? "withdrawn" : q.sent_at !== null ? "asked" : "waiting";

  return {
    schoolName,
    nightOf: nightOn,
    people: read.people.map((p) => ({ id: p.id, name: p.name, role: p.role, stopped: p.stopped })),
    sources: sources.map((s) => ({
      id: s.id,
      kind: s.kind,
      personId: s.person_id,
      receivedAt: indiaDay(s.received_at),
      title: s.title,
      text: s.kind === "email_answer" || s.kind === "owner_note" ? s.body : null,
      repliesTo: s.replies_to.filter((id) => questionIds.has(id)),
      isNew: after(s.added_at) || readSince.has(s.id),
    })),
    findings: findingRows.map((f) => ({
      id: f.id,
      sourceId: f.source_id,
      sentence: f.sentence,
      kind: f.kind,
      page: f.page,
      outcome: f.outcome,
      place: f.place,
      sameAs: f.same_as !== null && findingIds.has(f.same_as) ? f.same_as : null,
    })),
    questions: questionRows.map((q) => ({
      id: q.id,
      personId: q.person_id,
      text: q.body,
      state: state(q),
      askedOn: q.sent_at === null ? null : indiaDay(q.sent_at),
    })),
    contradictions: read.contradictions
      .map((c) => ({ about: c.about, findingIds: c.finding_ids.filter((id) => findingIds.has(id)) }))
      .filter((c) => c.findingIds.length >= 2),
  };
}

/** A text cut to what the case keeps, by characters as the database counts them, trimmed. */
function clip(text: string, max: number): string {
  const chars = Array.from(text.trim());
  return chars.length <= max ? chars.join("") : chars.slice(0, max).join("").trim();
}

/** A text cut as clip does, or null when nothing is left. */
function clipOrNull(text: string | null | undefined, max: number): string | null {
  if (text === null || text === undefined) return null;
  const out = clip(text, max);
  return out === "" ? null : out;
}

/** The longest each part may be, from the case's own checks (migration 20261124010000, and 20261127200000 for a question's unsure). */
const LIMIT = { sentence: 2000, words: 8000, unsure: 2000, gapWhy: 1000, about: 1000, body: 2000, why: 500, questionUnsure: 1000, briefLine: 500 } as const;
/** The finding notes kept in the brief, at most: a long night's are still well inside the brief's 256 KB. */
const MAX_TO_LOOK_AT = 200;

type Ref = { id: string } | { new: number };
const ref = (r: FindingRef | null): Ref | null => (r === null ? null : r.kind === "case" ? { id: r.id } : { new: r.index });

/**
 * What case_night_save() takes for one night: the brief (with what tonight's
 * sorting was unsure of and what the checks left out, for the morning), and
 * the night's changes with every text clipped to the case's limits, so that
 * one long sentence never fails a whole night. A new finding whose sentence
 * is left empty keeps its place with no source, so the database keeps
 * nothing for it and later references to it name nothing.
 */
export function saveArgs(thought: NightThought): { brief: Record<string, unknown>; thought: Record<string, unknown> } {
  const lines = (list: string[]) => list.map((line) => clip(line, LIMIT.briefLine)).filter((line) => line !== "");
  const toLookAt = thought.sorted
    .filter((s) => s.unsure !== null && s.unsure.trim() !== "")
    .slice(0, MAX_TO_LOOK_AT)
    .map((s) => ({ findingId: s.findingId, unsure: clip(s.unsure!, LIMIT.briefLine) }));
  const brief = {
    learned: lines(thought.brief.learned),
    contradicted: lines(thought.brief.contradicted),
    stillOpen: lines(thought.brief.stillOpen),
    cannotDo: lines(thought.brief.cannotDo),
    toLookAt,
    dropped: thought.dropped,
  };
  const sorting = (outcome: string, place: string | null, gapWhy: string | null) => ({
    outcome,
    place: outcome === "fits" ? place : null,
    gap_why: outcome === "gap" ? clipOrNull(gapWhy, LIMIT.gapWhy) : null,
  });
  return {
    brief,
    thought: {
      new_findings: thought.newFindings.map((f) => {
        const sentence = clip(f.sentence, LIMIT.sentence);
        return {
          source_id: sentence === "" ? null : f.sourceId,
          kind: f.kind,
          sentence,
          words: clip(f.words, LIMIT.words),
          unsure: clipOrNull(f.unsure, LIMIT.unsure),
          ...sorting(f.outcome, f.place, f.gapWhy),
          same_as: ref(f.sameAs),
        };
      }),
      sorted: thought.sorted.map((s) => ({ finding_id: s.findingId, ...sorting(s.outcome, s.place, s.gapWhy), same_as: ref(s.sameAs) })),
      contradictions: thought.contradictions
        .map((c) => ({ about: clip(c.about, LIMIT.about), findings: c.findings.map(ref) }))
        .filter((c) => c.about !== ""),
      answered: thought.answered.map((a) => ({ question_id: a.questionId, source_id: a.sourceId })),
      withdrawn: thought.withdrawn.map((w) => ({ question_id: w.questionId, why: clipOrNull(w.why, LIMIT.why) })),
      questions: thought.questions
        .map((q) => ({
          person_id: q.personId,
          body: clip(q.text, LIMIT.body),
          why: clipOrNull(q.why, LIMIT.why),
          unsure: clipOrNull(q.unsure, LIMIT.questionUnsure),
          about: q.about.map(ref),
        }))
        .filter((q) => q.body !== ""),
    },
  };
}

/** What one call of the night's clock did, as counts. */
export type NightClockOutcome = {
  phase: NightPhase;
  nightOn: string;
  /** Nights sent in a batch in this call. */
  sent: number;
  /** Nights saved into their case. */
  saved: number;
  /** Nights marked to be asked again directly. */
  toAsk: number;
  /** Direct calls started. */
  asked: number;
  /** Nights recorded as failed. */
  failed: number;
  /** Steps that could not be done (a read or a write that failed); the next call tries again. */
  errors: number;
  /** True when no model key is set: nothing can be sent or asked. */
  noKey: boolean;
};

type RunRow = { id: string; case_id: string; batch_id: string | null; night: NightCase; attempts: number };

/**
 * One call of the night's clock. Never throws: what it could not do it
 * counts, and the next call (a quarter of an hour later) tries again.
 * `stopStartingAt` is the moment after which no direct call is started, so
 * the route can answer before its time runs out.
 */
export async function runNightClock(
  db: Admin,
  now: Date = new Date(),
  stopStartingAt: number = Date.now() + 60_000,
  copy: MemoryCopy | null = onboardingCopy(),
): Promise<NightClockOutcome> {
  const { nightOn, phase } = indiaClock(now);
  const copyUntil = Math.min(stopStartingAt, Date.now() + COPY_BUDGET_MS);
  const out: NightClockOutcome = { phase, nightOn, sent: 0, saved: 0, toAsk: 0, asked: 0, failed: 0, errors: 0, noKey: !process.env.ANTHROPIC_API_KEY };
  try {
    await endEarlierNights(db, phase === "idle" ? nextDay(nightOn) : nightOn, out);
    if (phase === "idle") return out;
    if (phase === "send") await sendTonight(db, nightOn, now, out, copy, copyUntil);
    await collectTonight(db, nightOn, phase === "late", out);
    if (Date.now() < stopStartingAt) await askDirectly(db, nightOn, out);
  } catch (e) {
    console.error("[night-run] the night's step failed:", e instanceof Error ? e.message : "unknown error");
    out.errors++;
  }
  return out;
}

function nextDay(day: string): string {
  return new Date(new Date(`${day}T00:00:00Z`).getTime() + 86_400_000).toISOString().slice(0, 10);
}

/** A night of an earlier evening still sent or to be asked is out of time: the morning it was for has passed. */
async function endEarlierNights(db: Admin, nightOn: string, out: NightClockOutcome): Promise<void> {
  const ended = await db
    .from("case_night_runs")
    .update({ state: "failed", reason: "out_of_time", ended_at: new Date().toISOString() })
    .lt("night_on", nightOn)
    .in("state", ["sent", "to_ask"])
    .select("id");
  if (ended.error) {
    console.error("[night-run] ending earlier nights failed:", ended.error.code, ended.error.message);
    out.errors++;
    return;
  }
  out.failed += ended.data.length;
}

/**
 * Keeps the night of every case with something new, not yet sent tonight,
 * then sends the nights kept and not yet in a batch as one batch.
 */
async function sendTonight(db: Admin, nightOn: string, now: Date, out: NightClockOutcome, copy: MemoryCopy | null, copyUntil: number): Promise<void> {
  if (out.noKey) return;
  const cases = await db.rpc("case_night_cases");
  if (cases.error) {
    console.error("[night-run] listing the cases failed:", cases.error.code, cases.error.message);
    out.errors++;
    return;
  }
  const already = await db.from("case_night_runs").select("id, case_id, state, batch_id").eq("night_on", nightOn);
  if (already.error) {
    console.error("[night-run] reading tonight's nights failed:", already.error.code, already.error.message);
    out.errors++;
    return;
  }
  const sentTonight = new Set(already.data.map((r) => r.case_id));
  // Nights an earlier call kept whose batch could not be sent go first, in a batch of their own: Anthropic may have
  // made their batch although the reply never came back, and startNights finds it only by its size (#1100).
  const unsent = already.data.filter((r) => r.state === "sent" && r.batch_id === null).map((r) => r.id);
  // Tonight's batches Rahat holds, so a failed send never takes one of them for other nights.
  const known = new Set(already.data.map((r) => r.batch_id).filter((id): id is string => id !== null));
  if (unsent.length > 0) {
    const kept = await db.from("case_night_runs").select("id, case_id, night, sent_at").in("id", unsent);
    if (kept.error) {
      console.error("[night-run] reading the nights not yet sent failed:", kept.error.code, kept.error.message);
      out.errors++;
    } else if (kept.data.length > 0) {
      const earlier = new Map(kept.data.map((r) => [r.case_id, { runId: r.id, night: r.night as unknown as NightCase }]));
      const since = kept.data.map((r) => r.sent_at).sort()[0]!;
      const found = await sendBatch(db, earlier, out, { since, known: [...known] });
      if (found !== null) known.add(found);
    }
  }
  const toSend = new Map<string, { runId: string; night: NightCase }>();
  for (const c of cases.data) {
    if (sentTonight.has(c.case_id)) continue;
    const read = await db.rpc("case_night_read", { p_case: c.case_id });
    if (read.error) {
      console.error("[night-run] reading a case failed:", read.error.code, read.error.message);
      out.errors++;
      continue;
    }
    const got = read.data as unknown as CaseRead;
    const asRead = nightCaseFrom(got, c.school_name, nightOn, c.since);
    if (!hasAnythingNew(asRead)) continue;
    // The copy first, then the night's hints. Rows sent now may take a
    // minute to be searchable; the search is for putting a new source beside
    // what came in on earlier days, which earlier nights sent. Neither stops
    // the night: with no copy, or no time left, it goes as it was read.
    if (Date.now() < copyUntil) await syncCaseCopy(copy, c.school_id, caseDocuments(asRead, c.case_id), copyUntil);
    const night = Date.now() < copyUntil ? await relatedFor(copy, c.school_id, asRead, copyUntil) : asRead;
    // Kept one at a time before anything is sent: a night the table refuses is left out alone, and never paid for.
    const kept = await db
      .from("case_night_runs")
      .insert({ case_id: c.case_id, school_id: c.school_id, night_on: nightOn, night: night as never, sent_at: got.read_at ?? now.toISOString(), state: "sent" })
      .select("id")
      .single();
    if (kept.error) {
      console.error("[night-run] keeping a night failed:", kept.error.code, kept.error.message);
      out.errors++;
      continue;
    }
    toSend.set(c.case_id, { runId: kept.data.id, night });
  }
  await sendBatch(db, toSend, out, { known: [...known] });
}

/**
 * Sends kept nights as one batch and records the batch on each; what could
 * not be sent goes again with the next call. Returns the batch's id, or null.
 */
async function sendBatch(db: Admin, toSend: Map<string, { runId: string; night: NightCase }>, out: NightClockOutcome, sentBefore: SentBefore): Promise<string | null> {
  if (toSend.size === 0) return null;
  const requests = [...toSend].map(([customId, { night }]) => ({ customId, night }));
  const started = await startNights(requests, undefined, undefined, sentBefore);
  for (const s of started.skipped) {
    if (s.reason === "too_big") await fail(db, { id: toSend.get(s.customId)!.runId } as RunRow, "too_big", undefined, undefined, false, out);
  }
  if (!started.ok) {
    // What was kept goes again with the next call; from 5 AM it is asked directly.
    if (started.reason !== "nothing_to_send") {
      console.error(`[night-run] sending tonight's batch failed: ${started.reason}`);
      out.errors++;
    }
    return null;
  }
  const inBatch = await db
    .from("case_night_runs")
    .update({ batch_id: started.batchId })
    .in("id", started.sent.map((id) => toSend.get(id)!.runId))
    .eq("state", "sent")
    .is("batch_id", null)
    .select("id");
  if (inBatch.error) {
    console.error("[night-run] recording tonight's batch failed:", inBatch.error.code, inBatch.error.message);
    out.errors++;
    return started.batchId;
  }
  out.sent += inBatch.data.length;
  return started.batchId;
}

/** Reads every batch sent tonight; a batch that has ended has each of its nights saved, failed or marked to be asked again. */
async function collectTonight(db: Admin, nightOn: string, stopIfRunning: boolean, out: NightClockOutcome): Promise<void> {
  if (out.noKey) return;
  const open = await db.from("case_night_runs").select("id, case_id, batch_id, night, attempts").eq("night_on", nightOn).eq("state", "sent");
  if (open.error) {
    console.error("[night-run] reading tonight's batches failed:", open.error.code, open.error.message);
    out.errors++;
    return;
  }
  const byBatch = new Map<string, RunRow[]>();
  for (const r of open.data as unknown as RunRow[]) {
    if (r.batch_id !== null) byBatch.set(r.batch_id, [...(byBatch.get(r.batch_id) ?? []), r]);
    // From 5 AM a night kept but never sent in a batch is asked directly.
    else if (stopIfRunning) await markToAsk(db, r, "not_sent", out);
  }
  for (const [batchId, rows] of byBatch) {
    const byCase = new Map(rows.map((r) => [r.case_id, r]));
    const result = await collectNights(batchId, new Map(rows.map((r) => [r.case_id, r.night])), stopIfRunning);
    if (result.state === "failed") {
      out.errors++;
      continue;
    }
    if (result.state !== "ended") continue;
    for (const night of result.nights) {
      const row = byCase.get(night.customId);
      if (row === undefined) continue;
      if ("read" in night) await finish(db, row, night.read, true, out);
      else await markToAsk(db, row, night.again, out);
    }
  }
}

/** Asks directly, a few at a time, the nights tonight's batches did not answer. */
async function askDirectly(db: Admin, nightOn: string, out: NightClockOutcome): Promise<void> {
  if (out.noKey) return;
  const open = await db
    .from("case_night_runs")
    .select("id, case_id, batch_id, night, attempts")
    .eq("night_on", nightOn)
    .eq("state", "to_ask")
    .order("sent_at")
    .limit(DIRECT_PER_CALL);
  if (open.error) {
    console.error("[night-run] reading the nights to ask failed:", open.error.code, open.error.message);
    out.errors++;
    return;
  }
  const asking: RunRow[] = [];
  for (const row of open.data as unknown as RunRow[]) {
    if (row.attempts >= MAX_ATTEMPTS) {
      await fail(db, row, "no_answer", undefined, undefined, false, out);
      continue;
    }
    // Counted before the call, so a call cut off with the route still counts.
    const counted = await db.from("case_night_runs").update({ attempts: row.attempts + 1 }).eq("id", row.id).eq("state", "to_ask").select("id");
    if (counted.error || counted.data.length === 0) {
      if (counted.error) {
        console.error("[night-run] counting a direct call failed:", counted.error.code, counted.error.message);
        out.errors++;
      }
      continue;
    }
    asking.push(row);
  }
  out.asked += asking.length;
  await Promise.all(asking.map(async (row) => finish(db, row, await thinkNight(row.night), false, out)));
}

/** Saves a night that was read, or records why it failed. */
async function finish(db: Admin, row: RunRow, read: NightResult, inBatch: boolean, out: NightClockOutcome): Promise<void> {
  if (!read.ok) {
    // A direct call the API refused or cut off (nothing answered, nothing
    // paid) stays to be asked while it has a try left: "twice at most" is
    // two calls, not one call and a give-up. row.attempts is the count read
    // before this call, which askDirectly has already counted.
    if (!inBatch && read.reason === "failed" && read.usage === undefined && row.attempts + 1 < MAX_ATTEMPTS) {
      await keepToAsk(db, row, out);
      return;
    }
    await fail(db, row, read.reason, read.model, read.usage, inBatch, out);
    return;
  }
  const args = saveArgs(read.thought);
  const saved = await db.rpc("case_night_save", {
    p_run: row.id,
    p_brief: args.brief as never,
    p_thought: args.thought as never,
    p_model: read.model,
    p_input: read.usage.inputTokens,
    p_output: read.usage.outputTokens,
    p_in_batch: inBatch,
  });
  if (saved.error) {
    console.error("[night-run] saving a night failed:", saved.error.code, saved.error.message);
    await fail(db, row, "not_saved", read.model, read.usage, inBatch, out);
    return;
  }
  out.saved++;
}

async function fail(db: Admin, row: RunRow, reason: string, model: string | undefined, usage: NightUsage | undefined, inBatch: boolean, out: NightClockOutcome): Promise<void> {
  const done = await db
    .from("case_night_runs")
    .update({
      state: "failed",
      reason,
      ended_at: new Date().toISOString(),
      model: model ?? null,
      input_tokens: usage?.inputTokens ?? null,
      output_tokens: usage?.outputTokens ?? null,
      in_batch: usage === undefined ? null : inBatch,
    })
    .eq("id", row.id)
    .in("state", ["sent", "to_ask"])
    .select("id");
  if (done.error) {
    console.error("[night-run] recording a failed night failed:", done.error.code, done.error.message);
    out.errors++;
    return;
  }
  out.failed += done.data.length;
}

/** Leaves a night to be asked again on a later call, saying why the last try did not answer. */
async function keepToAsk(db: Admin, row: RunRow, out: NightClockOutcome): Promise<void> {
  const kept = await db.from("case_night_runs").update({ reason: "failed" }).eq("id", row.id).eq("state", "to_ask").select("id");
  if (kept.error) {
    console.error("[night-run] keeping a night to ask again failed:", kept.error.code, kept.error.message);
    out.errors++;
  }
}

async function markToAsk(db: Admin, row: RunRow, reason: string, out: NightClockOutcome): Promise<void> {
  const marked = await db.from("case_night_runs").update({ state: "to_ask", reason }).eq("id", row.id).eq("state", "sent").select("id");
  if (marked.error) {
    console.error("[night-run] marking a night to ask again failed:", marked.error.code, marked.error.message);
    out.errors++;
    return;
  }
  out.toAsk += marked.data.length;
}
