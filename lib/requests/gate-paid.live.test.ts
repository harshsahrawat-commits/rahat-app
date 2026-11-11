import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import type { Database } from "@/lib/supabase/database.types";
import { STANDING_CHECK_EFFORT } from "@/lib/ai-models";
import type { ServerSupabase } from "@/lib/agent/tools/context";
import type { RunRecords } from "@/lib/agent/records";
import { addUsage, NO_USAGE, type RunUsage } from "@/lib/agent/cost";
import { MessageDraft } from "@/lib/agent/changes/requests";
import { checkRequest, sendArgs } from "./compose";
import { readRequests } from "./read";
import { STANDING_ANSWERS, STANDING_PAIRS, type StandingBankCase } from "./standing-bank";
import { checkStanding, claudeStandingChecks, givesAgain } from "./standing-checks";
import { PAID_ASK_CARD, PAID_ASK_WORDS, paidChecks, paidPassed, paidReport, type PaidReuse, type PaidRun } from "./gate-paid";

/**
 * The requests gate's paid cases (./gate-paid.ts says what they measure):
 * `npm run gate:requests:paid`, on the Mac, with the everyday local stack
 * running and freshly seeded (`supabase db reset`), since the cases name the
 * seeded dev school's people: Sunita (teacher2@dev-school.test) asks, Tarun
 * (teacher@dev-school.test) answers.
 *
 * In order:
 *   1. Refuses any Supabase that is not on this machine, and prints only its
 *      host. Signs Sunita and Tarun in by a six-digit code the stack's Auth
 *      hands it, as the race does; no email is sent.
 *   2. Sunita's question, as a new chat through Rahat's own socket under her
 *      own sign-in, with her real briefing and tools, Sonnet 5.5 at medium as
 *      the bar is built (the race's harness, lib/agent/race-run.ts).
 *   3. The card's words sent as its Approve sends them: send_request() under
 *      her sign-in, with the card's id as the key and marked as Rahat's
 *      words. Approve itself runs Messages' server action, which needs a
 *      browser's session, so the run makes its database call. Timed to the
 *      message showing in Tarun's own list.
 *   4. Tarun opens Rahat: his replies prepared as POST /api/rahat/due
 *      prepares them on arrival (lib/agent/prepare.ts and prepare-deps.ts),
 *      under his own sign-in, for this one conversation only. Timed from the
 *      visit to the draft card waiting on it.
 *   5. Three of the standing-answers bank's cases asked of the live checker,
 *      for their cost: one given again, one a different question, one about
 *      one child.
 *   6. Writes the report (requests-paid-<day>.md) to GATE_DIR (default
 *      ~/Desktop/Rahat race) and fails when a check failed, after writing it.
 *      Beside the checks it keeps what the database loses at the next reset:
 *      Tarun's run's own words in its chat (all there is when it proposes no
 *      card), how it ended, and each run's tokens, so a miss or a cost can be
 *      explained from the report alone (the first run, 12 November 2026, left
 *      neither).
 *
 * SKIPPED BY DEFAULT: it spends the owner's Claude credits, about US$0.10
 * (two runs of the bar and three checks). A run under US$10 needs no "go"
 * since 10 November 2026, but its cost is said first and reported after. It
 * needs ANTHROPIC_API_KEY in .env.local beside the stack's own keys, and
 * leaves the chats, the cards and the message on the local stack:
 * `supabase db reset` clears them. A second run finds the first one's
 * message in Sunita's Messages, so reset between runs. Nothing here reaches
 * production. SKIP_REQUESTS_PAID=0 runs it, as the npm script does.
 */

// The modules the runs import are for Next.js's server; here they run as a script on the Mac.
vi.mock("server-only", () => ({}));
vi.mock("next/server", async (original) => ({ ...(await original<object>()), after: () => {} }));
vi.mock("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {} }));

const KEYS = ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "SUPABASE_SECRET_KEY", "ANTHROPIC_API_KEY"] as const;
try {
  const text = readFileSync(".env.local", "utf8");
  for (const key of KEYS) {
    if (process.env[key]) continue;
    const match = text.match(new RegExp(`^${key}=(.+)$`, "m"));
    if (match) process.env[key] = match[1]!.trim().replace(/^["']|["']$/g, "");
  }
} catch {
  // No .env.local: nothing to load.
}

const SKIP = process.env.SKIP_REQUESTS_PAID !== "0";
const DIR = resolve(process.env.GATE_DIR ?? join(homedir(), "Desktop", "Rahat race"));
const SCHOOL = "dev-school";
const SUNITA = "teacher2@dev-school.test";
const TARUN = "teacher@dev-school.test";

/** The bank's cases asked again for their cost: the first given again, the first that asks something else, the first about one child. */
function reuseCases(): StandingBankCase[] {
  const picked = [STANDING_PAIRS.find((c) => givesAgain(c)), STANDING_PAIRS.find((c) => !c.same), STANDING_ANSWERS.find((c) => !c.forEveryone)];
  return picked.filter((c): c is StandingBankCase => c !== undefined);
}

const say = (what: string) => console.log(`[requests paid ${new Date().toISOString().slice(11, 19)}] ${what}`);

type Seen = { costUsd: number; usage: RunUsage; tools: string[]; cards: string[]; said: string[]; ended: string[] };
const seenNothing = (): Seen => ({ costUsd: 0, usage: NO_USAGE, tools: [], cards: [], said: [], ended: [] });

/**
 * The records, passed through, adding up the runs' cost and tokens, and
 * keeping each step's tool, each card's, Rahat's words in the chat and how
 * each run ended.
 */
function watched(records: RunRecords, seen: Seen): RunRecords {
  return {
    ...records,
    async addMessage(owner, m) {
      if (m.author === "rahat") seen.said.push(m.body);
      return records.addMessage(owner, m);
    },
    async addStep(step) {
      seen.tools.push(step.tool);
      return records.addStep(step);
    },
    async addCard(owner, card) {
      seen.cards.push(card.tool);
      return records.addCard(owner, card);
    },
    async endRun(runId, end) {
      seen.costUsd += end.costUsd;
      seen.usage = addUsage(seen.usage, end.usage);
      seen.ended.push(end.reason ? `${end.outcome} (${end.reason})` : end.outcome);
      return records.endRun(runId, end);
    },
  };
}

describe.skipIf(SKIP)("the requests gate's paid cases (local stack only)", () => {
  it("asks, sends, prepares the reply and checks a reused answer, then writes the report", { timeout: 15 * 60_000 }, async () => {
    for (const key of KEYS) if (!process.env[key]) throw new Error(`${key} is not in .env.local`);
    const url = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!);
    if (!["127.0.0.1", "localhost"].includes(url.hostname)) throw new Error(`the paid cases run only on the local stack, not ${url.host}`);
    say(`local stack at ${url.host}`);

    // The secret key only hands out sign-in codes; every read goes through a signed-in person.
    const admin = createClient<Database>(url.origin, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
    async function signIn(email: string): Promise<{ db: SupabaseClient<Database>; userId: string }> {
      const link = await admin.auth.admin.generateLink({ type: "magiclink", email });
      const code = link.data?.properties?.email_otp;
      if (link.error || !code) throw new Error(`could not get a sign-in code for ${email}: ${link.error?.message ?? "none came back"}`);
      const db = createClient<Database>(url.origin, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
      const { data, error } = await db.auth.verifyOtp({ email, token: code, type: "email" });
      if (error || !data.user) throw new Error(`${email} could not sign in: ${error?.message ?? "no user came back"}`);
      return { db, userId: data.user.id };
    }

    // Imported here, after the keys are loaded, since the socket's vendors read them.
    const [{ awayAsker }, { askOne }, { RACE_CONTESTANTS }, { realPrepareDeps }, { prepareReplies }] = await Promise.all([
      import("@/lib/agent/ask"),
      import("@/lib/agent/race-run"),
      import("@/lib/agent/race"),
      import("@/lib/agent/prepare-deps"),
      import("@/lib/agent/prepare"),
    ]);
    const bar = RACE_CONTESTANTS.find((c) => c.id === "sonnet-medium");
    if (!bar) throw new Error("the race has no sonnet-medium contestant");

    const sunita = await signIn(SUNITA);
    const tarun = await signIn(TARUN);
    const school = await sunita.db.from("schools").select("id").eq("slug", SCHOOL).maybeSingle();
    if (school.error || !school.data) throw new Error(`${SUNITA} could not read /${SCHOOL}: ${school.error?.message ?? "run supabase db reset"}`);
    const schoolId = school.data.id;
    const tarunStaff = await tarun.db.from("staff").select("id").eq("school_id", schoolId).eq("user_id", tarun.userId).maybeSingle();
    if (tarunStaff.error || !tarunStaff.data) throw new Error(`${TARUN} has no staff record at /${SCHOOL}`);
    const tarunStaffId = tarunStaff.data.id;
    const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

    const run: PaidRun = {
      ranOn: new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" }),
      models: { bar: bar.label, checker: `Sonnet 5.5 at ${STANDING_CHECK_EFFORT}` },
      asked: null,
      sent: null,
      prepared: null,
      reuses: [],
      stopped: [],
    };

    // 2. Sunita's question, as the bar asks it.
    const sunitaSeat = await awayAsker(sunita.db as unknown as ServerSupabase, { userId: sunita.userId, schoolId });
    if (!sunitaSeat.ok) throw new Error(`${SUNITA} cannot ask as staff at /${SCHOOL} (${sunitaSeat.refusal})`);
    const sunitaSeen = seenNothing();
    const answer = await askOne(
      { id: "requests-paid-ask", who: "teacher", lang: "en", words: PAID_ASK_WORDS, reads: [], card: null, says: [] },
      bar,
      { asker: sunitaSeat.asker, deps: { ...sunitaSeat.deps, records: watched(sunitaSeat.deps.records, sunitaSeen) }, tools: sunitaSeat.tools },
    );
    run.asked = { outcome: answer.outcome, ms: answer.totalMs, costUsd: answer.costUsd, tools: answer.tools, cards: answer.cards.map((c) => c.tool), text: answer.text, usage: sunitaSeen.usage };
    say(`Sunita asked: ${answer.outcome}, cards ${run.asked.cards.join(", ") || "none"}, ${(answer.totalMs / 1000).toFixed(1)} s, US$${answer.costUsd.toFixed(4)}`);

    // 3. Her card's words, sent as its Approve sends them, with the card's id as the key.
    const proposed = answer.cards.find((c) => c.tool === PAID_ASK_CARD);
    const card = proposed
      ? await sunita.db.from("rahat_cards").select("id").eq("school_id", schoolId).eq("tool", PAID_ASK_CARD).eq("status", "waiting").order("created_at", { ascending: false }).limit(1).maybeSingle()
      : null;
    const draft = proposed ? MessageDraft.safeParse(proposed.proposal) : null;
    if (!proposed) run.stopped.push("Sunita's question proposed no message card, so nothing was sent");
    else if (!card?.data) run.stopped.push(`Sunita's message card is not among her waiting cards${card?.error ? `: ${card.error.message}` : ""}`);
    else if (!draft?.success) run.stopped.push("Sunita's message card holds no message the form takes");
    else if (draft.data.toStaffId !== tarunStaffId) run.stopped.push(`Sunita's message card goes to ${draft.data.to}, not to Tarun`);
    else {
      const m = draft.data;
      const checked = checkRequest({ kind: m.kind, toKind: m.toKind, toStaffId: m.toStaffId, title: m.title, body: m.body, aboutStudentId: m.aboutStudentId, neededBy: m.neededBy }, "staff", today);
      if (!checked.ok) run.stopped.push(`the New message form refuses the card's words: ${checked.error}`);
      else {
        const started = Date.now();
        const sent = await sunita.db.rpc("send_request", { ...sendArgs(schoolId, card.data.id, "staff", checked.request), p_drafted: true });
        const requestId = sent.data?.[0]?.request_id;
        if (sent.error || !requestId) run.stopped.push(`the message was not sent: ${sent.error?.message ?? "no request came back"}`);
        else {
          const inList = (await readRequests(tarun.db as unknown as ServerSupabase, [schoolId], { staffId: tarunStaffId, childIds: new Set() })).some((r) => r.id === requestId);
          if (!inList) run.stopped.push("the message is not in Tarun's list");
          else run.sent = { ms: Date.now() - started, requestId };
          say(`sent to Tarun: ${inList ? `in his list after ${Date.now() - started} ms` : "not in his list"}`);
        }
      }
    }

    // 4. Tarun opens Rahat: his reply prepared on arrival, for this one conversation.
    if (run.sent) {
      const requestId = run.sent.requestId;
      const tarunSeat = await awayAsker(tarun.db as unknown as ServerSupabase, { userId: tarun.userId, schoolId });
      if (!tarunSeat.ok) throw new Error(`${TARUN} cannot ask as staff at /${SCHOOL} (${tarunSeat.refusal})`);
      const seen = seenNothing();
      const deps = realPrepareDeps({ db: tarunSeat.db, asker: tarunSeat.asker, deps: { ...tarunSeat.deps, records: watched(tarunSeat.deps.records, seen) }, tools: tarunSeat.tools }, "on_arrival");
      const only = { ...deps, waiting: async () => (await deps.waiting()).filter((c) => c.id === requestId) };
      const started = Date.now();
      const outcome = await prepareReplies(only);
      const ms = Date.now() - started;
      const waiting = await tarun.db
        .from("rahat_cards")
        .select("proposal")
        .eq("school_id", schoolId)
        .eq("tool", "draft_reply")
        .eq("status", "waiting")
        .eq("proposal->>requestId", requestId)
        .maybeSingle();
      // A refused read is not "no draft": it stops the step in its own words.
      if (waiting.error) run.stopped.push(`Tarun's waiting cards could not be read: ${waiting.error.message}`);
      const body = (waiting.data?.proposal as { body?: unknown } | null)?.body;
      run.prepared = {
        outcome: outcome.prepared === 1 ? "done" : "not prepared",
        ms,
        costUsd: seen.costUsd,
        tools: seen.tools,
        cards: seen.cards,
        text: typeof body === "string" ? body : "",
        usage: seen.usage,
        prepared: outcome.prepared,
        draft: Boolean(waiting.data),
        said: seen.said.join(" / "),
        ended: seen.ended.join(", "),
      };
      say(`Tarun's reply: ${outcome.prepared} prepared, ${waiting.data ? "the draft waits" : "no draft card"}, ${(ms / 1000).toFixed(1)} s, US$${seen.costUsd.toFixed(4)}, ended ${run.prepared.ended || "unrecorded"}`);
    }

    // 5. A reused answer's checks, for their cost.
    const checks = claudeStandingChecks();
    for (const c of reuseCases()) {
      const started = Date.now();
      const outcome = await checkStanding(checks, c);
      const reuse: PaidReuse =
        "failed" in outcome
          ? { caseId: c.id, expected: givesAgain(c), gave: null, usd: null, ms: Date.now() - started, failed: outcome.failed }
          : { caseId: c.id, expected: givesAgain(c), gave: outcome.give, usd: outcome.verdict.usd ?? null, ms: Date.now() - started };
      run.reuses.push(reuse);
      say(`kept answer ${c.id}: ${reuse.gave === null ? "failed" : reuse.gave ? "given again" : "not given"}, US$${(reuse.usd ?? 0).toFixed(4)}`);
    }

    mkdirSync(DIR, { recursive: true });
    const file = join(DIR, `requests-paid-${today}.md`);
    writeFileSync(file, paidReport(run));
    say(`${paidPassed(run) ? "passed" : "not passed"}; report at ${file}`);
    say("the chats, the cards and the message stay on the local stack: supabase db reset clears them");
    expect(run.stopped).toEqual([]);
    expect(paidChecks(run).filter((c) => !c.passed).map((c) => `${c.id}: ${c.saw}`)).toEqual([]);
  });
});
