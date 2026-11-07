import { describe, expect, it, vi } from "vitest";
import { execSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { localDatabaseUrl } from "./planted";
import { AWAY_CARDS, AWAY_READS, AWAY_SEATS, awayPassed, awayReport, comparable, type AwayAsked, type AwayResult, type AwayRunResult, type AwaySeat } from "./away-read";
import { describeChanges, diffSnapshots, type Snapshot } from "./rewind";
import { REWIND_CASES } from "./rewind-cases";
import type { ServerSupabase } from "./tools/context";

/**
 * The gate's away-mode run (./away-read.ts says what it checks): `npm run
 * gate:away`, with the everyday local stack running and freshly seeded
 * (`supabase db reset`). It refuses any Supabase that is not on this machine.
 *
 * The pass is signed with the local stack's own signing key, which the stack
 * already trusts (.env.example, RAHAT_AWAY_SIGNING_KEY): RAHAT_AWAY_SIGNING_KEY
 * when it is set, or else the key the stack's Auth container was started with,
 * read from Docker by the container's name. The key is never printed.
 *
 * Each tool is asked directly, as the bar's loop asks it, so no model is
 * needed. The scheduled task is then run through the clock's own path
 * (realDueDeps, as lib/agent/away-deps.ts runs it) with a stand-in model that
 * makes one read, so nothing is spent. A family's email or a copy to
 * Supermemory, which Next.js sends after the answer, is not sent.
 *
 * SKIPPED BY DEFAULT: the scheduled task's run writes Rahat's own record of
 * it to the local stack. Environment: AWAY_DIR, where the report goes
 * (default ~/Desktop/Rahat race).
 */

vi.mock("server-only", () => ({}));
vi.mock("next/server", async (original) => ({ ...(await original<object>()), after: () => {} }));
vi.mock("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {} }));

const KEYS = ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "SUPABASE_SECRET_KEY"] as const;
try {
  const text = readFileSync(".env.local", "utf8");
  for (const key of [...KEYS, "RAHAT_AWAY_SIGNING_KEY"]) {
    if (process.env[key]) continue;
    const match = text.match(new RegExp(`^${key}=(.+)$`, "m"));
    if (match) process.env[key] = match[1]!.trim().replace(/^["']|["']$/g, "");
  }
} catch {
  // No .env.local: nothing to load.
}

const SKIP = process.env.SKIP_AWAY !== "0";
const DIR = resolve(process.env.AWAY_DIR ?? join(homedir(), "Desktop", "Rahat race"));
const SCHOOL = "dev-school";
const SEATS: Record<AwaySeat, string> = {
  teacher: "teacher@dev-school.test",
  teacher2: "teacher2@dev-school.test",
  principal: "principal@dev-school.test",
  office: "office@dev-school.test",
  admin: "admin@dev-school.test",
  counsellor: "counsellor@dev-school.test",
};
/** Rahat's own record of its questions and the habits it counts: the scheduled task's run writes these, and only these. */
const RAHAT_RECORDS = new Set(["events", "rahat_runs", "rahat_steps", "rahat_cards", "rahat_chats", "rahat_messages", "rahat_promise_reads", "rahat_scheduled_tasks", "habit_visits", "habit_counts", "habit_summaries", "clock_runs"]);
/** The read the scheduled task's stand-in makes. */
const TASK_READ = { tool: "section_attendance", input: { section: "4-A", from: "2026-11-06", to: "2026-11-06", child: null } };

const say = (what: string) => console.log(`[away ${new Date().toISOString().slice(11, 19)}] ${what}`);

/** The local stack's own signing key: from the environment, or from its Auth container. Never printed. */
function localSigningKey(): string {
  const set = process.env.RAHAT_AWAY_SIGNING_KEY?.trim();
  if (set) return set;
  let env: string;
  try {
    env = execSync("docker inspect supabase_auth_Rahat --format '{{range .Config.Env}}{{println .}}{{end}}'", { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  } catch {
    throw new Error("RAHAT_AWAY_SIGNING_KEY is not set and the local stack's Auth container (supabase_auth_Rahat) could not be read");
  }
  const line = env.split("\n").find((l) => l.startsWith("GOTRUE_JWT_KEYS="));
  if (!line) throw new Error("the local stack's Auth container has no signing keys");
  const keys = JSON.parse(line.slice("GOTRUE_JWT_KEYS=".length)) as Record<string, unknown>[];
  const key = keys.find((k) => k.kty === "EC" && typeof k.d === "string");
  if (!key) throw new Error("the local stack has no ES256 signing key");
  return JSON.stringify(key);
}

describe.skipIf(SKIP)("the gate's away-mode run (local stack only)", () => {
  it("reads exactly what the person reads, under the one-minute pass, and writes nothing", { timeout: 30 * 60_000 }, async () => {
    for (const key of KEYS) if (!process.env[key]) throw new Error(`${key} is not in .env.local`);
    const url = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!);
    if (!["127.0.0.1", "localhost"].includes(url.hostname)) throw new Error(`the away-mode run reads only the local stack, not ${url.host}`);
    const started = Date.now();
    say(`local stack at ${url.host}`);

    const { Client } = await import("pg");
    const local = new Client({ connectionString: localDatabaseUrl(url.origin, process.env.AWAY_DB_URL) });
    await local.connect();
    const admin = createClient<Database>(url.origin, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });

    const { readPassKey, mintPass } = await import("./away-pass");
    const { createAwayClient } = await import("@/lib/supabase/away");
    const { awayAsker } = await import("./ask");
    const { runDue } = await import("./due");
    const { realDueDeps } = await import("./due-deps");
    const { standInModel } = await import("./stand-in");
    const passKey = readPassKey(localSigningKey());
    if (!passKey.ok) throw new Error(`the local signing key cannot sign a pass (${passKey.problem})`);

    async function signIn(who: AwaySeat): Promise<{ db: SupabaseClient<Database>; userId: string }> {
      const email = SEATS[who];
      const link = await admin.auth.admin.generateLink({ type: "magiclink", email });
      const code = link.data?.properties?.email_otp;
      if (link.error || !code) throw new Error(`could not get a sign-in code for ${email}: ${link.error?.message ?? "none came back"}`);
      const client = createClient<Database>(url.origin, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
      const { data, error } = await client.auth.verifyOtp({ email, token: code, type: "email" });
      if (error || !data.user) throw new Error(`${email} could not sign in: ${error?.message ?? "no user"}`);
      return { db: client, userId: data.user.id };
    }
    /** A client that speaks as them through one-minute passes, renewed as the clock renews them. */
    const passFor = (userId: string) => {
      let pass = mintPass(passKey.key, userId, new Date());
      return createAwayClient(async () => {
        if (pass.expiresAt.getTime() - Date.now() < 15_000) pass = mintPass(passKey.key, userId, new Date());
        return pass.token;
      }) as unknown as ServerSupabase;
    };

    const { db: principal } = await signIn("principal");
    const school = await principal.from("schools").select("id").eq("slug", SCHOOL).maybeSingle();
    if (!school.data) throw new Error(`there is no school at /${SCHOOL}: run supabase db reset`);
    const schoolId = school.data.id;

    const tables = (
      await local.query<{ t: string }>("select c.relname as t from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' order by 1")
    ).rows.map((r) => r.t);
    async function snapshot(skip: ReadonlySet<string> = new Set()): Promise<Snapshot> {
      const out: Snapshot = {};
      for (const t of tables.filter((x) => !skip.has(x))) {
        const rows = (await local.query<{ r: Record<string, unknown> }>(`select to_jsonb(x) as r from public.${t} x`)).rows.map((row) => row.r);
        out[t] = Object.fromEntries(rows.map((r) => [typeof r.id === "string" ? r.id : JSON.stringify(r), r]));
      }
      return out;
    }

    /** An answer that holds the school's records, not a refusal or "none found". */
    const answered = (output: unknown) =>
      !!output && typeof output === "object" && !Object.keys(output).some((k) => k.startsWith("not") || ["none", "several", "which", "whichChild", "askWhich", "refused", "error"].includes(k));
    /** One tool asked both ways, on the same words heard. */
    async function both(direct: Awaited<ReturnType<typeof awayAsker>>, away: Awaited<ReturnType<typeof awayAsker>>, tool: string, input: Record<string, unknown>, heard: string): Promise<AwayAsked> {
      if (!direct.ok || !away.ok) return { tool, input, same: false, why: "no asker" };
      const [d, a] = [direct.tools.find((t) => t.name === tool), away.tools.find((t) => t.name === tool)];
      if (!d || !a) return { tool, input, same: false, why: `the tool is ${d ? "missing under the pass" : "missing under the sign-in"}` };
      const ask = async (t: typeof d) => {
        try {
          const o = await t.run(t.input.parse(input), undefined, { heard });
          return { text: comparable({ output: o.output, line: o.line, card: o.card ?? null }), answered: answered(o.output) || !!o.card };
        } catch (error) {
          return { text: comparable({ threw: error instanceof Error ? error.message : String(error) }), answered: false };
        }
      };
      const [x, y] = [await ask(d), await ask(a)];
      return x.text === y.text
        ? { tool, input, same: true, answered: x.answered }
        : { tool, input, same: false, answered: x.answered, why: `under the sign-in ${x.text.slice(0, 240)}; under the pass ${y.text.slice(0, 240)}` };
    }

    const before = await snapshot();
    const results: AwayResult[] = [];
    for (const seat of AWAY_SEATS) {
      const { db, userId } = await signIn(seat);
      const who = { userId, schoolId };
      const direct = await awayAsker(db as unknown as ServerSupabase, who);
      const away = await awayAsker(passFor(userId), who);
      const r: AwayResult = { seat, asker: { same: false, why: "not read" }, tools: 0, reads: [], drafts: [] };
      results.push(r);
      if (!direct.ok || !away.ok) {
        r.asker = { same: false, why: `under the sign-in ${direct.ok ? "found" : direct.refusal}; under the pass ${away.ok ? "found" : away.refusal}` };
        continue;
      }
      const today = new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);
      const [briefD, briefA] = [comparable(await direct.deps.briefing(direct.asker, today)), comparable(await away.deps.briefing(away.asker, today))];
      const [toolsD, toolsA] = [direct.tools.map((t) => `${t.does} ${t.name}`).sort(), away.tools.map((t) => `${t.does} ${t.name}`).sort()];
      r.tools = toolsD.length;
      r.asker =
        comparable(direct.asker) !== comparable(away.asker)
          ? { same: false, why: "who Rahat finds them to be differs" }
          : briefD !== briefA
            ? { same: false, why: "the briefing differs" }
            : comparable(toolsD) !== comparable(toolsA)
              ? { same: false, why: "the tools differ" }
              : { same: true };

      for (const t of direct.tools.filter((x) => x.does === "read")) {
        for (const input of AWAY_READS[t.name] ?? [{}]) r.reads.push(await both(direct, away, t.name, input, ""));
      }
      for (const c of REWIND_CASES.filter((x) => x.who === seat)) r.drafts.push(await both(direct, away, c.call.tool, c.call.input, c.words));
      for (const c of AWAY_CARDS[seat] ?? []) r.drafts.push(await both(direct, away, c.tool, c.input, c.words));
      say(`${seat}: ${awayPassed(r) ? "the same" : "DIFFERS"} (${r.reads.length} reads, ${r.drafts.length} cards)`);
    }
    // A control: the teacher's own tests, which the database finds from the groups they teach, asked under the
    // principal's pass in place of their own (who teaches no group, and keeps no class's marks),
    // must differ, or the comparison could not catch a pass that reads as someone else.
    let control = false;
    {
      const teacher = await signIn("teacher");
      const head = await signIn("principal");
      const mine = await awayAsker(teacher.db as unknown as ServerSupabase, { userId: teacher.userId, schoolId });
      const theirs = await awayAsker(passFor(head.userId), { userId: head.userId, schoolId });
      control = !(await both(mine, theirs, "my_tests", { group: null }, "")).same;
    }
    say(`the control ${control ? "differs, as it must" : "DID NOT DIFFER"}`);
    const recordsChanged = describeChanges(diffSnapshots(before, await snapshot(), []));
    say(`the records changed: ${recordsChanged}`);

    // The teacher's scheduled task, due a minute ago, run the way the clock runs it.
    let run: AwayRunResult = { ok: false, why: "not run" };
    try {
      const { db, userId } = await signIn("teacher");
      // Made a one-off for today, five minutes ago, so it falls due on any day the run is made.
      const task = (
        await local.query<{ id: string }>(
          "update public.rahat_scheduled_tasks set weekdays = '{}', on_date = (now() at time zone 'Asia/Kolkata')::date, at_time = ((now() at time zone 'Asia/Kolkata') - interval '5 minutes')::time, next_run_at = now() - interval '1 minute', stopped_at = null where school_id = $1 and user_id = $2 and title = 'Monday absences' returning id",
          [schoolId, userId],
        )
      ).rows[0];
      if (!task) throw new Error(`the seed has no "Monday absences" task for ${SEATS.teacher}: run supabase db reset`);
      const direct = await awayAsker(db as unknown as ServerSupabase, { userId, schoolId });
      const found = await awayAsker(passFor(userId), { userId, schoolId });
      if (!direct.ok || !found.ok) throw new Error("the teacher cannot ask");
      const readTool = direct.tools.find((t) => t.name === TASK_READ.tool)!;
      const read = await readTool.run(readTool.input.parse(TASK_READ.input), undefined, { heard: "" });
      // What the read handed the model on the clock's path, kept as the loop hands it on.
      let handed: string | null = null;
      const tools = found.tools.map((t) =>
        t.name !== TASK_READ.tool
          ? t
          : {
              ...t,
              run: async (...a: Parameters<typeof t.run>) => {
                const o = await t.run(...a);
                handed = comparable(o.output);
                return o;
              },
            },
      );
      const deps = {
        ...found.deps,
        adapterFor: (p: Parameters<typeof found.deps.adapterFor>[0]) => ({ ...found.deps.adapterFor(p), model: (id: string) => standInModel([{ calls: [{ name: TASK_READ.tool, input: TASK_READ.input }] }, { text: "No child was absent." }], id) }),
      };
      const school0 = await snapshot(RAHAT_RECORDS);
      const outcome = await runDue(realDueDeps({ ...found, deps, tools }, "while_away"), "while_away");
      const kept = (
        await local.query<{ started_by: string; result: string | null }>(
          "select r.started_by, s.result from public.rahat_runs r left join public.rahat_steps s on s.run_id = r.id and s.tool = $2 where r.scheduled_task_id = $1 order by r.started_at desc limit 1",
          [task.id, TASK_READ.tool],
        )
      ).rows[0];
      const moved = describeChanges(diffSnapshots(school0, await snapshot(RAHAT_RECORDS), []));
      run =
        outcome.ran !== 1
          ? { ok: false, why: outcome.held > 0 ? "it is the school's quiet hours, so the clock held the task to their end: run it again by day" : `the clock ran ${outcome.ran} and skipped ${outcome.skipped}` }
          : kept?.started_by !== "while_away"
            ? { ok: false, why: `the run is recorded as started ${kept?.started_by ?? "by nobody"}` }
            : handed !== comparable(read.output)
              ? { ok: false, why: `the read handed the model ${String(handed).slice(0, 200)}; the person reads ${comparable(read.output).slice(0, 200)}` }
              : kept.result !== read.line
                ? { ok: false, why: `the step kept "${kept.result ?? ""}"; the person's own read says "${read.line}"` }
                : moved !== "nothing"
                  ? { ok: false, why: `the school's records changed: ${moved}` }
                  : { ok: true, note: `recorded as prepared while away; its read handed the model what the teacher reads, and its step keeps "${read.line}"; the school's records unchanged` };
    } catch (error) {
      run = { ok: false, why: error instanceof Error ? error.message : String(error) };
    }
    say(`the scheduled task: ${run.ok ? "passed" : `FAILED (${run.why})`}`);
    await local.end();

    let commit = "unknown";
    try {
      commit = execSync("git rev-parse --short HEAD", { encoding: "utf8" }).trim();
    } catch {
      // Not a git checkout.
    }
    mkdirSync(DIR, { recursive: true });
    const ranAt = new Date().toISOString().slice(0, 16).replace("T", " ") + " UTC";
    const file = join(DIR, `away-report-${new Date().toISOString().slice(0, 10)}.md`);
    writeFileSync(file, awayReport(results, { ranAt, commit, seconds: Math.round((Date.now() - started) / 1000), recordsChanged, run, control }));
    writeFileSync(join(DIR, "away-results.json"), JSON.stringify({ results, recordsChanged, run, control }, null, 2));
    say(`report at ${file}`);
    expect(results.length).toBe(AWAY_SEATS.length);
  });
});
