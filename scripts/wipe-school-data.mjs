#!/usr/bin/env node
// scripts/wipe-school-data.mjs
//
// Wipes the test-era data from one Supabase project (issue #8): every stored
// file in each of Rahat's Storage buckets (BUCKETS: documents, admission
// documents, school guides, workspace files and board circulars, #248),
// downloaded first, every row in every `public` table except the global vocab
// and the product's own tables (the library of modules), and every sign-in
// account. The schema, the migration history, the buckets and their policies
// stay.
//
//   npm run wipe:test-data -- --local --report
//   npm run wipe:test-data -- --project-ref <ref> --report
//   npm run wipe:test-data -- --project-ref <ref> --apply \
//       --i-understand-this-deletes-everything --keep-blobs <dir>
//
// Inputs come from the shell only: DATABASE_URL (a direct Postgres
// connection as the migrations' role, because service_role has no grant on
// the structure tables), SUPABASE_URL and SUPABASE_SECRET_KEY (for the
// Storage and Auth admin APIs). The report is always printed first; the
// destructive run needs the flag pair, a typed confirmation on stdin, and
// ends with a read-only verification whose failure is the exit code.
//
// The hosted runbook is in docs/operations.md, "Wiping test-era data". The pure
// parts live in wipe-school-data-lib.mjs and are unit-tested.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { createInterface } from "node:readline";
import pg from "pg";
import { createClient } from "@supabase/supabase-js";
import {
  APPLY_FLAG,
  BUCKETS,
  PRODUCT_TABLES,
  WipeRefusal,
  buildTruncateStatement,
  checkBuckets,
  checkConfirmation,
  checkNoTruncateTriggers,
  checkTarget,
  compareMigrations,
  describeApiUrl,
  describeDatabaseUrl,
  expectedConfirmation,
  parseArgs,
  verifyAfter,
  wipedTables,
} from "./wipe-school-data-lib.mjs";

const USAGE = `Usage:
  node scripts/wipe-school-data.mjs (--project-ref <ref> | --local) [--report]
  node scripts/wipe-school-data.mjs (--project-ref <ref> | --local) --apply ${APPLY_FLAG} --keep-blobs <dir> [--batch <n>]

Environment: DATABASE_URL, SUPABASE_URL, SUPABASE_SECRET_KEY (or SUPABASE_SERVICE_ROLE_KEY).
--project-ref must match both URLs; --local is required for, and only for, the local stack.`;

// ── output ───────────────────────────────────────────────────────────────────

/** @param {string} title */
function heading(title) {
  console.log(`\n== ${title} ==`);
}

/** @param {string} label @param {unknown} value */
function line(label, value) {
  console.log(`${label.padEnd(34)} ${String(value)}`);
}

// ── database reads ───────────────────────────────────────────────────────────

/** @param {import("pg").Client} db */
async function readIdentity(db) {
  const { rows } = await db.query(
    "select current_database() as db, inet_server_addr()::text as addr, inet_server_port() as port, current_user as role, version() as version",
  );
  return rows[0];
}

/** @param {import("pg").Client} db */
async function readMigrations(db) {
  const { rows } = await db.query(
    "select version, name from supabase_migrations.schema_migrations order by version",
  );
  return /** @type {{ version: string, name: string | null }[]} */ (rows);
}

/** @param {import("pg").Client} db */
async function readPublicTables(db) {
  const { rows } = await db.query(
    "select tablename as name, tableowner as owner from pg_tables where schemaname = 'public' order by tablename",
  );
  return /** @type {{ name: string, owner: string }[]} */ (rows);
}

/** @param {import("pg").Client} db @param {string[]} tables */
async function countTables(db, tables) {
  /** @type {{ table: string, rows: number }[]} */
  const counts = [];
  for (const t of tables) {
    const { rows } = await db.query(`select count(*)::int as n from public."${t.replace(/"/g, '""')}"`);
    counts.push({ table: t, rows: rows[0].n });
  }
  return counts;
}

/** @param {import("pg").Client} db */
async function readVocabGlobal(db) {
  const { rows } = await db.query(
    "select count(*)::int as rows, md5(coalesce(string_agg(to_jsonb(v)::text, '|' order by id), '')) as fingerprint from public.vocab v where school_id is null",
  );
  return /** @type {{ rows: number, fingerprint: string }} */ (rows[0]);
}

/** @param {import("pg").Client} db */
async function countAuthUsers(db) {
  const { rows } = await db.query("select count(*)::int as n from auth.users");
  return /** @type {number} */ (rows[0].n);
}

/** @param {import("pg").Client} db */
async function readTruncateTriggers(db) {
  // tgtype bit 32 is TRUNCATE. Internal (FK) triggers are never TRUNCATE ones.
  const { rows } = await db.query(
    "select tgrelid::regclass::text as \"table\", tgname as trigger from pg_trigger where not tgisinternal and (tgtype & 32) <> 0 order by 1, 2",
  );
  return /** @type {{ table: string, trigger: string }[]} */ (rows);
}

/** @param {import("pg").Client} db */
async function readForeignReferencesIntoPublic(db) {
  // A table outside public that references a public table would make the
  // TRUNCATE fail (there is no CASCADE), which is the intended outcome; this
  // read just names it in the report before the attempt.
  const { rows } = await db.query(
    `select conrelid::regclass::text as referencing, confrelid::regclass::text as referenced
       from pg_constraint
      where contype = 'f'
        and confrelid in (select oid from pg_class where relnamespace = 'public'::regnamespace)
        and conrelid not in (select oid from pg_class where relnamespace = 'public'::regnamespace)
      order by 1, 2`,
  );
  return /** @type {{ referencing: string, referenced: string }[]} */ (rows);
}

// ── storage ──────────────────────────────────────────────────────────────────

/** Each object's size as the listing gave it, by "bucket/name", so a download can be checked against it. */
const listedSize = new Map();

/**
 * Every object name in a bucket, walking folders because the Storage API
 * lists one level at a time.
 * @param {import("@supabase/supabase-js").SupabaseClient} supabase
 * @param {string} bucket
 * @param {string} prefix
 * @returns {Promise<string[]>}
 */
async function listAllObjects(supabase, bucket, prefix = "") {
  /** @type {string[]} */
  const names = [];
  const limit = 1000;
  for (let offset = 0; ; offset += limit) {
    const { data, error } = await supabase.storage.from(bucket).list(prefix, {
      limit,
      offset,
      sortBy: { column: "name", order: "asc" },
    });
    if (error) throw new Error(`storage list "${bucket}/${prefix}" failed: ${error.message}`);
    for (const entry of data) {
      const full = prefix ? `${prefix}/${entry.name}` : entry.name;
      // A folder is an entry with no object id; files carry one.
      if (entry.id === null || entry.id === undefined) {
        names.push(...(await listAllObjects(supabase, bucket, full)));
      } else {
        listedSize.set(`${bucket}/${full}`, entry.metadata?.size);
        names.push(full);
      }
    }
    if (data.length < limit) break;
  }
  return names;
}

/**
 * Every bucket in the project, by id.
 * @param {import("@supabase/supabase-js").SupabaseClient} supabase
 * @returns {Promise<string[]>}
 */
async function listBuckets(supabase) {
  const { data, error } = await supabase.storage.listBuckets();
  if (error) throw new Error(`storage listBuckets failed: ${error.message}`);
  return data.map((b) => b.id).sort();
}

/**
 * The objects in each bucket the wipe empties that exists here.
 * @param {import("@supabase/supabase-js").SupabaseClient} supabase
 * @param {string[]} buckets  bucket ids in the project
 * @returns {Promise<Record<string, string[]>>}
 */
async function listBucketObjects(supabase, buckets) {
  /** @type {Record<string, string[]>} */
  const objects = {};
  for (const b of BUCKETS) if (buckets.includes(b)) objects[b] = await listAllObjects(supabase, b);
  return objects;
}

/**
 * @param {import("@supabase/supabase-js").SupabaseClient} supabase
 * @param {string} bucket
 * @param {string[]} names
 * @param {string} dir  the bucket's own folder inside the keep folder
 */
async function downloadAll(supabase, bucket, names, dir) {
  let bytes = 0;
  for (const name of names) {
    const { data, error } = await supabase.storage.from(bucket).download(name);
    if (error || !data) throw new Error(`download of "${bucket}/${name}" failed: ${error?.message ?? "no data"}`);
    const buf = Buffer.from(await data.arrayBuffer());
    // An empty copy of a file that has bytes would be no copy at all. The
    // dashboard's "create folder" leaves a zero-byte placeholder, and an upload
    // link can be sent an empty body (#248), so a file the listing says is
    // empty is copied as empty.
    const expected = listedSize.get(`${bucket}/${name}`);
    if (buf.length === 0 && expected !== 0 && !name.endsWith("/.emptyFolderPlaceholder")) {
      throw new Error(`download of "${bucket}/${name}" returned 0 bytes; stopping before removal`);
    }
    const dest = join(dir, name);
    mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(dest, buf);
    bytes += buf.length;
  }
  return bytes;
}

/**
 * @param {import("@supabase/supabase-js").SupabaseClient} supabase
 * @param {string} bucket
 * @param {string[]} names
 * @param {number} batch
 */
async function removeAll(supabase, bucket, names, batch) {
  let removed = 0;
  for (let i = 0; i < names.length; i += batch) {
    const slice = names.slice(i, i + batch);
    const { data, error } = await supabase.storage.from(bucket).remove(slice);
    if (error) throw new Error(`storage remove in "${bucket}" failed at ${i}: ${error.message}`);
    removed += data?.length ?? 0;
    line("  removed so far", removed);
  }
  return removed;
}

// ── auth ─────────────────────────────────────────────────────────────────────

/** @param {import("@supabase/supabase-js").SupabaseClient} supabase */
async function listAllUsers(supabase) {
  /** @type {{ id: string, email?: string }[]} */
  const users = [];
  const perPage = 1000;
  for (let page = 1; ; page += 1) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage });
    if (error) throw new Error(`auth listUsers failed: ${error.message}`);
    users.push(...data.users);
    if (data.users.length < perPage) break;
  }
  return users;
}

// ── the run ──────────────────────────────────────────────────────────────────

/** @param {import("pg").Client} db @param {import("@supabase/supabase-js").SupabaseClient} supabase */
async function collectReport(db, supabase) {
  const identity = await readIdentity(db);
  const migrations = await readMigrations(db);
  const tables = await readPublicTables(db);
  const counts = await countTables(db, tables.map((t) => t.name));
  const vocab = await readVocabGlobal(db);
  const authUsers = await countAuthUsers(db);
  const buckets = await listBuckets(supabase);
  const objects = await listBucketObjects(supabase, buckets);
  return { identity, migrations, tables, counts, vocab, authUsers, buckets, objects };
}

/**
 * @param {Awaited<ReturnType<typeof collectReport>>} report
 * @param {import("./wipe-school-data-lib.mjs").WipeTarget} target
 */
function printReport(report, target) {
  heading("Database");
  line("DATABASE_URL", describeDatabaseUrl(target.databaseUrl));
  line("current_database()", report.identity.db);
  line("inet_server_addr():port", `${report.identity.addr}:${report.identity.port}`);
  line("current_user", report.identity.role);
  line("server", String(report.identity.version).split(" on ")[0]);
  heading("Migrations (supabase_migrations.schema_migrations)");
  line("versions", report.migrations.length);
  const newest = report.migrations[report.migrations.length - 1];
  line("newest", newest ? `${newest.version} ${newest.name ?? ""}` : "(none)");
  heading("Rows per table in schema public");
  const owners = new Set(report.tables.map((t) => t.owner));
  for (const c of report.counts) line(`  ${c.table}`, c.rows);
  line("tables", report.tables.length);
  line("table owners", [...owners].join(", "));
  line("vocab global rows (kept)", `${report.vocab.rows}  md5 ${report.vocab.fingerprint}`);
  heading("Auth");
  line("auth.users", report.authUsers);
  heading("Storage buckets");
  line("SUPABASE_URL", describeApiUrl(target.supabaseUrl));
  for (const b of BUCKETS) {
    line(`  ${b}`, report.buckets.includes(b) ? `${report.objects[b].length} objects` : "MISSING");
  }
  for (const b of report.buckets.filter((x) => !BUCKETS.includes(x))) line(`  ${b}`, "not one the wipe knows");
}

/** @returns {Promise<string | null>} the first line typed on stdin */
async function readConfirmationLine() {
  const rl = createInterface({ input: process.stdin, terminal: false });
  for await (const l of rl) {
    rl.close();
    return l;
  }
  return null;
}

/** @param {string} databaseUrl @param {boolean} local */
function connectionOptions(databaseUrl, local) {
  if (local) return { connectionString: databaseUrl };
  // Hosted enforces TLS. With PGSSLROOTCERT set to Supabase's CA file the
  // server is verified; without it the link is still encrypted, but the
  // certificate is not checked, which the report says.
  const ca = process.env.PGSSLROOTCERT;
  return {
    connectionString: databaseUrl,
    ssl: ca ? { ca: readFileSync(ca, "utf8"), rejectUnauthorized: true } : { rejectUnauthorized: false },
  };
}

async function main() {
  const flags = parseArgs(process.argv.slice(2));
  if (flags.help) {
    console.log(USAGE);
    return 0;
  }
  const target = checkTarget(flags, process.env);

  const db = new pg.Client(connectionOptions(target.databaseUrl, flags.local));
  await db.connect();
  const supabase = createClient(target.supabaseUrl, target.secretKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  try {
    line("Target", flags.local ? "the LOCAL stack" : `hosted project ${target.projectRef}`);
    line("Mode", flags.apply ? "APPLY (destructive)" : "report only");
    if (!flags.local && !process.env.PGSSLROOTCERT) {
      line("TLS", "encrypted; server certificate not verified (set PGSSLROOTCERT to verify)");
    }
    const before = await collectReport(db, supabase);
    printReport(before, target);
    if (!flags.apply) return 0;

    // ── pre-checks, then the plan, then the confirmation ────────────────────
    heading("Pre-checks");
    const triggers = await readTruncateTriggers(db);
    line("TRUNCATE-level triggers", triggers.length);
    checkNoTruncateTriggers(triggers);
    const foreign = await readForeignReferencesIntoPublic(db);
    line("tables outside public referencing public", foreign.length);
    if (foreign.length > 0) {
      throw new WipeRefusal(
        `a table outside public references a public table, so the TRUNCATE would fail: ${foreign
          .map((f) => `${f.referencing} -> ${f.referenced}`)
          .join(", ")}`,
      );
    }
    checkBuckets(before.buckets);
    const tableNames = before.tables.map((t) => t.name);
    if (!tableNames.includes("vocab")) {
      throw new WipeRefusal("public.vocab is missing, so the global vocab rows cannot be kept");
    }
    const truncateSql = buildTruncateStatement(wipedTables(tableNames));
    const keepDir = resolve(/** @type {string} */ (flags.keepBlobs));
    mkdirSync(keepDir, { recursive: true });

    heading("Plan");
    console.log(`1. For each bucket, download its objects to ${keepDir}/<bucket>, then remove them in batches of ${flags.batch}:`);
    for (const b of BUCKETS) console.log(`     ${b}: ${before.objects[b].length} objects`);
    console.log("2. In one transaction (lock_timeout 30s): keep the global vocab rows aside, then");
    console.log(`   ${truncateSql}`);
    console.log("   and put the global vocab rows back. Tables, in that order:");
    for (const t of [...wipedTables(tableNames)].sort()) console.log(`     public.${t}`);
    console.log(`   Left as they are, the product's own: ${PRODUCT_TABLES.map((t) => `public.${t}`).join(", ")}.`);
    console.log(`3. Delete ${before.authUsers} users through the Auth admin API.`);
    console.log("4. Verify read-only: every table 0 rows except vocab and the product's own, auth.users 0, every bucket empty, migrations unchanged.");

    const expected = expectedConfirmation(target);
    console.log(`\nType exactly  ${expected}  and press Enter to continue, anything else to stop.`);
    const typed = await readConfirmationLine();
    checkConfirmation(typed, expected);

    // ── 1. storage ──────────────────────────────────────────────────────────
    heading("1. Storage");
    // Every bucket is copied before any is emptied, so a failed download
    // stops the run with nothing removed anywhere.
    /** @type {Record<string, string[]>} */
    const names = {};
    for (const b of BUCKETS) {
      names[b] = await listAllObjects(supabase, b);
      const bytes = await downloadAll(supabase, b, names[b], join(keepDir, b));
      line(`${b}: downloaded`, `${names[b].length} files, ${bytes} bytes, to ${join(keepDir, b)}`);
    }
    for (const b of BUCKETS) {
      const removed = await removeAll(supabase, b, names[b], flags.batch);
      line(`${b}: removed`, removed);
      const leftover = await listAllObjects(supabase, b);
      line(`${b}: objects left`, leftover.length);
      if (leftover.length > 0) {
        throw new Error(`${leftover.length} objects remain in bucket "${b}" after removal; stopping before the database step`);
      }
    }

    // ── 2. database, one transaction ────────────────────────────────────────
    heading("2. Database");
    await db.query("begin");
    try {
      await db.query("set local lock_timeout = '30s'");
      await db.query(
        "create temp table wipe_vocab_global on commit drop as select * from public.vocab where school_id is null",
      );
      const kept = await db.query("select count(*)::int as n from wipe_vocab_global");
      line("global vocab rows set aside", kept.rows[0].n);
      await db.query(truncateSql);
      line("truncated tables", wipedTables(tableNames).length);
      const restored = await db.query("insert into public.vocab select * from wipe_vocab_global");
      line("global vocab rows put back", restored.rowCount);
      await db.query("commit");
      line("transaction", "committed");
    } catch (err) {
      await db.query("rollback").catch(() => {});
      throw err;
    }

    // ── 3. auth ─────────────────────────────────────────────────────────────
    heading("3. Auth");
    const users = await listAllUsers(supabase);
    line("users listed", users.length);
    let deleted = 0;
    for (const u of users) {
      const { error } = await supabase.auth.admin.deleteUser(u.id);
      if (error) throw new Error(`deleteUser ${u.id} failed: ${error.message}`);
      deleted += 1;
    }
    line("users deleted", deleted);

    // ── 4. verify ───────────────────────────────────────────────────────────
    heading("4. Verify (read-only)");
    const after = await collectReport(db, supabase);
    for (const c of after.counts) line(`  ${c.table}`, c.rows);
    line("vocab global rows", `${after.vocab.rows}  md5 ${after.vocab.fingerprint}`);
    line("auth.users", after.authUsers);
    line("auth admin API users", (await listAllUsers(supabase)).length);
    for (const b of BUCKETS) line(`${b} objects`, after.objects[b]?.length ?? "MISSING");
    const migrations = compareMigrations(before.migrations, after.migrations);
    line("migrations", `${after.migrations.length} versions, ${migrations.same ? "unchanged" : "CHANGED"}`);
    const result = verifyAfter({
      tableCounts: after.counts,
      vocabBefore: before.vocab,
      vocabAfter: after.vocab,
      authUsers: after.authUsers + (await listAllUsers(supabase)).length,
      storageObjects: Object.fromEntries(BUCKETS.map((b) => [b, after.objects[b]?.length ?? 0])),
      migrationsBefore: before.migrations,
      migrationsAfter: after.migrations,
    });
    if (!result.ok) {
      console.error("\nVERIFICATION FAILED:");
      for (const p of result.problems) console.error(`  - ${p}`);
      return 2;
    }
    console.log("\nVerified: the project holds no school data, no users and no stored files; the schema and migration history are unchanged.");
    return 0;
  } finally {
    await db.end();
  }
}

main().then(
  (code) => process.exit(code),
  (err) => {
    if (err instanceof WipeRefusal) {
      console.error(`\nRefused: ${err.message}\n\n${USAGE}`);
    } else {
      console.error("\nFailed:", err instanceof Error ? err.stack ?? err.message : err);
    }
    process.exit(1);
  },
);
