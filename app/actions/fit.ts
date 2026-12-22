"use server";

/**
 * Fit my school's actions (docs/fit-my-school.md; decision cards D-0010 to
 * D-0012): the school's admin sends a request in her own words, Rahat reads
 * it, and she withdraws a request still with the Rahat team or answers the
 * team's question. Who is asking is re-read from her sign-in each time
 * (adminForAction and staffAsker, which call getUser), and every write goes
 * through her own session to the database's functions (migration
 * 20261223010000), which check again that she is the school's admin.
 *
 * Sending and reading are two calls, so the page can say "Sent" at once and
 * then that Rahat is reading it. The reading runs the Rahat bar's own agent
 * under her sign-in (lib/fit/reading.ts) and keeps what it found through
 * fit_request_read(): her own run, its waiting cards, or the protective rule.
 * Both are told the request's last change as the reading read it, so the
 * database keeps only a reading of the request as it stands (#1709). A
 * reading that does not finish, or that the database refuses because the
 * request moved on meanwhile, keeps nothing: fit_reading_failed() lets its
 * cards go, so none waits for her Approve outside a request, and the request
 * stays with the Rahat team (D-0011); one the team asked Rahat to prepare goes
 * back to them after a reading of it as it stands, so it is never left
 * waiting for a reading that was used up, and stays with Rahat when the team
 * changed its words meanwhile, so the page reads it again.
 */

import { staffAsker } from "@/lib/agent/ask";
import type { ServerSupabase } from "@/lib/agent/tools/context";
import { runReading } from "@/lib/fit/reading";
import { checkFitWords, fitRefusal, needsReading } from "@/lib/fit/rules";
import { FIT_WORDS, type FitState } from "@/lib/fit/words";
import { adminForAction } from "@/lib/school/admin-action";

export type FitResult = { ok: true } | { ok: false; error: string };

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const okSchool = (school: unknown): school is string => typeof school === "string" && school.length > 0 && school.length <= 100;

/** Who is asking, as the school's admin: the refusal in her words otherwise. */
async function admin(school: string) {
  const found = await adminForAction(school);
  if (found.ok) return found;
  return { ok: false as const, error: found.refusal === "not_admin" ? FIT_WORDS.errors.notAdmin : FIT_WORDS.errors.failed };
}

export async function sendFitRequest(input: { school: string; words: string; key: string }): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  if (!okSchool(input?.school) || typeof input.key !== "string" || !ID.test(input.key)) return { ok: false, error: FIT_WORDS.errors.failed };
  const checked = checkFitWords(input.words);
  if (!checked.ok) return checked;
  const found = await admin(input.school);
  if (!found.ok) return found;
  const { actor } = found;
  const sent = await actor.supabase.rpc("send_fit_request", { p_school: actor.schoolId, p_words: checked.words, p_key: input.key });
  if (sent.error || typeof sent.data !== "string") {
    if (!sent.error?.hint?.startsWith("fit_")) console.error("[fit] sending failed:", sent.error?.code, sent.error?.message);
    return { ok: false, error: fitRefusal(sent.error?.hint) };
  }
  return { ok: true, id: sent.data };
}

/**
 * Rahat reads one request, when it still needs a reading (lib/fit/rules.ts,
 * needsReading): just sent, or asked by the Rahat team to prepare. Answers ok
 * when there was nothing to read or the reading ended without finding
 * anything to keep: the page then shows the request as it stands. `read` says
 * whether the request changed (a reading was kept, a request to prepare went
 * back to the team, or the team changed it while Rahat read it), so the page
 * is drawn again only then (app/[school]/fit/FitRequestButtons.tsx,
 * PrepareReading, which reads a request to prepare again each time it changes).
 */
export async function readFitRequest(input: { school: string; id: string }): Promise<{ ok: true; read: boolean } | { ok: false; error: string }> {
  if (!okSchool(input?.school) || typeof input.id !== "string" || !ID.test(input.id)) return { ok: false, error: FIT_WORDS.errors.failed };
  const asking = await staffAsker(input.school);
  if (!asking.ok) return { ok: false, error: asking.refusal === "not_staff" ? FIT_WORDS.errors.notAdmin : FIT_WORDS.errors.failed };

  // Read under her own sign-in: the row rules let only the school's admin read a request. The answers are read
  // after the request, never beside it: a team answer that lands between the two then makes the request's
  // updated_at older than the words the reading prepares from, which fit_request_read() refuses, while the other
  // order could keep a reading of words the team had already replaced (#1709).
  const request = await asking.db.from("fit_requests").select("id, words, state, readings, updated_at").eq("id", input.id).eq("school_id", asking.asker.schoolId).maybeSingle();
  const answers = request.error
    ? { data: null, error: null }
    : await asking.db.from("fit_request_answers").select("side, kind, words, written_at").eq("request_id", input.id).order("written_at", { ascending: true });
  if (request.error || answers.error) {
    console.error("[fit] the request could not be read:", request.error?.code ?? answers.error?.code);
    return { ok: false, error: FIT_WORDS.errors.failed };
  }
  if (!request.data) return { ok: false, error: FIT_WORDS.errors.notAdmin };
  const r = request.data;
  const said = answers.data ?? [];
  if (!needsReading({ state: r.state as FitState, readings: r.readings, answers: said.length })) return { ok: true, read: false };
  // The team's latest "prepare it" is what Rahat prepares from.
  const teamWords = r.state === "to_prepare" ? (said.findLast((a) => a.side === "team" && a.kind === "prepare")?.words ?? null) : null;

  const reading = await runReading(
    { asker: asking.asker, deps: asking.deps, tools: asking.tools, setUp: asking.setUp },
    { id: r.id, words: r.words, updatedAt: r.updated_at, teamWords },
  );
  const readAs = { state: r.state as FitState, updatedAt: r.updated_at };
  if ("unfinished" in reading) return { ok: true, read: await letGo(asking.db, r.id, reading.runId, readAs) };

  const kept = await asking.db.rpc("fit_request_read", {
    p_request: r.id,
    p_run: reading.runId,
    p_cards: reading.cards,
    p_rule: reading.rule,
    p_words: reading.words === "" ? null : reading.words,
    // The request as this reading read it, to the microsecond as the database wrote it: a later change refuses it.
    p_read_at: r.updated_at,
  });
  if (kept.error) {
    // Moved on meanwhile (withdrawn, answered, the team's words changed): the page shows where it stands, and the reading's cards go.
    if (kept.error.hint !== "fit_not_open") console.error("[fit] the reading could not be kept:", kept.error.code, kept.error.hint);
    return { ok: true, read: await letGo(asking.db, r.id, reading.runId, readAs) };
  }
  return { ok: true, read: true };
}

/**
 * After a reading that kept nothing: its waiting cards are cancelled and a
 * request to prepare goes back to the team (fit_reading_failed()), when the
 * reading read it as it stands. Answers whether the request changed since the
 * reading read it. A run that never started proposed nothing.
 */
async function letGo(db: ServerSupabase, requestId: string, runId: string | null, read: { state: FitState; updatedAt: string }): Promise<boolean> {
  if (!runId) return false;
  const left = await db.rpc("fit_reading_failed", { p_request: requestId, p_run: runId, p_read_at: read.updatedAt });
  if (left.error) {
    console.error("[fit] the reading's cards could not be let go:", left.error.code, left.error.hint);
    return false;
  }
  // A request to prepare that is still with Rahat afterwards was changed by the team while Rahat read it: the
  // database hands one read as it stands back to the team. The page is drawn again so Rahat reads the new words.
  return left.data !== read.state || left.data === "to_prepare";
}

export async function withdrawFitRequest(input: { school: string; id: string }): Promise<FitResult> {
  if (!okSchool(input?.school) || typeof input.id !== "string" || !ID.test(input.id)) return { ok: false, error: FIT_WORDS.errors.failed };
  const found = await admin(input.school);
  if (!found.ok) return found;
  const done = await found.actor.supabase.rpc("withdraw_fit_request", { p_request: input.id });
  if (done.error) {
    if (!done.error.hint?.startsWith("fit_")) console.error("[fit] withdrawing failed:", done.error.code, done.error.message);
    return { ok: false, error: fitRefusal(done.error.hint) };
  }
  return { ok: true };
}

export async function answerFitQuestion(input: { school: string; id: string; words: string }): Promise<FitResult> {
  if (!okSchool(input?.school) || typeof input.id !== "string" || !ID.test(input.id)) return { ok: false, error: FIT_WORDS.errors.failed };
  const checked = checkFitWords(input.words);
  if (!checked.ok) return checked;
  const found = await admin(input.school);
  if (!found.ok) return found;
  const done = await found.actor.supabase.rpc("answer_fit_question", { p_request: input.id, p_words: checked.words });
  if (done.error) {
    if (!done.error.hint?.startsWith("fit_")) console.error("[fit] answering failed:", done.error.code, done.error.message);
    return { ok: false, error: fitRefusal(done.error.hint) };
  }
  return { ok: true };
}
