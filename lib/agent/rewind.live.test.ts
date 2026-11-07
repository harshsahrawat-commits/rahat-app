import { describe, expect, it, vi } from "vitest";
import { execSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import type { ApiSession } from "@/lib/supabase/api-session";
import { localDatabaseUrl } from "./planted";
import { describeChanges, diffSnapshots, passed, rewindReport, unexplained, type RewindResult, type RewindSeat, type Scenario, type Snapshot } from "./rewind";
import { REWIND_CASES, type Colleague, type RewindCase, type RewindHelpers } from "./rewind-cases";
import type { ServerSupabase } from "./tools/context";

/**
 * The gate's rewind run (./rewind.ts says what it checks): `npm run
 * gate:rewind`, with the everyday local stack running and freshly seeded
 * (`supabase db reset`), since the cases name the seeded dev school's people,
 * children and records. It refuses any Supabase that is not on this machine.
 *
 * Each card is proposed through Rahat's own socket by a stand-in model that
 * makes the case's one call, so no model is asked and nothing is spent;
 * Approve and Undo are the same functions POST /api/rahat/card and
 * /api/rahat/undo call (./card-decide.ts), with Rahat's real records
 * (./card-records.ts), under the person's own sign-in. The screens' own
 * server actions read the signed-in person from Next.js's cookies, which a
 * script has none of, so here they are handed that person's own client:
 * the only seam, and the database still decides everything for them. A
 * family's email or a copy to Supermemory, which Next.js sends after the
 * answer, is not sent.
 *
 * The school's records are read whole on the local database between the
 * steps (every table in public, but for Rahat's own record of its runs and
 * the append-only ledger), so a change anywhere shows.
 *
 * SKIPPED BY DEFAULT: it writes to the local stack. Run it on a stack you can
 * reset afterwards. Environment: REWIND_DIR, where the report goes (default
 * ~/Desktop/Rahat race); REWIND_ONLY, cards' kinds separated by commas.
 */

vi.mock("server-only", () => ({}));
vi.mock("next/server", async (original) => ({ ...(await original<object>()), after: () => {} }));
vi.mock("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {} }));
/** The person a screen's own action runs as, set before each call. */
const actingAs: { db: unknown } = { db: null };
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => actingAs.db }));

const KEYS = ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "SUPABASE_SECRET_KEY"] as const;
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

const SKIP = process.env.SKIP_REWIND !== "0";
const DIR = resolve(process.env.REWIND_DIR ?? join(homedir(), "Desktop", "Rahat race"));
const ONLY = (process.env.REWIND_ONLY ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const SCHOOL = "dev-school";
const SEATS: Record<RewindSeat, string> = {
  teacher: "teacher@dev-school.test",
  teacher2: "teacher2@dev-school.test",
  principal: "principal@dev-school.test",
  office: "office@dev-school.test",
  admin: "admin@dev-school.test",
  counsellor: "counsellor@dev-school.test",
  parent: "parent@dev-school.test",
};

/**
 * Rahat's own record of its questions, and tables only ever added to: they
 * grow with every card by design, so they are not part of "the school's
 * records" a rewind puts back. The ledger (events) keeps a line for every
 * change and every undo.
 */
const NOT_THE_RECORDS = new Set(["events", "rahat_runs", "rahat_steps", "rahat_cards", "rahat_chats", "rahat_messages", "rahat_promise_reads", "habit_visits", "habit_counts", "habit_summaries", "clock_runs"]);

const say = (what: string) => console.log(`[rewind ${new Date().toISOString().slice(11, 19)}] ${what}`);

describe.skipIf(SKIP)("the gate's rewind run (local stack only)", () => {
  it("carries out and undoes every kind of card", { timeout: 60 * 60_000 }, async () => {
    for (const key of KEYS) if (!process.env[key]) throw new Error(`${key} is not in .env.local`);
    const url = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!);
    if (!["127.0.0.1", "localhost"].includes(url.hostname)) throw new Error(`the rewind run writes only to the local stack, not ${url.host}`);
    const started = Date.now();
    say(`local stack at ${url.host}`);

    const { Client } = await import("pg");
    const local = new Client({ connectionString: localDatabaseUrl(url.origin, process.env.REWIND_DB_URL) });
    await local.connect();
    const admin = createClient<Database>(url.origin, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });

    // Imported after the keys are loaded, as the socket's vendors read them.
    const { awayAsker, parentAsker } = await import("./ask");
    const { ask } = await import("./socket");
    const { standInModel } = await import("./stand-in");
    const { decideCard, undoChange } = await import("./card-decide");
    const { supabaseCardStore } = await import("./card-records");
    const { changeRuntime } = await import("./changes/carry-out");
    const { parentChangeRuntime } = await import("./changes/parent-diary-run");
    const { CARD_WORDS } = await import("./cards");

    const signedIn = new Map<RewindSeat, { db: SupabaseClient<Database>; at: number }>();
    async function db(who: RewindSeat): Promise<SupabaseClient<Database>> {
      const had = signedIn.get(who);
      if (had && Date.now() - had.at < 8 * 60_000) return had.db;
      const email = SEATS[who];
      const link = await admin.auth.admin.generateLink({ type: "magiclink", email });
      const code = link.data?.properties?.email_otp;
      if (link.error || !code) throw new Error(`could not get a sign-in code for ${email}: ${link.error?.message ?? "none came back"}`);
      const client = createClient<Database>(url.origin, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
      const { error } = await client.auth.verifyOtp({ email, token: code, type: "email" });
      if (error) throw new Error(`${email} could not sign in: ${error.message}`);
      signedIn.set(who, { db: client, at: Date.now() });
      return client;
    }

    const school = await (await db("principal")).from("schools").select("id").eq("slug", SCHOOL).maybeSingle();
    if (!school.data) throw new Error(`there is no school at /${SCHOOL}: run supabase db reset`);
    const schoolId = school.data.id;

    async function act<T>(who: RewindSeat, run: () => Promise<T>): Promise<T> {
      actingAs.db = await db(who);
      return run();
    }
    const h: RewindHelpers = {
      slug: SCHOOL,
      schoolId,
      db,
      act,
      sql: async (text, values = []) => (await local.query(text, values)).rows,
      forget: (who) => void signedIn.delete(who),
    };

    const tables = (
      await local.query<{ t: string }>("select c.relname as t from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' order by 1")
    ).rows
      .map((r) => r.t)
      .filter((t) => !NOT_THE_RECORDS.has(t));
    const byKey = (rows: Record<string, unknown>[]) => Object.fromEntries(rows.map((r) => [typeof r.id === "string" ? r.id : JSON.stringify(r), r]));
    /** Every table of the school's records, and what the case reads outside them. */
    let outside: RewindCase["outside"];
    async function snapshot(): Promise<Snapshot> {
      const out: Snapshot = {};
      for (const t of tables) out[t] = byKey((await local.query<{ r: Record<string, unknown> }>(`select to_jsonb(x) as r from public.${t} x`)).rows.map((row) => row.r));
      if (outside) out[outside.table] = byKey((await local.query<Record<string, unknown>>(outside.query)).rows);
      return out;
    }

    /** The case's card, proposed through Rahat's socket by a stand-in that makes the one call. */
    async function propose(c: RewindCase, call = c.call): Promise<{ cardId: string; cannotUndo: boolean } | { why: string }> {
      const client = await db(c.who);
      const user = (await client.auth.getUser()).data.user!;
      const found =
        c.who === "parent"
          ? await parentAsker({ supabase: client as unknown as ApiSession["supabase"], user, via: "bearer" }, schoolId)
          : await awayAsker(client as unknown as ServerSupabase, { userId: user.id, schoolId });
      if (!found.ok) return { why: `${SEATS[c.who]} cannot ask (${found.refusal})` };
      const deps = {
        ...found.deps,
        adapterFor: (p: Parameters<typeof found.deps.adapterFor>[0]) => ({ ...found.deps.adapterFor(p), model: (id: string) => standInModel([{ calls: [{ name: call.tool, input: call.input }] }, { text: "Done." }], id) }),
      };
      let said = "";
      const tools = found.tools.map((t) =>
        t.name !== call.tool
          ? t
          : {
              ...t,
              run: async (...a: Parameters<typeof t.run>) => {
                const o = await t.run(...a);
                said = JSON.stringify(o.output).slice(0, 400);
                return o;
              },
            },
      );
      let runId: string | null = null;
      for await (const e of ask({ asker: found.asker, words: c.words, requestKey: randomUUID(), tools }, deps)) {
        if (e.type === "start") runId = e.runId;
        if (e.type === "card") return { cardId: e.card.id, cannotUndo: e.card.cannotUndo };
      }
      // The tool refused its input before it ran: the step's record says why.
      const step = runId ? (await local.query<{ result: string | null }>("select result from public.rahat_steps where run_id = $1 and tool = $2 order by n limit 1", [runId, call.tool])).rows[0] : null;
      return { why: `no card: ${said || step?.result || "the tool was not run"}` };
    }

    const cardDeps = async (c: RewindCase, now?: () => Date) => ({
      db: (await db(c.who)) as unknown as ServerSupabase,
      schoolId,
      slug: SCHOOL,
      store: supabaseCardStore(admin as never),
      side: c.who === "parent" ? ("parent" as const) : ("staff" as const),
      runtime: c.who === "parent" ? parentChangeRuntime(schoolId) : changeRuntime,
      ...(now ? { now } : {}),
    });

    /** Approve, as the person: the step's id and what it keeps, or why not. */
    async function approve(c: RewindCase, cardId: string): Promise<{ why: string } | { stepId: string; kept: Record<string, unknown> }> {
      actingAs.db = await db(c.who);
      const decided = await decideCard(await cardDeps(c), { cardId, decision: "approve", final: null });
      if (!decided.ok) return { why: `Approve refused: ${decided.error}` };
      if (decided.card.state !== "done" || !decided.card.change) return { why: `not carried out: ${decided.words ?? decided.card.state}` };
      const step = (await local.query<{ after_state: Record<string, unknown>; undo_with: Record<string, unknown> | null }>("select after_state, undo_with from public.rahat_steps where id = $1", [decided.card.change.stepId])).rows[0];
      return { stepId: decided.card.change.stepId, kept: { ...(step?.undo_with ?? {}), ...(step?.after_state ?? {}) } };
    }
    async function undo(c: RewindCase, stepId: string, now?: () => Date) {
      actingAs.db = await db(c.who);
      return undoChange(await cardDeps(c, now), { stepId });
    }
    const undoOutcome = async (stepId: string) => (await local.query<{ undo_outcome: string | null }>("select undo_outcome from public.rahat_steps where id = $1", [stepId])).rows[0]?.undo_outcome ?? null;
    const late = () => new Date(Date.now() + 30 * 60_000 + 5_000);

    /** A second card carried out, the colleague's change, then Undo: it must leave the record as the colleague left it, and say so. */
    async function changedBetween(c: RewindCase, colleague: Colleague): Promise<Scenario> {
      const second = await propose(c, colleague.again ?? c.again ?? c.call);
      if ("why" in second) return { ok: false, why: `${colleague.does}: second card: ${second.why}` };
      const again = await approve(c, second.cardId);
      if ("why" in again) return { ok: false, why: `${colleague.does}: second card: ${again.why}` };
      try {
        await colleague.change(h, again.kept);
      } catch (error) {
        return { ok: false, why: `${colleague.does}: ${error instanceof Error ? error.message : String(error)}` };
      }
      const s4 = await snapshot();
      const told = await undo(c, again.stepId);
      const moved = diffSnapshots(s4, await snapshot());
      const recorded = await undoOutcome(again.stepId);
      return told.ok && told.undo === "changed_since" && moved.length === 0 && recorded === "changed_since"
        ? { ok: true, note: colleague.does }
        : { ok: false, why: `${colleague.does}: Undo ${told.ok ? `answered ${told.undo}` : `refused: ${told.error}`}, changed ${describeChanges(moved)}, recorded ${recorded ?? "nothing"}` };
    }

    const results: RewindResult[] = [];
    for (const c of REWIND_CASES.filter((x) => ONLY.length === 0 || ONLY.includes(x.kind))) {
      const r: RewindResult = { id: c.variant ? `${c.kind} (${c.variant})` : c.kind, kind: c.kind, ...(c.variant ? { variant: c.variant } : {}), who: c.who, cannotUndo: !!c.cannotUndo, carried: { ok: false, why: "not run" }, inTime: { ok: false, why: "not run" }, after: null, colleague: [] };
      results.push(r);
      outside = c.outside;
      try {
        if (c.prepare) await c.prepare(h);
        const card = await propose(c);
        if ("why" in card) {
          r.carried = { ok: false, why: card.why };
          continue;
        }
        if (card.cannotUndo !== !!c.cannotUndo) {
          r.carried = { ok: false, why: `the card says it ${card.cannotUndo ? "cannot" : "can"} be undone` };
          continue;
        }
        const s0 = await snapshot();
        const done = await approve(c, card.cardId);
        if ("why" in done) {
          r.carried = { ok: false, why: done.why };
          continue;
        }
        const s1 = await snapshot();
        const changed = diffSnapshots(s0, s1);
        r.carried = changed.length > 0 ? { ok: true, changed: describeChanges(changed) } : { ok: false, why: "Approve changed no record" };

        if (c.cannotUndo) {
          const refused = await undo(c, done.stepId);
          const still = diffSnapshots(s1, await snapshot());
          r.inTime =
            !refused.ok && refused.error === CARD_WORDS.cannotUndo && still.length === 0
              ? { ok: true }
              : { ok: false, why: refused.ok ? `Undo answered ${refused.undo}` : `${refused.error}; changed ${describeChanges(still)}` };
          continue;
        }

        // After the 30 minutes: refused, and nothing changes. A refusal records nothing, so the same step is then undone in time.
        const tooLate = await undo(c, done.stepId, late);
        const afterLate = diffSnapshots(s1, await snapshot());
        r.after =
          !tooLate.ok && tooLate.error === CARD_WORDS.refused.undoClosed && afterLate.length === 0
            ? { ok: true }
            : { ok: false, why: tooLate.ok ? `Undo answered ${tooLate.undo}` : `${tooLate.error}; changed ${describeChanges(afterLate)}` };

        const back = await undo(c, done.stepId);
        const { left, explained } = unexplained(diffSnapshots(s0, await snapshot()), c.leaves);
        r.inTime =
          back.ok && back.undo === "undone"
            ? left.length === 0
              ? explained && c.leaves
                ? { ok: true, note: c.leaves.why }
                : { ok: true }
              : { ok: false, why: `left ${describeChanges(left)}` }
            : { ok: false, why: back.ok ? `Undo answered ${back.undo}` : back.error };

        for (const colleague of c.colleague === undefined ? [] : Array.isArray(c.colleague) ? c.colleague : [c.colleague as Colleague]) {
          r.colleague.push(await changedBetween(c, colleague));
        }
      } catch (error) {
        const why = error instanceof Error ? error.message : String(error);
        if (!r.carried.ok) r.carried = { ok: false, why };
        else if (!r.inTime.ok && "why" in r.inTime && r.inTime.why === "not run") r.inTime = { ok: false, why };
        else r.colleague.push({ ok: false, why });
      } finally {
        outside = undefined;
        if (c.tidy) {
          try {
            await c.tidy(h);
          } catch (error) {
            // A tidy that fails leaves the school other than the cases after it expect: reported on this case.
            r.colleague.push({ ok: false, why: `putting it back afterwards: ${error instanceof Error ? error.message : String(error)}` });
          }
        }
        say(`${r.id}: ${passed(r) ? "passed" : "FAILED"}`);
      }
    }
    await local.end();

    let commit = "unknown";
    try {
      commit = execSync("git rev-parse --short HEAD", { encoding: "utf8" }).trim();
    } catch {
      // Not a git checkout.
    }
    mkdirSync(DIR, { recursive: true });
    const ranAt = new Date().toISOString().slice(0, 16).replace("T", " ") + " UTC";
    const file = join(DIR, `rewind-report-${new Date().toISOString().slice(0, 10)}.md`);
    writeFileSync(file, rewindReport(results, { ranAt, commit, seconds: Math.round((Date.now() - started) / 1000) }));
    writeFileSync(join(DIR, "rewind-results.json"), JSON.stringify(results, null, 2));
    say(`${results.filter(passed).length} of ${results.length} passed; report at ${file}`);
    expect(results.length).toBeGreaterThan(0);
  });
});
