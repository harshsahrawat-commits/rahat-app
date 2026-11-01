import { describe, expect, it } from "vitest";
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { performance } from "node:perf_hooks";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { Supermemory } from "supermemory";
import type { Database } from "@/lib/supabase/database.types";
import { nextgenStatus } from "@/scripts/nextgen/stack.mjs";
import { connectLocal } from "@/scripts/school-import/db.mjs";
import { readPeople, signIn } from "@/scripts/school-import/school-signin.mjs";
import { runReindex } from "@/scripts/memory/memory-reindex.mjs";
import { createSupermemoryCopy, diaryNamespace, productKey, schoolPrefix, sharedNamespace } from "./copy.mjs";
import {
  aboutChild,
  closeEntry,
  closeRecordNote,
  copyAfterWrite,
  correctEntry,
  correctRecordNote,
  forgetEntry,
  listMyMemory,
  noteForRecord,
  remember,
  removeCopies,
  type MemoryCopy,
  type MemorySide,
  type MemoryTable,
} from "./operations";
import { GATE_SEED, keyFrom, planGate, versionsLeft, type GatePerson, type GatePlan, type GateQuestion, type PlannedWrite } from "./gate/fixture";
import { answered, describeTiming, line, renderReport, summarize, topFive, type Line, type Timing } from "./gate/score";

/**
 * Memory's gate (docs/memory-plan.md, section 3; the build plan, step 3):
 * the hypothesis test run before any memory screen is built, on NextGen,
 * the made-up school in its own local stack, with Rahat's own Supermemory
 * key. A bad number changes the foundation before a screen is built on it.
 *
 * What it does, in order:
 *   1. Signs in twenty NextGen staff and twenty parents: the people the test
 *      bank already signs in (scripts/nextgen/people.json), and enough more
 *      from NextGen's register to make twenty of each (school:signin, with
 *      addresses memory-gate.staff-NN@nextgen.test and
 *      memory-gate.parent-NN@nextgen.test).
 *   2. Times Supermemory itself: twenty adds, lists and searches.
 *   3. Writes the fixture (./gate/fixture.ts) the way the app writes: as each
 *      person, through memory's operations, each copy sent after the save.
 *      About 2,000 diary entries, 500 notes on record, then 200 corrections,
 *      100 closures and 100 deletions. Saves and sends are timed apart.
 *   4. Writes with no key, with Supermemory out of credit (402) and with
 *      Supermemory down: the save and the reads must still work and only
 *      search go quiet.
 *   5. Times the reads the screens will make, as the database runs them
 *      (EXPLAIN ANALYZE, as the person), at NextGen's size.
 *   6. Compares the rows with the copy (the re-index command's dry run),
 *      re-indexes, and compares again: zero differences.
 *   7. Asks the thirty questions, each re-read through the rows' rules as
 *      the person asking; checks a search for a child the asker does not
 *      reach shows nothing, and that a deleted note is not found again.
 *   8. Deletes the questions' spaces in Supermemory, re-indexes from the
 *      rows, and asks the thirty questions again.
 *   9. Reports the calls made to Supermemory (it has no credit balance to
 *      read, #452), writes the report, and removes everything it wrote,
 *      rows and spaces, unless MEMORY_GATE_KEEP=1.
 *
 * SKIPPED BY DEFAULT: it makes a few thousand paid calls with Rahat's own
 * key. Run it by hand on the Mac, with NextGen's stack running and
 * SUPERMEMORY_PRODUCT_KEY in .env.local:
 *
 *   npm run memory:gate
 *
 * Environment: MEMORY_GATE_STACK, NextGen's stack folder (default
 * ~/Desktop/Rahat-NextGen/stack); MEMORY_GATE_REPORT, where the report goes
 * (default beside the stack folder); MEMORY_GATE_KEEP=1 keeps the rows and
 * the spaces afterwards, to look at them. It prints no key and no name.
 *
 * THE READS ALONE: `npm run memory:gate:reads` (MEMORY_GATE_READS=1) runs
 * steps 1, 3 and 5 only, with no copy: the people, the rows, the reads. It
 * makes no Supermemory call, needs no key and takes minutes, for timing a
 * change to a read. MEMORY_GATE_TRY_SQL=<file> also times every read with
 * that SQL (a candidate migration) applied inside each read's own
 * transaction, which is rolled back, so the stack's migrations never change;
 * the reads with the candidate are then the ones judged, and the stack's own
 * are reported beside them.
 */

function fromEnvLocal(name: string) {
  if (process.env[name]) return;
  try {
    const match = readFileSync(".env.local", "utf8").match(new RegExp(`^${name}=(.+)$`, "m"));
    if (match) process.env[name] = match[1]!.trim().replace(/^["']|["']$/g, "");
  } catch {
    // No .env.local: nothing to load.
  }
}
fromEnvLocal("SUPERMEMORY_PRODUCT_KEY");

const KEY = productKey(process.env);
const READS_ONLY = process.env.MEMORY_GATE_READS === "1";
const TRY_FILE = process.env.MEMORY_GATE_TRY_SQL ? resolve(process.env.MEMORY_GATE_TRY_SQL) : null;
const SKIP = process.env.SKIP_MEMORY_GATE !== "0" || (!KEY && !READS_ONLY);
const STACK = resolve(process.env.MEMORY_GATE_STACK ?? join(homedir(), "Desktop", "Rahat-NextGen", "stack"));
const KEEP = process.env.MEMORY_GATE_KEEP === "1";
const PEOPLE_FILE = join(process.cwd(), "scripts", "nextgen", "people.json");
const WANT = { staff: 20, parents: 20 };
const READ_MARK_MS = 100;
// "No visible delay" for a save: under 200 ms at the median, the point where
// a click stops feeling instant. The gate's own reading of the plan's words.
const WRITE_MARK_MS = 200;
const PROBES = 20;
const PEOPLE_AT_ONCE = 4;
const SETTLE_LIMIT_MS = 20 * 60_000;

type Db = SupabaseClient<Database>;
type Pg = Awaited<ReturnType<typeof connectLocal>>;
type Person = GatePerson & { userId: string; client: Db };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** A progress line, so someone watching the log sees where the run is. Counts only. */
const say = (what: string) => console.log(`[memory gate ${new Date().toISOString().slice(11, 19)}] ${what}`);
const indiaToday = () => new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);

/** Run tasks with at most `n` at once. */
async function pool<T>(items: T[], n: number, task: (item: T) => Promise<void>) {
  const queue = [...items];
  await Promise.all(
    Array.from({ length: Math.min(n, queue.length) }, async () => {
      for (let item = queue.shift(); item !== undefined; item = queue.shift()) await task(item);
    }),
  );
}

/** Supermemory with a count of every call, the only measure of credits it offers (#452). */
function countedSupermemory(apiKey: string) {
  const sm = new Supermemory({ apiKey, timeoutInSeconds: 30, maxRetries: 1 });
  const calls = { add: 0, search: 0, list: 0, documentDeletes: 0, namespaceDeletes: 0, namespaceLists: 0 };
  const client = {
    add: (...a: Parameters<Supermemory["add"]>) => (calls.add++, sm.add(...a)),
    search: (...a: Parameters<Supermemory["search"]>) => (calls.search++, sm.search(...a)),
    list: (...a: Parameters<Supermemory["list"]>) => (calls.list++, sm.list(...a)),
    documents: { delete: (...a: Parameters<Supermemory["documents"]["delete"]>) => (calls.documentDeletes++, sm.documents.delete(...a)) },
    namespaces: {
      delete: (...a: Parameters<Supermemory["namespaces"]["delete"]>) => (calls.namespaceDeletes++, sm.namespaces.delete(...a)),
      list: (...a: Parameters<Supermemory["namespaces"]["list"]>) => (calls.namespaceLists++, sm.namespaces.list(...a)),
    },
  };
  return { client: client as unknown as Pick<Supermemory, "add" | "search" | "list" | "documents" | "namespaces">, calls };
}

/** A copy whose every call fails the way Supermemory fails: out of credit (402), or not answering. */
function failingCopy(kind: "credit" | "down"): MemoryCopy {
  const fail = async () => {
    throw kind === "credit" ? Object.assign(new Error("Payment Required"), { statusCode: 402 }) : new Error("connect ECONNREFUSED");
  };
  const client = { add: fail, search: fail, list: fail, documents: { delete: fail }, namespaces: { delete: fail, list: fail } };
  return createSupermemoryCopy("stand-in", { client: client as never, log: () => {} })!;
}

describe.skipIf(SKIP)("memory's gate on NextGen (live, makes paid Supermemory calls)", () => {
  it("measures memory against the plan's pass marks", { timeout: 4 * 3_600_000 }, async () => {
    const status = nextgenStatus(STACK);
    const db: Pg = await connectLocal(status.DB_URL ?? "postgresql://postgres:postgres@127.0.0.1:54422/postgres");
    const admin = createClient<Database>(status.API_URL, status.SECRET_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
    // The reads alone send no copy: Supermemory is never called.
    const { client: smClient, calls } = countedSupermemory(READS_ONLY ? "unused" : KEY!);
    const raw = smClient as unknown as Supermemory;
    const copy: MemoryCopy | null = READS_ONLY ? null : createSupermemoryCopy(KEY, { client: smClient })!;
    const trySql = TRY_FILE ? readFileSync(TRY_FILE, "utf8") : null;
    const lines: Line[] = [];
    const notes: string[] = [];
    const people: Person[] = [];
    const ids = new Map<string, string>(); // fixture ref -> entry id
    const keys: string[] = []; // every key the gate wrote with, for the clean-up
    const touched = new Set<string>(); // every Supermemory space the gate wrote to
    const started = Date.now();
    const report = process.env.MEMORY_GATE_REPORT ?? join(dirname(STACK), `memory-gate-${READS_ONLY ? "reads-" : ""}report-${indiaToday()}.md`);
    let school = "";
    let plan: GatePlan | null = null;

    /**
     * As the person, inside a transaction that is rolled back: the
     * database's view of them. `prelude` runs first, as the stack's owner,
     * and is rolled back with the rest (a candidate migration, timed
     * without changing the stack).
     */
    async function asUser<T>(uid: string, fn: () => Promise<T>, prelude: string | null = null): Promise<T> {
      await db.query("begin");
      try {
        if (prelude) await db.query(prelude);
        await db.query("set local role authenticated");
        await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: uid, role: "authenticated" })]);
        return await fn();
      } finally {
        await db.query("rollback");
      }
    }

    // The stack takes 30 sign-ins in five minutes (supabase/config.toml).
    const signIns: number[] = [];
    async function signInAs(email: string): Promise<{ client: Db; userId: string }> {
      const recent = signIns.filter((t) => Date.now() - t < 300_000);
      if (recent.length >= 28) await sleep(300_000 - (Date.now() - recent[0]!) + 5_000);
      signIns.push(Date.now());
      const link = await admin.auth.admin.generateLink({ type: "magiclink", email });
      const code = link.data?.properties?.email_otp;
      if (link.error || !code) throw new Error(`no sign-in code for ${email}: ${link.error?.message ?? "none came back"}`);
      const client = createClient<Database>(status.API_URL, status.PUBLISHABLE_KEY, { auth: { persistSession: false, autoRefreshToken: true } });
      const { data, error } = await client.auth.verifyOtp({ email, token: code, type: "email" });
      if (error || !data.user) throw new Error(`${email} could not sign in: ${error?.message ?? "no user"}`);
      return { client, userId: data.user.id };
    }

    const nsOf = (table: MemoryTable, side: MemorySide, userId: string) =>
      table === "record_notes" ? sharedNamespace(school) : diaryNamespace(school, side, userId);
    const personOf = (email: string, side: MemorySide) => people.find((p) => p.email === email && p.side === side)!;

    try {
      // ── 1. The people ────────────────────────────────────────────────────
      const found = await db.query("select id from public.schools where slug = 'nextgen'");
      school = found.rows[0]?.id;
      if (!school) throw new Error("NextGen is not loaded on this stack");
      const today = indiaToday();
      const file = readPeople(PEOPLE_FILE);

      // The bank's people, less a leaver (their diary reads nothing) and
      // with a member of staff who is also a parent counted as staff.
      const left = await db.query(
        `select ir.source_id from public.import_records ir join public.staff st on st.id = ir.rahat_id
          where ir.school_id = $1 and ir.source = $2 and ir.kind = 'staff' and st.left_on is not null and st.left_on < $3::date`,
        [school, file.source, today],
      );
      const leavers = new Set(left.rows.map((r) => r.source_id));
      const staffBase = file.people.filter((p) => p.staff && !leavers.has(p.staff));
      const parentBase = file.people.filter((p) => p.guardian && !p.staff);
      const extraStaff = await db.query(
        `select ir.source_id from public.import_records ir
           join public.staff st on st.id = ir.rahat_id and st.school_id = ir.school_id
          where ir.school_id = $1 and ir.source = $2 and ir.kind = 'staff'
            and (st.user_id is null or st.user_id in (select id from auth.users where email like 'memory-gate.%@nextgen.test'))
            and st.role <> 'admin' and (st.left_on is null or st.left_on >= $3::date)
            and exists (select 1 from public.responsibility_assignments ra
                         where ra.school_id = st.school_id and ra.staff_id = st.id and ra.code = 'class_teacher'
                           and ra.valid_from <= $3::date and (ra.valid_to is null or ra.valid_to >= $3::date))
          order by ir.source_id limit $4`,
        [school, file.source, today, Math.max(0, WANT.staff - staffBase.length)],
      );
      const extraParents = await db.query(
        `select ir.source_id from public.import_records ir
           join public.guardians g on g.id = ir.rahat_id and g.school_id = ir.school_id
          where ir.school_id = $1 and ir.source = $2 and ir.kind = 'guardians'
            and (g.user_id is null or g.user_id in (select id from auth.users where email like 'memory-gate.%@nextgen.test'))
            and exists (select 1 from public.student_guardians sg
                          join public.enrollments e on e.student_id = sg.student_id and e.school_id = sg.school_id
                         where sg.guardian_id = g.id and sg.school_id = g.school_id and sg.denied_at is null
                           and e.valid_from <= $3::date and (e.valid_to is null or e.valid_to >= $3::date))
          order by ir.source_id limit $4`,
        [school, file.source, today, Math.max(0, WANT.parents - parentBase.length)],
      );
      const extra = {
        school: file.school,
        source: file.source,
        people: [
          ...extraStaff.rows.map((r, i) => ({ email: `memory-gate.staff-${String(i + 1).padStart(2, "0")}@nextgen.test`, staff: r.source_id, why: "Memory's gate" })),
          ...extraParents.rows.map((r, i) => ({ email: `memory-gate.parent-${String(i + 1).padStart(2, "0")}@nextgen.test`, guardian: r.source_id, why: "Memory's gate" })),
        ],
      };
      const signedIn = extra.people.length ? await signIn(db, extra) : [];
      const problems = signedIn.filter((r) => r.problem);
      if (problems.length) notes.push(`${problems.length} of the extra people could not be given a sign-in: ${problems.map((p) => p.problem).join("; ")}`);
      const everyone = [
        ...staffBase.map((p) => ({ email: p.email, side: "staff" as const })),
        ...parentBase.map((p) => ({ email: p.email, side: "parent" as const })),
        ...extra.people.filter((p) => !signedIn.find((r) => r.email === p.email)?.problem).map((p) => ({ email: p.email, side: ("staff" in p ? "staff" : "parent") as MemorySide })),
      ];

      for (const who of everyone) {
        const { client, userId } = await signInAs(who.email);
        const reach = await asUser(userId, () =>
          who.side === "staff"
            ? db.query("select c as id from public.children_in_scope('pupils.details') c order by 1")
            : db.query("select c as id from public.children_i_may_read() c where public.is_guardian_of($1, c) order by 1", [school]),
        );
        const current = await db.query(
          `select distinct e.student_id as id from public.enrollments e
            where e.school_id = $1 and e.student_id = any($2::uuid[]) and e.valid_from <= $3::date and (e.valid_to is null or e.valid_to >= $3::date)`,
          [school, reach.rows.map((r) => r.id), today],
        );
        const sections =
          who.side === "staff"
            ? await db.query(
                `select ra.section_id as id from public.responsibility_assignments ra join public.staff st on st.id = ra.staff_id
                  where st.user_id = $1 and ra.school_id = $2 and ra.code = 'class_teacher' and ra.section_id is not null
                    and ra.valid_from <= $3::date and (ra.valid_to is null or ra.valid_to >= $3::date) order by 1`,
                [userId, school, today],
              )
            : { rows: [] };
        people.push({ email: who.email, side: who.side, userId, client, children: current.rows.map((r) => r.id).sort(), sections: sections.rows.map((r) => r.id) });
      }
      const staffCount = people.filter((p) => p.side === "staff").length;
      const parentCount = people.filter((p) => p.side === "parent").length;
      const writers = people.filter((p) => p.side === "staff" && p.children.length > 0).length;
      lines.push(line("People", `${WANT.staff} staff and ${WANT.parents} parents of NextGen`, `${staffCount} staff (${writers} who reach a child), ${parentCount} parents`, staffCount >= WANT.staff && parentCount >= WANT.parents));

      say(`signed in ${people.length} people`);
      plan = planGate(people, { from: "2026-04-01", to: today, seed: GATE_SEED });
      const refs = new Map(plan.writes.map((w) => [w.ref, w]));
      keys.push(...plan.writes.map((w) => w.key), ...plan.corrections.map((c) => c.key));

      // ── 2. Supermemory itself ────────────────────────────────────────────
      if (copy) {
        const probeNs = `rahat-gate-probe-${started.toString(36)}`;
        const probe = { add: [] as number[], list: [] as number[], search: [] as number[] };
        for (let i = 0; i < PROBES; i += 1) {
          const t = performance.now();
          await raw.add(probeNs, { content: `Probe ${i}: the library opens at nine on ${["Monday", "Tuesday", "Wednesday"][i % 3]}.`, id: `probe-${i}`, dreaming: "instant" });
          probe.add.push(performance.now() - t);
        }
        for (let i = 0; i < PROBES; i += 1) {
          let t = performance.now();
          await raw.list(probeNs, "documents", { page: 1, limit: 100 });
          probe.list.push(performance.now() - t);
          t = performance.now();
          await raw.search(probeNs, { query: "When does the library open?", searchMode: "hybrid", limit: 5 });
          probe.search.push(performance.now() - t);
        }
        // A version sent again with the same id (a closed entry, a commitment
        // done): does Supermemory replace the words or add to them?
        const resentAt = new Date().toISOString();
        await raw.add(probeNs, { content: "Probe 0: the library is closed for the inspection.", id: "probe-0", dreaming: "instant" });
        let zero: { content?: string | null } | undefined;
        for (let i = 0; i < 12; i += 1) {
          await sleep(15_000);
          const again = await raw.list(probeNs, "documents", { page: 1, limit: 100, include: { content: true } });
          const d = (again.documents ?? []).find((x) => x.id === "probe-0");
          zero = d;
          if (d && d.system?.status === "done" && (d.system?.updatedAt ?? "") >= resentAt) break;
        }
        const resent = !zero?.content ? "could not be read back" : zero.content.includes("nine") ? (zero.content.includes("closed") ? "added to the old words" : "kept the old words") : "replaced the old words";
        // The way the copy sends a version again (copy.mjs): the id it was
        // sent under before, which replaces the words through update.
        const replacedAt = new Date().toISOString();
        await copy.send(probeNs, { id: "probe-1", content: "Probe 1: the library is closed for the inspection.", date: today, metadata: {}, context: "" }, "probe-1");
        let one: { content?: string | null } | undefined;
        for (let i = 0; i < 12; i += 1) {
          await sleep(15_000);
          const again = await raw.list(probeNs, "documents", { page: 1, limit: 100, include: { content: true } });
          const d = (again.documents ?? []).find((x) => x.id === "probe-1");
          one = d;
          if (d && d.system?.status === "done" && (d.system?.updatedAt ?? "") >= replacedAt) break;
        }
        const replaced = !one?.content ? "could not be read back" : one.content.includes("nine") ? (one.content.includes("closed") ? "added to the old words" : "kept the old words") : "replaced the old words";
        await copy.removeNamespace(probeNs);
        for (const [what, ms] of Object.entries(probe)) {
          lines.push(line(`Supermemory ${what}, from this Mac`, "reported", describeTiming(summarize(ms)), null));
        }
        lines.push(line("Supermemory from Vercel's Mumbai region", "reported", "not measured by this run: it needs a deployed probe", null));
        lines.push(line("A version sent again with the same id", "reported", `Supermemory ${resent}`, null));
        lines.push(line("A version sent again as the copy sends it (replacing its words)", "the old words replaced", `Supermemory ${replaced}`, replaced === "replaced the old words"));

        say("timed Supermemory itself");
      }
      // ── 3. The fixture, written as the app writes it ─────────────────────
      const writeMs: number[] = [];
      const sendMs: number[] = [];
      const refused: string[] = [];
      const byPerson = new Map<string, PlannedWrite[]>();
      for (const w of plan.writes) byPerson.set(`${w.who}|${w.side}`, [...(byPerson.get(`${w.who}|${w.side}`) ?? []), w]);

      async function sendAfter(p: Person, table: MemoryTable, id: string) {
        const t = performance.now();
        await copyAfterWrite(p.client, copy, { table, ids: [id], schoolId: school });
        if (!copy) return;
        sendMs.push(performance.now() - t);
        touched.add(nsOf(table, p.side, p.userId));
      }

      await pool([...byPerson.entries()], PEOPLE_AT_ONCE, async ([k, writes]) => {
        const [email, side] = k.split("|") as [string, MemorySide];
        const p = personOf(email, side);
        for (const w of writes) {
          const t = performance.now();
          const result =
            w.table === "record_notes"
              ? await noteForRecord(p.client, { schoolId: school, key: w.key, body: w.body, aboutOn: w.aboutOn, studentId: w.studentId, applicationId: null, sourcePlace: "memory-gate" })
              : await remember(p.client, { schoolId: school, key: w.key, side: w.side, kind: w.kind, body: w.body, aboutOn: w.aboutOn, dueOn: w.dueOn, studentId: w.studentId, sectionId: w.sectionId, applicationId: null, staffId: null, sourcePlace: "memory-gate" });
          writeMs.push(performance.now() - t);
          if (!result.ok) {
            refused.push(`${w.ref}: ${result.refusal}`);
            continue;
          }
          ids.set(w.ref, result.value);
          await sendAfter(p, w.table, result.value);
          if (ids.size % 250 === 0) say(`written ${ids.size} of ${plan!.writes.length}`);
        }
      });
      say(`written ${ids.size} of ${plan.writes.length}`);

      // ── 4. No key, no credit, Supermemory down ───────────────────────────
      const someone = people.find((p) => p.side === "staff" && p.children.length > 0)!;
      if (copy) {
        for (const [what, outage] of [["no key", null], ["out of credit (402)", failingCopy("credit")], ["Supermemory down", failingCopy("down")]] as const) {
          const key = keyFrom(GATE_SEED, "outage", what);
          keys.push(key);
          const child = someone.children[0]!;
          const saved = await remember(someone.client, { schoolId: school, key, side: "staff", kind: "note", body: `Spoke to the parent on the phone (${what}).`, aboutOn: today, dueOn: null, studentId: child, sectionId: null, applicationId: null, staffId: null, sourcePlace: "memory-gate" });
          let pages = saved.ok;
          if (saved.ok) await copyAfterWrite(someone.client, outage, { table: "personal_memory", ids: [saved.value], schoolId: school });
          try {
            const about = await aboutChild(someone.client, school, child);
            const mine = await listMyMemory(someone.client, school, "staff");
            pages = pages && saved.ok && about.some((r) => r.entry_id === saved.value) && mine.some((r) => r.entry_id === saved.value);
          } catch {
            pages = false;
          }
          const quiet = outage === null ? true : (await outage.search(diaryNamespace(school, "staff", someone.userId), "phone call", {})) === null;
          lines.push(line(`Writing and reading with ${what}`, "the save and every read work; only search goes quiet", `save and reads ${pages ? "worked" : "FAILED"}; search ${quiet ? "quiet" : "answered"}`, pages && quiet));
        }
        say("outages tried");
      }
      // ── The corrections, closures and deletions ──────────────────────────
      for (const c of plan.corrections) {
        const w = refs.get(c.target)!;
        const p = personOf(w.who, w.side);
        const target = ids.get(c.target);
        if (!target) continue;
        const t = performance.now();
        const result =
          w.table === "record_notes"
            ? await correctRecordNote(p.client, { noteId: target, key: c.key, body: c.body, aboutOn: null })
            : await correctEntry(p.client, { entryId: target, key: c.key, body: c.body, aboutOn: null, dueOn: null });
        writeMs.push(performance.now() - t);
        if (!result.ok) refused.push(`${c.ref}: ${result.refusal}`);
        else {
          ids.set(c.ref, result.value);
          await sendAfter(p, w.table, result.value);
        }
      }
      for (const c of plan.closures) {
        const w = refs.get(c.target)!;
        const target = ids.get(c.target);
        if (!target) continue;
        const p = personOf(w.who, w.side);
        const result = w.table === "record_notes" ? await closeRecordNote(p.client, target, c.until) : await closeEntry(p.client, target, c.until);
        if (!result.ok) refused.push(`close ${c.target}: ${result.refusal}`);
      }
      for (const d of plan.deletions) {
        const w = refs.get(d.target)!;
        const target = ids.get(d.target);
        if (!target) continue;
        const p = personOf(w.who, w.side);
        const result = await forgetEntry(p.client, target);
        if (!result.ok) refused.push(`delete ${d.target}: ${result.refusal}`);
        else await removeCopies(copy, result.value);
      }
      lines.push(line("Writes the database refused", "none", refused.length ? `${refused.length}: ${refused.slice(0, 5).join("; ")}` : "none", refused.length === 0));
      lines.push(line("Saving an entry (the round trip to the local stack, before any copy)", `no visible delay: under ${WRITE_MARK_MS} ms at the median`, describeTiming(summarize(writeMs)), summarize(writeMs).median < WRITE_MARK_MS));
      if (copy) lines.push(line("Sending its copy afterwards (the person has already seen the save)", "measured separately", describeTiming(summarize(sendMs)), null));

      say("corrected, closed and deleted");
      // ── 5. The reads, as the database runs them ──────────────────────────
      const counts = await db.query(
        `select owner_user_id as uid, side, count(*)::int as n from public.personal_memory where school_id = $1 group by 1, 2 order by 3 desc`,
        [school],
      );
      const heavyStaff = people.find((p) => p.side === "staff" && p.userId === counts.rows.find((r) => r.side === "staff")?.uid) ?? someone;
      const heavyParent = people.find((p) => p.side === "parent" && p.userId === counts.rows.find((r) => r.side === "parent")?.uid);
      const busiest = await db.query(
        `select student_id as id, count(*)::int as n from (
            select student_id from public.personal_memory where school_id = $1 and owner_user_id = $2 and student_id is not null
            union all select student_id from public.record_notes where school_id = $1 and student_id = any($3::uuid[])) x
          group by 1 order by 2 desc limit 1`,
        [school, heavyStaff.userId, heavyStaff.children],
      );
      const child = busiest.rows[0]?.id ?? heavyStaff.children[0]!;
      const entries = counts.rows.find((r) => r.uid === heavyStaff.userId && r.side === "staff")?.n ?? 0;
      type Read = { what: string; uid: string; sql: string; params: unknown[]; judged: boolean };
      const reads: Read[] = [
        { what: `My memory, staff (${entries} entries)`, uid: heavyStaff.userId, sql: "select * from public.my_memory_list($1, 'staff')", params: [school], judged: true },
        { what: "My memory, every version", uid: heavyStaff.userId, sql: "select * from public.my_memory_list($1, 'staff', true)", params: [school], judged: true },
        { what: "A child's notes (the child's page)", uid: heavyStaff.userId, sql: "select * from public.memory_about($1, $2)", params: [school, child], judged: true },
        { what: "A child's story by date", uid: heavyStaff.userId, sql: "select * from public.child_timeline($1, $2)", params: [school, child], judged: true },
        { what: "A child's place on a day", uid: heavyStaff.userId, sql: "select * from public.place_as_of($1, $2, $3::date)", params: [school, child, "2026-07-01"], judged: true },
        // Not memory's, but drawn on the same child's page: which of its
        // panels the reader may see. Reported, so the page's whole cost shows.
        { what: "The child's page panels (codes_for_child, not memory's)", uid: heavyStaff.userId, sql: "select public.codes_for_child($1, $2)", params: [school, child], judged: false },
      ];
      if (heavyParent) reads.push({ what: "My memory, parent", uid: heavyParent.userId, sql: "select * from public.my_memory_list($1, 'parent')", params: [school], judged: true });
      async function timeRead(r: Read, prelude: string | null): Promise<Timing> {
        const ms: number[] = [];
        for (let i = 0; i < PROBES; i += 1) {
          const plain = await asUser(r.uid, () => db.query(`explain (analyze, format json) ${r.sql}`, r.params), prelude);
          ms.push(Number(plain.rows[0]["QUERY PLAN"][0]["Execution Time"]));
        }
        return summarize(ms);
      }
      for (const r of reads) {
        const mark = r.judged ? `under ${READ_MARK_MS} ms per read` : "reported";
        const now = await timeRead(r, null);
        if (!trySql) {
          lines.push(line(`${r.what}, server time`, mark, describeTiming(now), r.judged ? now.worst < READ_MARK_MS : null));
          continue;
        }
        // With a candidate: the stack's own reported, the candidate's judged.
        const tried = await timeRead(r, trySql);
        lines.push(line(`${r.what}, server time, as the stack has it`, "reported", describeTiming(now), null));
        lines.push(line(`${r.what}, server time, with ${basename(TRY_FILE!)}`, mark, describeTiming(tried), r.judged ? tried.worst < READ_MARK_MS : null));
      }
      lines.push(line('"Since you last looked", server time', `under ${READ_MARK_MS} ms per read`, "its reads come with the home page's pull request (PR 7) and are measured there", null));
      const api: number[] = [];
      for (let i = 0; i < PROBES; i += 1) {
        const t = performance.now();
        await aboutChild(heavyStaff.client, school, child);
        api.push(performance.now() - t);
      }
      lines.push(line("A child's notes through the app's API, from this Mac", "reported", describeTiming(summarize(api)), null));

      say("reads timed");

      // The reads alone (no copy) stop here: what follows needs the copy.
      if (!copy) notes.push("The reads alone: the rows were written with no copy, and no call was made to Supermemory.");
      if (copy) {
        say("waiting for Supermemory to read the copies");
        // ── 6. The rows and the copy ─────────────────────────────────────────
        const settled = await settle(raw, [...touched], SETTLE_LIMIT_MS);
        notes.push(`Supermemory finished reading the copies ${settled.ms === null ? `not within ${SETTLE_LIMIT_MS / 60_000} minutes (${settled.waiting} still in progress)` : `${Math.round(settled.ms / 1000)} s after the last write`}.`);
        const quietLog = () => {};
        const before = await runReindex({ db, copy, schoolId: school, dryRun: true, log: quietLog });
        const fixed = await runReindex({ db, copy, schoolId: school, log: quietLog });
        const after = await runReindex({ db, copy, schoolId: school, dryRun: true, log: quietLog });
        lines.push(
          line(
            `${plan.writes.length - plan.deletions.length} entries and notes, ${plan.corrections.length} corrections, ${plan.deletions.length} deletions, rows compared with the copy`,
            "zero differences after the re-index command; the count that needed it reported",
            `before: ${before.sent} to send, ${before.removed} to remove; the re-index sent ${fixed.sent} and removed ${fixed.removed}${fixed.failed ? `, ${fixed.failed} failed` : ""}; after: ${after.sent} to send, ${after.removed} to remove`,
            after.sent === 0 && after.removed === 0 && after.failed === 0 && after.unreadable === 0,
          ),
        );
        notes.push(`The rows hold ${after.versions} versions; the plan leaves ${versionsLeft(plan)} plus 3 written during the outages.`);

        say(`compared and re-indexed: ${after.sent} to send and ${after.removed} to remove afterwards`);
        // ── 7. The thirty questions, the stale result, the deleted notes ─────
        const searchMs: number[] = [];
        const searched = copy; // the copy, known here, for the function below
        async function ask(q: GateQuestion): Promise<boolean> {
          const asker = personOf(q.who, q.table === "record_notes" ? "staff" : (refs.get(q.expect[0]!)!.side as MemorySide));
          const t = performance.now();
          const hits = await searched.search(nsOf(q.table, asker.side, asker.userId), q.query, { studentId: q.studentId ?? undefined, limit: 10 });
          searchMs.push(performance.now() - t);
          if (!hits || hits.length === 0) return false;
          const hitIds = hits.map((h) => h.entryId);
          const top = topFive(hitIds, await readableBy(asker, q.table, hitIds));
          return answered(top, q.expect.map((ref) => ids.get(ref) ?? ref));
        }
        const first = new Map<string, boolean>();
        for (const q of plan.questions) first.set(q.id, await ask(q));
        const score = [...first.values()].filter(Boolean).length;
        const linkFirst = plan.questions.filter((q) => q.link).every((q) => first.get(q.id));
        lines.push(line("Thirty questions with known answers, including a December fact linked to a January one", "at least 27 answered from the top five results; the link present", `${score} of ${plan.questions.length}; the link ${linkFirst ? "present" : "MISSING"}${score < plan.questions.length ? `; missed: ${plan.questions.filter((q) => !first.get(q.id)).map((q) => q.id).join(", ")}` : ""}`, score >= 27 && linkFirst));
        lines.push(line("Supermemory search, as the questions asked it", "reported", describeTiming(summarize(searchMs)), null));

        // A note on record found by Supermemory for someone who does not reach
        // the child is dropped when Rahat re-reads it through the rows' rules.
        const onRecord = plan.questions.find((q) => q.table === "record_notes" && q.studentId);
        const stranger = onRecord && people.find((p) => p.side === "staff" && !p.children.includes(onRecord.studentId!));
        if (onRecord && stranger) {
          const hits = (await copy.search(sharedNamespace(school), onRecord.query, { studentId: onRecord.studentId!, limit: 10 })) ?? [];
          const hitIds = hits.map((h) => h.entryId);
          const shown = (await readableBy(stranger, "record_notes", hitIds)).size;
          const foundByCopy = hitIds.includes(ids.get(onRecord.expect[0]!) ?? "");
          lines.push(line("A search for a child the teacher does not reach", "no row from another person or school; the stale result dropped", `Supermemory ${foundByCopy ? "found the note" : "did not find the note"}; Rahat showed ${shown} of ${hitIds.length}`, foundByCopy && shown === 0));
        } else notes.push("No member of staff without reach of a note's child was signed in, so the stale-result check did not run.");
        lines.push(line("The tenant-isolation suite", "no row from another person or school", "runs in CI as the RLS integration check on this pull request's commit", null));

        let resurfaced = 0;
        for (const g of plan.goneQuestions) {
          const w = refs.get(g.ref)!;
          const p = personOf(w.who, w.side);
          const hits = (await copy.search(diaryNamespace(school, w.side, p.userId), g.query, { limit: 10 })) ?? [];
          if (hits.some((h) => h.entryId === ids.get(g.ref))) resurfaced += 1;
        }
        lines.push(line("Deleted notes, searched for afterwards", "not found: deleting a note removes what was derived from it", `${resurfaced} of ${plan.goneQuestions.length} found again`, resurfaced === 0));

        say(`asked the thirty questions: ${score} answered`);
        // ── 8. The questions' spaces deleted, re-indexed from the rows ───────
        const spaces = new Set(
          plan.questions.map((q) => {
            const w = refs.get(q.expect[0]!)!;
            return nsOf(w.table, w.side, personOf(w.who, w.side).userId);
          }),
        );
        for (const ns of spaces) await copy.removeNamespace(ns);
        await sleep(30_000); // a space's deletion settles before its copies are sent again
        const rebuilt = await runReindex({ db, copy, schoolId: school, log: quietLog });
        say(`deleted ${spaces.size} spaces and re-indexed ${rebuilt.sent} copies; waiting for Supermemory again`);
        const resettled = await settle(raw, [...spaces], SETTLE_LIMIT_MS);
        const second = new Map<string, boolean>();
        for (const q of plan.questions) second.set(q.id, await ask(q));
        const score2 = [...second.values()].filter(Boolean).length;
        const lost = plan.questions.filter((q) => first.get(q.id) && !second.get(q.id)).map((q) => q.id);
        const gained = plan.questions.filter((q) => !first.get(q.id) && second.get(q.id)).map((q) => q.id);
        const link2 = plan.questions.filter((q) => q.link).every((q) => second.get(q.id));
        lines.push(line(`The questions' ${spaces.size} spaces deleted, re-indexed from the rows (${rebuilt.sent} sent), the thirty asked again`, "same answers", `${score2} of ${plan.questions.length}; the link ${link2 ? "present" : "MISSING"}; ${lost.length ? `no longer answered: ${lost.join(", ")}` : "every answer kept"}${gained.length ? `; newly answered: ${gained.join(", ")}` : ""}`, lost.length === 0 && score2 >= 27 && link2));
        if (resettled.ms === null) notes.push(`After the re-index, ${resettled.waiting} copies were still being read when the questions were asked again.`);

        // ── 9. Credits ───────────────────────────────────────────────────────
        lines.push(line("Credits used", "reported", `Supermemory gives no balance (#452); calls made: ${calls.add} adds (each "instant", one extra operation), ${calls.search} searches, ${calls.list} lists, ${calls.documentDeletes} document deletes, ${calls.namespaceDeletes} space deletes`, null));
      }
    } finally {
      say("cleaning up");
      if (school && !KEEP) {
        try {
          notes.push(await cleanUp(db, copy, school, keys, touched));
        } catch (e) {
          notes.push(`The clean-up stopped: ${e instanceof Error ? e.message : String(e)}. Run the gate again to finish it, or remove the rows with keys from seed ${GATE_SEED} by hand.`);
        }
      } else if (KEEP) notes.push("MEMORY_GATE_KEEP=1: the rows and the Supermemory spaces were kept.");
      for (const p of people) p.client.auth.stopAutoRefresh();
      const minutes = Math.round((Date.now() - started) / 60_000);
      notes.push(`Ran for ${minutes} minutes on NextGen's stack at ${STACK}, seed ${GATE_SEED}.`);
      const text = renderReport(`Memory's gate${READS_ONLY ? ", the reads alone" : ""}, ${indiaToday()}`, lines, notes);
      const where = writable(report, text);
      console.log(text);
      console.log(`The report is at ${where}`);
      await db.end();
    }
    expect(lines.filter((l) => l.passed === false).map((l) => l.what)).toEqual([]);
  });
});

/**
 * The ids among these that the person may read: Rahat re-reads every hit
 * through the rows' rules before it shows anything. A failed read throws,
 * never counts as "nothing readable".
 */
async function readableBy(person: { client: SupabaseClient<Database> }, table: MemoryTable, hitIds: string[]): Promise<Set<string>> {
  if (hitIds.length === 0) return new Set();
  const { data, error } = await (person.client.from(table) as unknown as ReturnType<SupabaseClient<Database>["from"]>).select("id").in("id", hitIds);
  if (error) throw new Error(`reading ${table} back failed: ${error.code} ${error.message}`);
  return new Set(((data ?? []) as unknown as { id: string }[]).map((r) => r.id));
}

/**
 * Wait until Supermemory has read every copy in these spaces (or the limit):
 * how long the copies take to become searchable.
 */
async function settle(raw: Supermemory, spaces: string[], limitMs: number): Promise<{ ms: number | null; waiting: number }> {
  const start = Date.now();
  let waiting = 0;
  while (Date.now() - start < limitMs) {
    waiting = 0;
    for (const ns of spaces) {
      for (let page = 1; ; page += 1) {
        const answer = await raw.list(ns, "documents", { page, limit: 100 });
        waiting += (answer.documents ?? []).filter((d) => !["done", "failed"].includes(d.system?.status ?? "") || d.system?.dreamingStatus === "dreaming").length;
        if (page >= (answer.pagination?.totalPages ?? 1)) break;
      }
    }
    if (waiting === 0) return { ms: Date.now() - start, waiting };
    say(`${waiting} copies still being read by Supermemory`);
    await new Promise((r) => setTimeout(r, 15_000));
  }
  return { ms: null, waiting };
}

/**
 * Remove what the gate wrote: its rows (whole chains, by the keys it wrote
 * with) and its copies. A space holding only the gate's entries is deleted
 * whole; one that also holds someone else's keeps theirs.
 */
async function cleanUp(db: Awaited<ReturnType<typeof connectLocal>>, copy: MemoryCopy | null, school: string, keys: string[], touched: Set<string>): Promise<string> {
  const others = await db.query(
    `select count(*)::int as n from (
       select 1 from public.personal_memory where school_id = $1 and chain_id not in (select chain_id from public.personal_memory where request_key = any($2::uuid[]))
       union all select 1 from public.record_notes where school_id = $1 and chain_id not in (select chain_id from public.record_notes where request_key = any($2::uuid[]))) x`,
    [school, keys],
  );
  const mine = await db.query(
    `select 'personal_memory' as t, id from public.personal_memory where chain_id in (select chain_id from public.personal_memory where request_key = any($1::uuid[]))
     union all select 'record_notes', id from public.record_notes where chain_id in (select chain_id from public.record_notes where request_key = any($1::uuid[]))`,
    [keys],
  );
  let spaces = 0;
  let documents = 0;
  // The reads alone sent no copy, so there is nothing in Supermemory to remove.
  if (copy) {
    const names = (await copy.listNamespaces(schoolPrefix(school))) ?? [];
    for (const ns of new Set([...names, ...touched])) {
      if (others.rows[0].n === 0) {
        if (await copy.removeNamespace(ns)) spaces += 1;
      } else {
        const docs = (await copy.listDocuments(ns)) ?? [];
        const gate = new Set(mine.rows.map((r) => r.id));
        const ours = docs.filter((d) => d.entryId && gate.has(d.entryId)).map((d) => d.documentId);
        if (await copy.remove(ns, ours)) documents += ours.length;
      }
    }
  }
  const diary = await db.query("delete from public.personal_memory where chain_id in (select chain_id from public.personal_memory where request_key = any($1::uuid[]))", [keys]);
  const shared = await db.query("delete from public.record_notes where chain_id in (select chain_id from public.record_notes where request_key = any($1::uuid[]))", [keys]);
  return `Cleaned up: ${diary.rowCount} diary versions and ${shared.rowCount} notes on record removed from the rows; ${spaces} Supermemory spaces deleted${documents ? ` and ${documents} documents removed from spaces others also use` : ""}. The extra people's sign-ins stay (running again reuses them).`;
}

/** Write the report where asked, or to a temporary folder when that fails. */
function writable(path: string, text: string): string {
  try {
    writeFileSync(path, text);
    return path;
  } catch {
    const fallback = join(mkdtempSync(join(tmpdir(), "memory-gate-")), "report.md");
    writeFileSync(fallback, text);
    return fallback;
  }
}
