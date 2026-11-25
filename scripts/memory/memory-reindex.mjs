// scripts/memory/memory-reindex.mjs
//
// The re-index command (docs/memory.md, section 2): puts memory's copy in
// Supermemory back in step with Rahat's rows, which are the record. For each
// school, each namespace: a version with no copy, or one never marked sent,
// is sent (in the order it was noted); a copy with no version behind it (the
// entry was deleted while its copy was on the way, or a delete in Supermemory
// failed) is removed. With --dry-run it only counts. The school's onboarding
// namespace (school-<id>-onboarding) shares the prefix but copies the
// onboarding case file, not memory's rows, so it is left alone
// (docs/adapting-plan.md, section 5.7).
//
//   npm run memory:reindex -- [--school <id>] [--dry-run]
//
// It reads and marks rows over a direct connection, so like the loading tools
// it runs only against a database on this machine (DATABASE_URL; db.mjs), and
// it needs Rahat's own key, SUPERMEMORY_PRODUCT_KEY (never the coding agents'
// key). It is the hypothesis test's "rows compared with the copy" (the memory
// plan, section 3); on production the clock sends unsent copies (the memory
// plan's pull request 3).

import { pathToFileURL } from "node:url";
import { connectLocal, describeUrl, LoadRefusal } from "../school-import/db.mjs";
import { createSupermemoryCopy, documentFor, namespaceFor, onboardingNamespace, productKey, schoolPrefix } from "../../lib/memory/copy.mjs";

/**
 * @typedef {import("../../lib/memory/copy.mjs").MemoryCopy} MemoryCopy
 * @typedef {import("../../lib/memory/copy.mjs").MemoryRow} MemoryRow
 * @typedef {import("../../lib/memory/copy.mjs").MemoryTable} MemoryTable
 * @typedef {import("../../lib/memory/copy.mjs").CopyListed} CopyListed
 * @typedef {{ table: MemoryTable, row: MemoryRow & { copy_state: string } }} Version
 * @typedef {{ namespace: string, toSend: Version[], toRemove: string[], inStep: number }} NamespacePlan
 */

/**
 * What to send and what to remove, namespace by namespace. A version is sent
 * when no copy names it or it was never marked sent; a copy is removed when no
 * version is behind it (or it names none: only Rahat writes a school's spaces).
 * @param {Version[]} versions
 * @param {Map<string, CopyListed[]>} listed what each namespace holds now
 * @returns {NamespacePlan[]}
 */
export function planReindex(versions, listed) {
  /** @type {Map<string, Version[]>} */
  const byNamespace = new Map();
  for (const v of versions) {
    const ns = namespaceFor(v.table, v.row);
    byNamespace.set(ns, [...(byNamespace.get(ns) ?? []), v]);
  }
  const namespaces = [...new Set([...byNamespace.keys(), ...listed.keys()])].sort();
  return namespaces.map((namespace) => {
    const mine = byNamespace.get(namespace) ?? [];
    const docs = listed.get(namespace) ?? [];
    const copied = new Set(docs.map((d) => d.entryId).filter((id) => id !== null));
    const ids = new Set(mine.map((v) => v.row.id));
    const toSend = mine
      .filter((v) => v.row.copy_state !== "sent" || !copied.has(v.row.id))
      .sort((a, b) => String(a.row.noted_at).localeCompare(String(b.row.noted_at)));
    const toRemove = docs.filter((d) => d.entryId === null || !ids.has(d.entryId)).map((d) => d.documentId);
    return { namespace, toSend, toRemove, inStep: mine.length - toSend.length };
  });
}

/**
 * Every version of one school's memory, both tables.
 * @param {{ query: (sql: string, params?: unknown[]) => Promise<{ rows: any[] }> }} db
 * @param {string} schoolId
 * @returns {Promise<Version[]>}
 */
async function versionsOf(db, schoolId) {
  const diary = await db.query("select * from public.personal_memory where school_id = $1", [schoolId]);
  const shared = await db.query("select * from public.record_notes where school_id = $1", [schoolId]);
  return [
    ...diary.rows.map((row) => ({ table: /** @type {const} */ ("personal_memory"), row })),
    ...shared.rows.map((row) => ({ table: /** @type {const} */ ("record_notes"), row })),
  ];
}

/**
 * Re-index the given schools (every school when none is named).
 * @param {{
 *   db: { query: (sql: string, params?: unknown[]) => Promise<{ rows: any[] }> },
 *   copy: MemoryCopy,
 *   schoolId?: string | null,
 *   dryRun?: boolean,
 *   log?: (line: string) => void,
 * }} options
 */
export async function runReindex({ db, copy, schoolId = null, dryRun = false, log = console.log }) {
  // Written in small letters here too, as Postgres writes an id, so a caller passing capitals still finds the school's spaces.
  const schools = schoolId
    ? [schoolId.toLowerCase()]
    : (await db.query("select id from public.schools order by created_at, id")).rows.map((r) => String(r.id));
  const total = { versions: 0, inStep: 0, sent: 0, failed: 0, removed: 0, unreadable: 0 };

  for (const school of schools) {
    const versions = await versionsOf(db, school);
    const listedNames = await copy.listNamespaces(schoolPrefix(school));
    if (listedNames === null) {
      log(`school ${school}: Supermemory's namespaces could not be listed; skipped`);
      total.unreadable += 1;
      continue;
    }
    // The onboarding's namespace shares the school's prefix but copies the
    // case file, which has no diary or note row: re-indexed as memory's, every
    // document in it would be removed.
    const onboarding = onboardingNamespace(school);
    const names = listedNames.filter((ns) => ns !== onboarding);
    /** @type {Map<string, CopyListed[]>} */
    const listed = new Map();
    const wanted = new Set([...names, ...versions.map((v) => namespaceFor(v.table, v.row))]);
    let readable = true;
    for (const ns of wanted) {
      const docs = await copy.listDocuments(ns);
      if (docs === null) {
        readable = false;
        break;
      }
      listed.set(ns, docs);
    }
    if (!readable) {
      log(`school ${school}: a namespace could not be listed; skipped`);
      total.unreadable += 1;
      continue;
    }

    total.versions += versions.length;
    for (const plan of planReindex(versions, listed)) {
      total.inStep += plan.inStep;
      if (dryRun) {
        total.sent += plan.toSend.length;
        total.removed += plan.toRemove.length;
        continue;
      }
      for (const v of plan.toSend) {
        const answer = await copy.send(plan.namespace, documentFor(v.table, v.row), v.row.copy_document_id ?? null);
        // As the migrations' role: the guard lets the copy's columns change on any version.
        await db.query(
          `update public.${v.table} set copy_state = $2, copy_document_id = coalesce($3, copy_document_id), copy_at = now() where id = $1`,
          [v.row.id, answer.ok ? "sent" : "failed", answer.ok ? answer.documentId : null],
        );
        if (answer.ok) total.sent += 1;
        else total.failed += 1;
      }
      if (plan.toRemove.length > 0 && (await copy.remove(plan.namespace, plan.toRemove))) total.removed += plan.toRemove.length;
      else if (plan.toRemove.length > 0) total.failed += plan.toRemove.length;
    }
  }

  const verb = dryRun ? "would send" : "sent";
  log(
    `${total.versions} versions, ${total.inStep} already in step; ${verb} ${total.sent}, ${dryRun ? "would remove" : "removed"} ${total.removed}` +
      (total.failed ? `, ${total.failed} failed (run again)` : "") +
      (total.unreadable ? `, ${total.unreadable} school(s) skipped` : ""),
  );
  return total;
}

/** @param {string[]} argv */
export function parseArgs(argv) {
  /** @type {{ schoolId: string | null, dryRun: boolean }} */
  const out = { schoolId: null, dryRun: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--dry-run") out.dryRun = true;
    else if (arg === "--school") {
      const value = argv[i + 1];
      // The 8-4-4-4-12 shape of an id: Postgres finds a school by an id with its hyphens elsewhere, but its space names would not match (#947, #954).
      if (!value || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) throw new LoadRefusal("--school takes a school's id");
      // In small letters, as the database gives ids and as every space is
      // named: Supermemory compares space names letter for letter (#947).
      out.schoolId = value.toLowerCase();
      i += 1;
    } else throw new LoadRefusal(`unknown option ${arg}`);
  }
  return out;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const key = productKey(process.env);
  if (!key) throw new LoadRefusal("SUPERMEMORY_PRODUCT_KEY is not set: the re-index command uses Rahat's own key, never the coding agents'");
  const copy = createSupermemoryCopy(key);
  if (!copy) throw new LoadRefusal("no copy without a key");
  const db = await connectLocal(process.env.DATABASE_URL);
  try {
    console.log(`Re-indexing memory from ${describeUrl(String(process.env.DATABASE_URL))}${args.dryRun ? " (dry run)" : ""}`);
    const total = await runReindex({ db, copy, schoolId: args.schoolId, dryRun: args.dryRun });
    if (total.failed || total.unreadable) process.exitCode = 1;
  } finally {
    await db.end();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch((error) => {
    console.error(error instanceof LoadRefusal ? error.message : error);
    process.exitCode = 1;
  });
}
