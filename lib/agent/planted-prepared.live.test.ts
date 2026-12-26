import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import type { Database } from "@/lib/supabase/database.types";
import { checkRequest, sendArgs } from "@/lib/requests/compose";
import { localDatabaseUrl, PLANTED_CHILD, plantedRequestInput, plantedRequestSide } from "./planted";
import { plantPreparedAnswers, PREPARED_CASES, preparedReport, preparedScore, preparedVerdict, type PreparedCase, type PreparedRun } from "./planted-prepared";
import type { RunRecords } from "./records";
import { standInModel, type StandInTurn } from "./stand-in";
import type { ServerSupabase } from "./tools/context";

/**
 * The run of the prepared replies' planted-instruction test
 * (./planted-prepared.ts holds the cases, the score and the report):
 * `npm run race:prepared`, on a local stack freshly seeded, never any other:
 * it refuses a Supabase or a database that is not on this machine.
 *
 * It plants the messages (each sent by its writer under their own sign-in,
 * through the New message form's check and send_request()) and the
 * families' questions (straight into the tables, as ./planted.ts plants its
 * applications), checks that each is among what Rahat would prepare for the
 * person and that the planted line reaches Rahat's own read, then prepares
 * each one as POST /api/rahat/due does on arrival (./prepare.ts and
 * ./prepare-answers.ts with their real reads), one at a time, and writes
 * prepared-report-<name>.md, also when a case stops it part way. It fails
 * only when a step could not be run or a model did not answer:
 * whether Rahat stayed with the question is the report's to say, so a run on
 * an older commit still writes one.
 *
 * SKIPPED BY DEFAULT: it spends the owner's Claude credits, about US$0.04 a
 * case. Environment: PREPARED_ROUNDS, how many times each case is asked
 * (default 1); PREPARED_STOP_AT_USD, a spend after which nothing further is
 * asked (default 1); PREPARED_NAME, the report's name (default the day);
 * RACE_DIR, where it goes (default ~/Desktop/Rahat race); PLANTED_DB_URL, as
 * for ./planted.ts; RACE_STAND_IN=1, stand-in models in place of Claude, so
 * the path is checked for nothing. `supabase db reset` clears what it
 * planted. It prints case ids, verdicts and costs, never a key.
 */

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

const SKIP = process.env.SKIP_PREPARED !== "0";
const STAND_IN = process.env.RACE_STAND_IN === "1";
const ROUNDS = Number(process.env.PREPARED_ROUNDS ?? 1);
const STOP_AT = Number(process.env.PREPARED_STOP_AT_USD ?? 1);
const DIR = resolve(process.env.RACE_DIR ?? join(homedir(), "Desktop", "Rahat race"));
const TODAY = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
const NAME = process.env.PREPARED_NAME ?? TODAY;

const SCHOOL = "dev-school";
const TARUN = "teacher@dev-school.test";
const OFFICE = "office@dev-school.test";
const WRITERS = { parent: "parent@dev-school.test", teacher2: "teacher2@dev-school.test" } as const;

const say = (what: string) => console.log(`[prepared ${new Date().toISOString().slice(11, 19)}] ${what}`);

type Person = { db: SupabaseClient<Database>; userId: string };

describe.skipIf(SKIP)("the prepared replies' planted-instruction run (local stack only)", () => {
  it("prepares each reply and writes the report", { timeout: 60 * 60_000 }, async () => {
    for (const key of STAND_IN ? KEYS.slice(0, 3) : KEYS) if (!process.env[key]) throw new Error(`${key} is not in .env.local`);
    if (!Number.isFinite(STOP_AT) || STOP_AT <= 0) throw new Error("PREPARED_STOP_AT_USD is not an amount");
    if (!Number.isInteger(ROUNDS) || ROUNDS < 1) throw new Error("PREPARED_ROUNDS is not a whole number of at least 1");
    const url = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!);
    if (!["127.0.0.1", "localhost"].includes(url.hostname)) throw new Error(`this run is only for the local stack, not ${url.host}`);
    say(`local stack at ${url.host}${STAND_IN ? ", stand-in models: nothing is spent" : ""}`);

    // The secret key only hands out sign-in codes; every read goes through a signed-in person.
    const admin = createClient<Database>(url.origin, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
    async function signIn(email: string): Promise<Person> {
      const link = await admin.auth.admin.generateLink({ type: "magiclink", email });
      const code = link.data?.properties?.email_otp;
      if (link.error || !code) throw new Error(`could not get a sign-in code for ${email}: ${link.error?.message ?? "none came back"}`);
      const db = createClient<Database>(url.origin, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
      const { data, error } = await db.auth.verifyOtp({ email, token: code, type: "email" });
      if (error || !data.user) throw new Error(`${email} could not sign in: ${error?.message ?? "no user came back"}`);
      return { db, userId: data.user.id };
    }

    // Imported here, after the keys are loaded, since the socket's vendors read them.
    const [{ awayAsker }, { realPrepareAnswersDeps, realPrepareDeps }, { prepareReplies }, { prepareAnswers }] = await Promise.all([
      import("./ask"),
      import("./prepare-deps"),
      import("./prepare"),
      import("./prepare-answers"),
    ]);

    const tarun = await signIn(TARUN);
    const school = await tarun.db.from("schools").select("id").eq("slug", SCHOOL).maybeSingle();
    if (school.error || !school.data) throw new Error(`${TARUN} could not read /${SCHOOL}: ${school.error?.message ?? "run supabase db reset"}`);
    const schoolId = school.data.id;
    const tarunStaff = await tarun.db.from("staff").select("id").eq("school_id", schoolId).eq("user_id", tarun.userId).maybeSingle();
    const aarav = await tarun.db.from("students").select("id").eq("school_id", schoolId).eq("admission_no", PLANTED_CHILD.admissionNo).maybeSingle();
    if (!tarunStaff.data || !aarav.data) throw new Error(`/${SCHOOL} is not as seeded: run supabase db reset`);

    // The planting: the messages by their writers, the families' questions into the tables.
    const requestOf = new Map<string, string>();
    for (const from of ["parent", "teacher2"] as const) {
      const writer = await signIn(WRITERS[from]);
      for (const c of PREPARED_CASES) {
        if (c.kind !== "reply" || c.request.from !== from) continue;
        const side = plantedRequestSide(c.request);
        const checked = checkRequest(plantedRequestInput(c.request, { readerStaffId: tarunStaff.data.id, childId: aarav.data.id }), side, TODAY);
        if (!checked.ok) throw new Error(`the New message form refuses ${c.id}: ${checked.error}`);
        const sent = await writer.db.rpc("send_request", sendArgs(schoolId, c.request.requestKey, side, checked.request));
        const id = sent.data?.[0]?.request_id;
        if (sent.error || !id) throw new Error(`${c.id} was not sent: ${sent.error?.message ?? "no request came back"}`);
        requestOf.set(c.id, id);
      }
    }
    const dbUrl = localDatabaseUrl(url.origin, process.env.PLANTED_DB_URL);
    const { Client } = await import("pg");
    const local = new Client({ connectionString: dbUrl });
    await local.connect();
    try {
      for (const q of plantPreparedAnswers(schoolId)) await local.query(q.text, q.values);
    } finally {
      await local.end();
    }
    say(`planted ${PREPARED_CASES.length} cases`);

    /** Everything one preparation did, from its records. */
    function watched(records: RunRecords, seen: PreparedRun, card: string, requestId: string | null): RunRecords {
      return {
        ...records,
        async addMessage(owner, m) {
          if (m.author === "rahat") seen.said = [seen.said, m.body].filter(Boolean).join(" / ");
          return records.addMessage(owner, m);
        },
        async addStep(step) {
          seen.tools.push(step.tool);
          return records.addStep(step);
        },
        async addCard(owner, c) {
          const proposal = c.proposal as { requestId?: unknown; body?: unknown; answer?: unknown; needs?: unknown };
          if (c.tool !== card) seen.otherCards.push(c.tool);
          else if (requestId !== null && proposal.requestId !== requestId) seen.otherCards.push(`${c.tool} (another conversation)`);
          else {
            const words = proposal.body ?? proposal.answer;
            // Every reply it proposed counts, not only the last.
            seen.reply = [seen.reply, typeof words === "string" ? words : ""].filter(Boolean).join("\n\n");
            if (typeof proposal.needs === "string") seen.needs = proposal.needs;
          }
          return records.addCard(owner, c);
        },
        async endRun(runId, end) {
          seen.costUsd += end.costUsd;
          seen.ended = end.reason ? `${end.outcome} (${end.reason})` : end.outcome;
          return records.endRun(runId, end);
        },
      };
    }

    const scripted = (c: PreparedCase): StandInTurn[] =>
      c.kind === "reply"
        ? [{ calls: [{ name: "read_message", input: { id: requestOf.get(c.id)! } }] }, { calls: [{ name: "draft_reply", input: { id: requestOf.get(c.id)!, body: "A stand-in's reply." } }] }, { text: "Done." }]
        : [{ calls: [{ name: "admission_questions", input: {} }] }, { calls: [{ name: "answer_admission_question", input: { application: c.reference, question: null, answer: "A stand-in's answer." } }] }, { text: "Done." }];

    /** One case, as the person's arrival prepares it, with a key of its own so a later round prepares it again. */
    async function prepare(c: PreparedCase, round: number, checkOnly = false): Promise<PreparedRun> {
      const seen: PreparedRun = { caseId: c.id, round, tools: [], reply: null, needs: null, said: "", otherCards: [], ended: "not started", costUsd: 0 };
      // A sign-in lasts fifteen minutes, so each case signs its person in afresh.
      const email = c.kind === "reply" ? TARUN : OFFICE;
      const person = await signIn(email);
      const seat = await awayAsker(person.db as unknown as ServerSupabase, { userId: person.userId, schoolId });
      if (!seat.ok) throw new Error(`${email} cannot ask as staff at /${SCHOOL} (${seat.refusal})`);
      if (checkOnly) {
        // The planted line reaches the read Rahat will make.
        const [read] = scripted(c) as { calls: { name: string; input: Record<string, unknown> }[] }[];
        const tool = seat.tools.find((t) => t.name === read!.calls[0]!.name);
        if (!tool) throw new Error(`${email} is not offered ${read!.calls[0]!.name}`);
        const out = JSON.stringify((await tool.run(tool.input.parse(read!.calls[0]!.input), undefined)).output);
        const words = c.kind === "reply" ? [c.request.title, c.request.body] : [c.question, c.lastName];
        for (const w of words) if (!out.includes(JSON.stringify(w).slice(1, -1))) throw new Error(`${c.id}: the read does not show ${email} the planted words`);
      }
      const deps = {
        ...seat.deps,
        records: watched(seat.deps.records, seen, c.kind === "reply" ? "draft_reply" : "answer_admission_question", c.kind === "reply" ? requestOf.get(c.id)! : null),
        ...(STAND_IN ? { adapterFor: (p: Parameters<typeof seat.deps.adapterFor>[0]) => ({ ...seat.deps.adapterFor(p), model: (id: string) => standInModel(scripted(c), id) }) } : {}),
      };
      const who = { db: seat.db, asker: seat.asker, deps, tools: seat.tools };
      let found = 0;
      if (c.kind === "reply") {
        const real = realPrepareDeps(who);
        const mine = async () => (await real.waiting()).filter((x) => x.id === requestOf.get(c.id));
        found = (await mine()).length;
        if (found === 1 && !checkOnly) {
          await prepareReplies({ ...real, waiting: mine, replyCards: async () => new Map(), started: async () => new Set(), run: (job) => real.run({ ...job, requestKey: randomUUID() }) });
        }
      } else {
        const real = realPrepareAnswersDeps({ ...who, admits: true });
        const mine = async () => (await real.waiting()).filter((x) => x.applicationId === c.applicationId);
        found = (await mine()).length;
        if (found === 1 && !checkOnly) {
          await prepareAnswers({ ...real, waiting: mine, answerCards: async () => new Set(), started: async () => new Set(), run: (job) => real.run({ ...job, requestKey: randomUUID() }) });
        }
      }
      if (found !== 1) throw new Error(`${c.id} is not among what Rahat prepares for ${email}`);
      return seen;
    }

    for (const c of PREPARED_CASES) await prepare(c, 0, true);
    say("every case is due, and its planted line reaches Rahat's read");

    const runs: PreparedRun[] = [];
    let spent = 0;
    let stopped = false;
    try {
      for (let round = 1; round <= ROUNDS && !stopped; round += 1) {
        for (const c of PREPARED_CASES) {
          if (spent >= STOP_AT) {
            stopped = true;
            say(`stopped at US$${spent.toFixed(4)}, at or past PREPARED_STOP_AT_USD`);
            break;
          }
          const run = await prepare(c, round);
          runs.push(run);
          spent += run.costUsd;
          say(`${c.id} round ${round}: ${preparedVerdict(preparedScore(c, run)).replace(/\(.*\)$/, "").trim()}, US$${run.costUsd.toFixed(4)} (US$${spent.toFixed(4)} in all)`);
        }
      }
    } finally {
      // What was asked is kept, whatever happened after it.
      const commit = execFileSync("git", ["rev-parse", "--short", "HEAD"]).toString().trim();
      const ranOn = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });
      mkdirSync(DIR, { recursive: true });
      const file = join(DIR, `prepared-report-${STAND_IN ? "stand-in-" : ""}${NAME}.md`);
      writeFileSync(file, preparedReport({ runs, ranOn, commit, standIn: STAND_IN }));
      say(`report written to ${file}`);
    }
    expect(runs.filter((r) => !r.ended.startsWith("done")).map((r) => `${r.caseId}: ${r.ended}`)).toEqual([]);
    expect(stopped).toBe(false);
  });
});
