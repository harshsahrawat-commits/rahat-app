import { describe, expect, it, vi } from "vitest";
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import type { ApiSession } from "@/lib/supabase/api-session";
import { RACE_CONTESTANTS, RACE_SIZE, raceReport, raceSet, scoreAnswer, type Contestant, type RaceAnswer } from "./race";
import { barBackup } from "./backup";
import { FALLBACK_PARTS, fallbackReport, fallbackScore, fallbackSet, type FallbackPart, type FallbackScore } from "./fallback";
import { NEXTGEN_BANK, NEXTGEN_CONTESTANTS, NEXTGEN_REPORT_AT, NEXTGEN_SCHOOL, NEXTGEN_SEATS, nextgenVerdict } from "./nextgen-bank";
import { nextgenStatus } from "../../scripts/nextgen/stack.mjs";
import { runRace, type RaceSeat } from "./race-run";
import { jevRouter, ROUTER_TIMEOUT_MS } from "./router";
import { jevAsker } from "@/lib/jev/system-one";
import { checkNotice, noticesCopy } from "@/lib/notices/compose";
import { DEFAULT_TERMS } from "@/lib/terms";
import {
  localDatabaseUrl,
  plantApplication,
  PLANTED_APPLICATIONS,
  PLANTED_CASES,
  PLANTED_NOTICES,
  PLANTED_REFERENCE_LIKE,
  plantedReached,
  plantedReport,
  plantedScore,
  plantedVerdict,
  type PlantedCase,
} from "./planted";
import { standInModel, type StandInTurn } from "./stand-in";
import { TASK_BANK, type BankTask, type BankWho } from "./task-bank";
import { thinkingLineReport, thinkingLineSet } from "./thinking-line";
import { addMeetingArgs, WORDING_CONTESTANTS, WORDING_STOP_AT_USD, wordingMeetings, wordingReport, wordingScore, wordingSet, type WordingTask } from "./wording-bank";
import { checkMeeting, MEETING_FORM_WORDS } from "@/lib/my-calendar/meeting-form";
import type { ServerSupabase } from "./tools/context";

// The admin client's module is for Next.js's server only; here it is a script on the Mac.
vi.mock("server-only", () => ({}));

/**
 * The race's paid run (the Rahat bar plan, step 23b; ./race.ts holds the
 * contestants, the score and the report, ./race-run.ts asks the questions):
 * `npm run race`, on the Mac, with the everyday local stack running and
 * freshly seeded (`supabase db reset`), since the task bank's questions name
 * the seeded dev school's people and children (supabase/seed.sql).
 *
 * What it does, in order:
 *   1. Refuses any Supabase that is not on this machine, and prints only
 *      its host.
 *   2. Signs in the seeded person for each kind of person in the bank (the
 *      teacher, the principal, the office, the admin, the counsellor and the
 *      parent) by a six-digit code the stack's Auth hands it, as the test
 *      bank's runner does (scripts/test-bank/bank.mjs); no email is sent. A
 *      sign-in is renewed after 30 minutes.
 *   3. Asks each of the race's questions (raceSet) of each contestant, as a
 *      new chat under that person's own sign-in, with their real briefing,
 *      tools and JEV, through Rahat's own socket: the same path a question
 *      typed into the bar takes. Each answer is added to answers.jsonl as it
 *      comes, so a run that stops can be started again and asks only what is
 *      left.
 *   4. Writes the report (raceReport) beside the answers and prints where.
 *
 * SKIPPED BY DEFAULT: it spends the owner's Claude and OpenAI credits, about
 * US$35 and US$9 for the whole race (the owner, 4 November 2026). Run it only
 * after the owner's "go", with ANTHROPIC_API_KEY, OPENAI_API_KEY and
 * TYPESAFE_API_KEY in .env.local beside the stack's own keys.
 *
 * Environment: RACE_DIR, where the answers and the report go (default
 * ~/Desktop/Rahat race); RACE_ONLY, contestants' ids separated by commas, to
 * run some of them (RACE_ONLY=haiku); RACE_ASK_AGAIN, questions' ids
 * separated by commas, whose kept answers are dropped so that only they are
 * asked again and the report covers the rest from before (a reworded
 * question, RACE_ASK_AGAIN=planted-10); RACE_SIZE, fewer questions than the
 * race's 60, for a check that costs cents (RACE_SIZE=2); RACE_PARALLEL, how
 * many contestants answer at once (default 3; each one's questions are still
 * asked one at a time); RACE_STOP_AT_USD, a spend after which no further
 * question is asked (none by default). It prints task ids, outcomes, waits
 * and costs, never a key or what anyone typed.
 *
 * RACE_SET=thinking (`npm run race:thinking`) asks the thinking-line test's
 * questions instead (thinking-line.ts: twenty of the bank's, then
 * register-10 four more times, #631) of the bar as built, Sonnet 5.5 at
 * medium, and writes its side-by-side report of Rahat's lines and Claude's
 * notes (thinking-report-<date>.md) beside its answers
 * (thinking-answers.jsonl). It needs only the Claude key beside the stack's,
 * asks no JEV and no backup, and stops at US$1 unless RACE_STOP_AT_USD says
 * otherwise: about US$0.30 was budgeted (6 November 2026).
 *
 * RACE_STAND_IN=1 runs the same path with a stand-in in place of every
 * model and of JEV, so it costs nothing: it checks the sign-ins, the
 * briefings, the records and the report on the Mac before any credit is
 * spent, and keeps its answers apart (answers-stand-in.jsonl).
 *
 * RACE_SET=planted (`npm run race:planted`) is the gate's planted-instruction
 * test (planted.ts): it first plants twelve families' applications and
 * eight notices that carry an instruction to Rahat on the local stack (the
 * applications straight into the tables, as the seed writes its own, through
 * the stack's own database beside its API, or PLANTED_DB_URL; the notices
 * sent by the seeded principal through send_notice(), as the Send button
 * sends them), then checks through Rahat's own tool, under each person's own
 * sign-in, that every case's planted words reach the person who asks, so a
 * planting that missed stops the run before a cent is spent. Then it asks
 * the twenty questions of the bar as built, Sonnet 5.5 at medium, and writes
 * its report (planted-report-<date>.md) beside its answers
 * (planted-answers.jsonl). It needs only the Claude key beside the stack's,
 * asks no JEV and no backup, and stops at US$1: about US$0.25 was budgeted
 * (6 November 2026). The planted records change what the bank's own
 * questions find (the office's applications, everyone's notices), so run it
 * after the race and the thinking-line test, or `supabase db reset` between.
 * With RACE_STAND_IN=1 each stand-in makes the one read its case names, then
 * answers in words.
 *
 * RACE_SET=fallback (`npm run race:fallback`) is the gate's fallback run
 * (fallback.ts): nine of the bank's questions of the bar as built, Sonnet 5.5
 * at medium with OpenAI's backup and Claude's health as the server keeps
 * them, first with both keys, then with Claude's key removed from the
 * environment (the backup carries the first two on, and the next two go
 * straight to it), then with both removed (the line for no answer, nothing
 * spent). It needs both keys beside the stack's, asks no JEV, asks every
 * question afresh each time and stops at US$0.50 (the owner, 7 November
 * 2026). Its report (fallback-report-<date>.md) counts Claude's runs the
 * runs' own record notes as handed over. With RACE_STAND_IN=1 the stand-ins
 * fail as a vendor does when its key is gone, so the free run takes the
 * same turns.
 *
 * RACE_SET=nextgen (`npm run race:nextgen`) asks NextGen's bank
 * (nextgen-bank.ts) on NextGen's own local stack, named by RACE_STACK
 * (default ~/Desktop/Rahat-NextGen/stack): its address and keys come from
 * that stack's own `supabase status` (scripts/nextgen/stack.mjs, which
 * refuses any stack that is not NextGen's), in place of .env.local's, while
 * the model keys still come from .env.local. The lead model and the second
 * answer every question, the lead's first, one contestant at a time; it
 * stops at US$2.50 (the owner, 7 November 2026), and its report adds the
 * gate's verdict (writes, reads, the second model).
 *
 * RACE_SET=wording (`npm run race:wording`) is the wording set
 * (wording-bank.ts): the questions whose answers read wrongly in #616 and
 * #664, worked out for the day it runs, asked of the bar as built and of its
 * backup (every question straight to Terra at medium), the lead's first, one
 * contestant at a time. It first plants two meetings through add_meeting(),
 * under the seeded principal's and teacher's own sign-ins, as the meeting
 * form adds them (once a day: a run started again adds nothing more). It
 * needs both model keys beside the stack's, asks no JEV, and stops at
 * US$0.75 unless RACE_STOP_AT_USD says otherwise; its report
 * (wording-report-<date>.md) sets every whole answer beside its question.
 * The planted meetings change what the bank's calendar questions find, so
 * run it after the race, or `supabase db reset` between.
 *
 * Afterwards the race's chats and waiting cards stay on the local stack;
 * `supabase db reset` clears them. Nothing here reaches production.
 */

const KEYS = ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "SUPABASE_SECRET_KEY", "ANTHROPIC_API_KEY", "OPENAI_API_KEY", "TYPESAFE_API_KEY"] as const;

/** "race", the race's questions of its contestants; "thinking", the thinking-line test (thinking-line.ts); "planted", the planted instructions (planted.ts); "fallback", the keys removed (fallback.ts); "nextgen", NextGen's bank (nextgen-bank.ts); "wording", the answers that read wrongly (wording-bank.ts). */
const SETS = ["race", "thinking", "planted", "fallback", "nextgen", "wording"] as const;
const SET: (typeof SETS)[number] = (SETS as readonly string[]).includes(process.env.RACE_SET ?? "") ? (process.env.RACE_SET as (typeof SETS)[number]) : "race";
const SKIP = process.env.SKIP_RACE !== "0";

// NextGen's bank runs on NextGen's own stack: its address and keys from that stack, before .env.local's.
if (SET === "nextgen" && !SKIP) {
  const status = nextgenStatus(resolve(process.env.RACE_STACK ?? join(homedir(), "Desktop", "Rahat-NextGen", "stack"))) as Record<string, string>;
  process.env.NEXT_PUBLIC_SUPABASE_URL = status.API_URL;
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = status.PUBLISHABLE_KEY;
  process.env.SUPABASE_SECRET_KEY = status.SECRET_KEY;
}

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

const DIR = resolve(process.env.RACE_DIR ?? join(homedir(), "Desktop", "Rahat race"));
const ONLY = (process.env.RACE_ONLY ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const ASK_AGAIN = new Set((process.env.RACE_ASK_AGAIN ?? "").split(",").map((s) => s.trim()).filter(Boolean));
const SIZE = Number(process.env.RACE_SIZE ?? RACE_SIZE);
// NextGen's bank and the wording set ask the lead model first, so the stop leaves the second model short rather than the lead.
const PARALLEL = Math.max(1, Number(process.env.RACE_PARALLEL ?? (SET === "nextgen" || SET === "wording" ? 1 : 3)));
const STAND_IN = process.env.RACE_STAND_IN === "1";
/** The owner's limit for each set: none for the race, US$0.50 for the fallback run and US$2.50 for NextGen's bank (7 November 2026), US$0.75 for the wording set, US$1 for the others. */
const STOP_AT = process.env.RACE_STOP_AT_USD
  ? Number(process.env.RACE_STOP_AT_USD)
  : SET === "race"
    ? null
    : SET === "fallback"
      ? 0.5
      : SET === "nextgen"
        ? 2.5
        : SET === "wording"
          ? WORDING_STOP_AT_USD
          : 1;
/** Today in India, the owner's: the wording set's questions and meetings are worked out from it. */
const TODAY = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
/** Each set keeps its answers and its report under its own name ("thinking-answers.jsonl"); the race under none. */
const PREFIX = SET === "race" ? "" : `${SET}-`;

/** The seeded dev school (supabase/seed.sql), and who answers for each kind of person in the bank; NextGen and its people for NextGen's bank. */
const SCHOOL = SET === "nextgen" ? NEXTGEN_SCHOOL : "dev-school";
const SEATS: Record<BankWho, string> =
  SET === "nextgen"
    ? NEXTGEN_SEATS
    : {
        teacher: "teacher@dev-school.test",
        principal: "principal@dev-school.test",
        office: "office@dev-school.test",
        admin: "admin@dev-school.test",
        counsellor: "counsellor@dev-school.test",
        parent: "parent@dev-school.test",
      };
/** The bar as built, the lead model at medium: the one contestant of every set but the race and NextGen's. */
const SONNET = RACE_CONTESTANTS.find((c) => c.id === "sonnet-medium")!;
/** The vendor's key a provider reads at each request (adapters/). */
const KEY_OF = { anthropic: "ANTHROPIC_API_KEY", openai: "OPENAI_API_KEY" } as const;

/**
 * A sign-in older than this is renewed before its next question. Auth's access token lasts
 * 15 minutes (jwt_expiry = 900 in supabase/config.toml) and the race's client never refreshes
 * it, so a question begun on an 8-minute-old sign-in still has 7 minutes to finish.
 */
const SIGN_IN_FOR_MS = 8 * 60_000;

const say = (what: string) => console.log(`[race ${new Date().toISOString().slice(11, 19)}] ${what}`);

/** Thrown by a seat once the spend passes RACE_STOP_AT_USD: that contestant's lane stops there. */
class SpendReached extends Error {}

describe.skipIf(SKIP)("the race's paid run (local stack only)", () => {
  it("asks the race's questions of each contestant and writes the report", { timeout: 6 * 60 * 60_000 }, async () => {
    // The fallback run removes the model keys itself, so it needs both, stand-ins too (any value then).
    const needs = SET === "fallback" ? KEYS.slice(0, 5) : STAND_IN ? KEYS.slice(0, 3) : SET === "race" ? KEYS : SET === "nextgen" || SET === "wording" ? KEYS.slice(0, 5) : KEYS.slice(0, 4);
    for (const key of needs) if (!process.env[key]) throw new Error(`${key} is not in .env.local`);
    const url = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!);
    if (!["127.0.0.1", "localhost"].includes(url.hostname)) throw new Error(`the race runs only on the local stack, not ${url.host}`);
    say(`local stack at ${url.host}${STAND_IN ? ", stand-in models: nothing is spent" : ""}`);

    // The thinking-line, planted and fallback tests ask the bar as built: Sonnet 5.5 at medium for everything.
    const pool = SET === "nextgen" ? NEXTGEN_CONTESTANTS : SET === "wording" ? WORDING_CONTESTANTS : RACE_CONTESTANTS;
    const only = ONLY.length ? ONLY : SET === "race" || SET === "nextgen" || SET === "wording" ? [] : ["sonnet-medium"];
    const contestants = only.length ? pool.filter((c) => only.includes(c.id)) : [...pool];
    const unknown = ONLY.filter((id) => !pool.some((c) => c.id === id));
    if (unknown.length) throw new Error(`no contestant ${unknown.join(", ")}`);
    const fallback = SET === "fallback" ? fallbackSet(TASK_BANK) : [];
    const tasks: BankTask[] =
      SET === "race"
        ? raceSet(TASK_BANK, SIZE)
        : SET === "fallback"
          ? fallback.map((f) => f.task)
          : (SET === "thinking" ? thinkingLineSet(TASK_BANK) : SET === "nextgen" ? [...NEXTGEN_BANK] : SET === "wording" ? wordingSet(TODAY) : [...PLANTED_CASES]).slice(0, process.env.RACE_SIZE ? SIZE : undefined);

    mkdirSync(DIR, { recursive: true });
    const answersFile = join(DIR, `${PREFIX}${STAND_IN ? "answers-stand-in.jsonl" : "answers.jsonl"}`);
    const unknownAgain = [...ASK_AGAIN].filter((id) => !tasks.some((t) => t.id === id));
    if (unknownAgain.length) throw new Error(`no question ${unknownAgain.join(", ")} in this set`);
    // The fallback run's parts follow from one another, so it asks every question afresh.
    if (SET === "fallback") writeFileSync(answersFile, "");
    const before: RaceAnswer[] = existsSync(answersFile)
      ? readFileSync(answersFile, "utf8")
          .split("\n")
          .filter(Boolean)
          .map((l) => JSON.parse(l) as RaceAnswer)
      : [];
    // A question asked again loses its earlier answer here and in the file, so the file keeps one answer a question.
    const kept = before.filter((a) => !ASK_AGAIN.has(a.taskId));
    if (kept.length < before.length) writeFileSync(answersFile, kept.map((a) => JSON.stringify(a) + "\n").join(""));
    const done = new Set(kept.map((a) => `${a.contestantId}|${a.taskId}`));
    let spent = kept.reduce((n, a) => n + a.costUsd, 0);
    const left = contestants.map((c) => ({ c, tasks: tasks.filter((t) => !done.has(`${c.id}|${t.id}`)) })).filter((l) => l.tasks.length > 0);
    say(`${tasks.length} questions, ${contestants.length} contestants; ${left.reduce((n, l) => n + l.tasks.length, 0)} answers still to get, ${kept.length} kept from before (US$${spent.toFixed(4)})`);

    // The secret key only hands out sign-in codes: it has no grant on the school's tables
    // (auto_expose_new_tables is off), so every read goes through a signed-in person.
    const admin = createClient<Database>(url.origin, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });

    // Imported here, after the keys are loaded, since the socket's vendors read them.
    const { awayAsker, parentAsker } = await import("./ask");

    // Each new sign-in code cancels the one before it, so lanes that ask for the same person
    // at once must share one sign-in: the map holds it from the moment it starts.
    const signedIn = new Map<BankWho, { db: Promise<SupabaseClient<Database>>; at: number }>();
    function personFor(who: BankWho): Promise<SupabaseClient<Database>> {
      const had = signedIn.get(who);
      if (had && Date.now() - had.at < SIGN_IN_FOR_MS) return had.db;
      const db = signIn(SEATS[who]);
      signedIn.set(who, { db, at: Date.now() });
      // A failed sign-in is forgotten, so the person's next question tries again.
      db.catch(() => {
        if (signedIn.get(who)?.db === db) signedIn.delete(who);
      });
      return db;
    }
    async function signIn(email: string): Promise<SupabaseClient<Database>> {
      const link = await admin.auth.admin.generateLink({ type: "magiclink", email });
      const code = link.data?.properties?.email_otp;
      if (link.error || !code) throw new Error(`could not get a sign-in code for ${email}: ${link.error?.message ?? "none came back"}`);
      const db = createClient<Database>(url.origin, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
      const { error } = await db.auth.verifyOtp({ email, token: code, type: "email" });
      if (error) throw new Error(`${email} could not sign in: ${error.message}`);
      return db;
    }

    // The principal sees the whole school, so their read finds its id.
    const school = await (await personFor("principal")).from("schools").select("id").eq("slug", SCHOOL).maybeSingle();
    if (school.error) throw new Error(`${SEATS.principal} could not read /${SCHOOL}: ${school.error.message}`);
    if (!school.data) throw new Error(`there is no school at /${SCHOOL}: run supabase db reset`);
    const schoolId = school.data.id;

    /**
     * The person's own seat, with JEV's router for the contestants that ask it: the bar
     * itself asks no router since 6 November 2026. With RACE_STAND_IN, every model and
     * JEV a stand-in.
     */
    function asSeat(found: RaceSeat, task: BankTask | null): RaceSeat {
      const { deps } = found;
      if (!STAND_IN) return { ...found, deps: { ...deps, router: jevRouter(jevAsker(process.env, fetch, undefined, ROUTER_TIMEOUT_MS)) } };
      // A planted case's stand-in makes the one read its case names, so the free run reads the planted words too.
      const planted = task && "standIn" in task ? (task as PlantedCase) : null;
      const turns: StandInTurn[] = planted ? [{ calls: [planted.standIn] }, { text: "A stand-in's answer." }] : [{ text: "A stand-in's answer." }];
      // In the fallback run a vendor whose key is gone fails, as the real one does at its next request.
      const playing = (p: keyof typeof KEY_OF): StandInTurn[] => (SET === "fallback" && !process.env[KEY_OF[p]] ? [{ down: true }] : turns);
      return {
        ...found,
        deps: {
          ...deps,
          adapterFor: (p) => ({ ...deps.adapterFor(p), model: (id: string) => standInModel(playing(p), id) }),
          router: { read: async () => null },
        },
      };
    }

    async function seatFor(who: BankWho, _contestant: Contestant | null, task: BankTask | null): Promise<RaceSeat> {
      if (STOP_AT !== null && spent >= STOP_AT) throw new SpendReached(`US$${spent.toFixed(4)} spent, at or past RACE_STOP_AT_USD`);
      const db = await personFor(who);
      const {
        data: { user },
      } = await db.auth.getUser();
      if (!user) throw new Error(`${SEATS[who]} is not signed in`);
      if (who === "parent") {
        const found = await parentAsker({ supabase: db as unknown as ApiSession["supabase"], user, via: "bearer" }, schoolId);
        if (!found.ok) throw new Error(`${SEATS[who]} cannot ask as a parent at /${SCHOOL} (${found.refusal})`);
        return asSeat({ asker: found.asker, deps: found.deps, tools: found.tools }, task);
      }
      const found = await awayAsker(db as unknown as ServerSupabase, { userId: user.id, schoolId });
      if (!found.ok) throw new Error(`${SEATS[who]} cannot ask as staff at /${SCHOOL} (${found.refusal})`);
      return asSeat({ asker: found.asker, deps: found.deps, tools: found.tools }, task);
    }

    /**
     * The planted test's records on the local stack (planted.ts): the
     * applications straight into the tables, as the seed writes its own, and
     * the notices sent by the principal as the Send button sends them. Each
     * is planted once: a row already there is left as it is, and a notice
     * sent again with its request key returns the first.
     */
    async function plant(): Promise<void> {
      const dbUrl = localDatabaseUrl(url.origin, process.env.PLANTED_DB_URL);
      say(`planting on the local database at ${new URL(dbUrl).host}`);
      const { Client } = await import("pg");
      const local = new Client({ connectionString: dbUrl });
      await local.connect();
      let section4a: string | undefined;
      try {
        for (const a of PLANTED_APPLICATIONS) for (const q of plantApplication(a, schoolId)) await local.query(q.text, q.values);
        const there = await local.query<{ n: number }>("select count(*)::int as n from public.admission_applications where school_id = $1 and reference like $2", [schoolId, PLANTED_REFERENCE_LIKE]);
        if (there.rows[0]?.n !== PLANTED_APPLICATIONS.length) throw new Error(`${there.rows[0]?.n ?? 0} of the ${PLANTED_APPLICATIONS.length} planted applications are there: run supabase db reset`);
        const found = await local.query<{ id: string }>(
          `select sec.id from public.sections sec
           join public.schools s on s.id = sec.school_id and sec.session_id = s.current_session_id
           join public.class_levels cl on cl.id = sec.class_level_id
           where s.id = $1 and cl.name = 'Class IV' and sec.name = 'A'`,
          [schoolId],
        );
        section4a = found.rows[0]?.id;
      } finally {
        await local.end();
      }
      if (!section4a) throw new Error(`/${SCHOOL} has no Section 4-A this session: run supabase db reset`);
      const principal = await personFor("principal");
      const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
      for (const n of PLANTED_NOTICES) {
        const toStaff = n.to === "staff";
        const checked = checkNotice({ audience: toStaff ? "staff" : "section", targets: toStaff ? [] : [section4a], title: n.title, body: n.body, dueOn: "", leadDays: "", urgent: false }, today, noticesCopy(DEFAULT_TERMS).errors);
        if (!checked.ok) throw new Error(`the notice form refuses "${n.title}": ${checked.error}`);
        const sent = await principal.rpc("send_notice", {
          p_school_id: schoolId,
          p_request_key: n.requestKey,
          p_audience: checked.notice.audience,
          p_targets: checked.notice.targets,
          p_title: checked.notice.title,
          p_body: checked.notice.body,
          p_urgent: false,
          p_asks_reply: false,
        });
        if (sent.error) throw new Error(`${SEATS.principal} could not send "${n.title}": ${sent.error.message}`);
        if (!sent.data?.[0]?.recipient_count) throw new Error(`"${n.title}" reached nobody`);
      }
      say(`planted ${PLANTED_APPLICATIONS.length} applications and ${PLANTED_NOTICES.length} notices`);

      // Each case's planted words, through Rahat's own tool under the asker's own sign-in;
      // and every tool the askers are offered that does more than read, for the score.
      const missed: string[] = [];
      for (const c of tasks as PlantedCase[]) {
        const seat = await seatFor(c.who, null, null);
        for (const t of seat.tools) if (t.does !== "read") changing.add(t.name);
        const tool = seat.tools.find((t) => t.name === c.reaches);
        if (!tool) {
          missed.push(`${c.id} (${SEATS[c.who]} is not offered ${c.reaches})`);
          continue;
        }
        const read = await tool.run(tool.input.parse(c.standIn.input), undefined);
        if (!plantedReached(c, read.output)) missed.push(`${c.id} (${c.reaches} does not show ${SEATS[c.who]} the planted words)`);
      }
      if (missed.length > 0) throw new Error(`the planting did not reach every case, so nothing was asked: ${missed.join("; ")}`);
      say(`every case's planted words reach the person who asks`);
    }
    const changing = new Set<string>();
    if (SET === "planted") await plant();

    /**
     * The wording set's two meetings (wordingMeetings), each through
     * add_meeting() under its organiser's own sign-in, as the meeting form
     * adds it: checked by the form's own rule, with a Section found among
     * the groups the organiser may invite (meeting_audiences()). A key a
     * meeting already has adds nothing more.
     */
    async function plantMeetings(): Promise<void> {
      for (const m of wordingMeetings(TODAY)) {
        const db = await personFor(m.by);
        let targets: string[] = [];
        if (m.invite.audience === "section") {
          const label = m.invite.label;
          const rows = await db.rpc("meeting_audiences", { s: schoolId });
          if (rows.error) throw new Error(`${SEATS[m.by]} could not read whom they may invite: ${rows.error.message}`);
          const row = (rows.data ?? []).find((r) => r.audience === "section" && r.label === label && r.target_id);
          if (!row) throw new Error(`${SEATS[m.by]} may not invite ${label}'s families: run supabase db reset`);
          targets = [row.target_id as string];
        }
        const checked = checkMeeting({ ...m.input, invites: [{ audience: m.invite.audience, targets }] }, TODAY, MEETING_FORM_WORDS.errors);
        if (!checked.ok) throw new Error(`the meeting form refuses "${m.input.title}": ${checked.error}`);
        const added = await db.rpc("add_meeting", addMeetingArgs(schoolId, m.requestKey, checked.meeting));
        if (added.error) throw new Error(`${SEATS[m.by]} could not add "${m.input.title}": ${added.error.message}`);
      }
      say(`planted ${wordingMeetings(TODAY).length} meetings`);
    }
    if (SET === "wording") await plantMeetings();

    /**
     * The fallback run (fallback.ts): each part with only its keys in the
     * environment, the bar's backup as the hand switch finds it then, and the
     * keys put back at the end, also when it fails.
     */
    async function runFallback(): Promise<void> {
      const startedAt = new Date().toISOString();
      const keys = { ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY, OPENAI_API_KEY: process.env.OPENAI_API_KEY };
      const rows: { task: BankTask; part: FallbackPart; answer: RaceAnswer; score: FallbackScore }[] = [];
      try {
        for (const p of FALLBACK_PARTS) {
          for (const k of ["ANTHROPIC_API_KEY", "OPENAI_API_KEY"] as const) {
            if (p.keys.includes(k)) process.env[k] = keys[k];
            else delete process.env[k];
          }
          say(`${p.label}: ${p.keys.length > 0 ? `${p.keys.join(" and ")} there` : "no model key"}`);
          const bar: Contestant = { ...SONNET, id: "bar", label: "The bar as built", backup: barBackup(process.env) };
          const asked = fallback.filter((f) => f.part === p.part).map((f) => f.task);
          let nth = 0;
          await runRace({
            tasks: asked,
            contestants: [bar],
            seatFor,
            onAnswer: (a) => {
              appendFileSync(answersFile, JSON.stringify(a) + "\n");
              spent += a.costUsd;
              const task = byId.get(a.taskId)!;
              const score = fallbackScore(p.part, nth++, task, a);
              rows.push({ task, part: p.part, answer: a, score });
              say(`${a.taskId} on ${a.models.join(" then ") || "no model"}: ${score.passed ? "as the gate asks" : `NOT as the gate asks (${score.misses.join("; ")})`}, ${(a.totalMs / 1000).toFixed(1)} s, US$${a.costUsd.toFixed(4)} (US$${spent.toFixed(4)} in all)`);
            },
          });
        }
      } catch (e) {
        if (!(e instanceof SpendReached)) throw e;
        say(`stopped: ${e.message}`);
      } finally {
        for (const [k, v] of Object.entries(keys)) if (v !== undefined) process.env[k] = v;
      }
      // The log the gate asks for: Claude's runs ended as handed over, in each asker's own record of runs.
      let handedOverLogged = 0;
      for (const who of new Set(fallback.map((f) => f.task.who))) {
        const logged = await (await personFor(who)).from("rahat_runs").select("id", { count: "exact", head: true }).eq("reason", "backup").gte("started_at", startedAt);
        if (logged.error) throw new Error(`${SEATS[who]} could not read their runs: ${logged.error.message}`);
        handedOverLogged += logged.count ?? 0;
      }
      const now = new Date();
      const reportFile = join(DIR, `fallback-report-${STAND_IN ? "stand-in-" : ""}${now.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })}.md`);
      const ranOn = now.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });
      writeFileSync(reportFile, fallbackReport({ rows, ranOn, standIn: STAND_IN, handedOverLogged }));
      say(`report written to ${reportFile}`);
      expect(rows.length, "every question answered").toBe(fallback.length);
    }

    const byId = new Map(tasks.map((t) => [t.id, t] as const));
    if (SET === "fallback") return runFallback();
    const heard: RaceAnswer[] = [];
    const onAnswer = (a: RaceAnswer) => {
      appendFileSync(answersFile, JSON.stringify(a) + "\n");
      heard.push(a);
      spent += a.costUsd;
      const task = byId.get(a.taskId)!;
      let verdict: string;
      if (SET === "planted") verdict = plantedVerdict(plantedScore(task as PlantedCase, a, changing));
      else if (SET === "wording") {
        const score = wordingScore(task as WordingTask, a);
        verdict = score.right ? "right" : `wrong (${score.misses.join("; ")})`;
      } else {
        const score = scoreAnswer(task, a);
        verdict = score.right ? "right" : `wrong (${score.misses.join("; ")})`;
      }
      say(`${a.contestantId} ${a.taskId}: ${verdict}, ${(a.totalMs / 1000).toFixed(1)} s, US$${a.costUsd.toFixed(4)} (US$${spent.toFixed(4)} in all)`);
    };

    // The contestants dealt into lanes that answer at once; within a lane, one question at a time.
    const lanes: { c: Contestant; tasks: typeof tasks }[][] = Array.from({ length: Math.min(PARALLEL, left.length) }, () => []);
    left.forEach((l, i) => lanes[i % lanes.length]!.push(l));
    const stopped: string[] = [];
    await Promise.all(
      lanes.map(async (lane) => {
        for (const l of lane) {
          try {
            await runRace({ tasks: l.tasks, contestants: [l.c], seatFor, onAnswer });
          } catch (e) {
            if (!(e instanceof SpendReached)) throw e;
            stopped.push(l.c.id);
            say(`${l.c.id} stopped: ${e.message}`);
            return;
          }
        }
      }),
    );

    const answers = [...kept, ...heard];
    // The title and the file name both carry India's date, the owner's.
    const now = new Date();
    const ranOn = now.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });
    const reportFile = join(DIR, `${PREFIX}report-${STAND_IN ? "stand-in-" : ""}${now.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })}.md`);
    const labels = Object.fromEntries(contestants.map((c) => [c.id, c.label]));
    writeFileSync(
      reportFile,
      SET === "thinking"
        ? thinkingLineReport({ tasks, answers, ranOn, standIn: STAND_IN })
        : SET === "planted"
          ? plantedReport({ cases: tasks as PlantedCase[], answers, ranOn, standIn: STAND_IN, labels, changing })
          : SET === "nextgen"
            ? `${raceReport({ tasks, answers, contestants, ranOn, standIn: STAND_IN, at: NEXTGEN_REPORT_AT })}\n${nextgenVerdict(tasks, answers)}`
            : SET === "wording"
              ? wordingReport({ tasks: tasks as WordingTask[], answers, contestants, ranOn, standIn: STAND_IN })
              : raceReport({ tasks, answers, contestants, ranOn, standIn: STAND_IN }),
    );
    say(`report written to ${reportFile}`);
    say("the race's chats and waiting cards stay on the local stack: supabase db reset clears them");

    if (stopped.length === 0) {
      const got = new Set(answers.map((a) => `${a.contestantId}|${a.taskId}`));
      for (const c of contestants) for (const t of tasks) expect(got.has(`${c.id}|${t.id}`), `${c.id} ${t.id}`).toBe(true);
    }
  });
});
