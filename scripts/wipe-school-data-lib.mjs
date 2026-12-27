// scripts/wipe-school-data-lib.mjs
//
// The pure parts of the test-era wipe (issue #8): argument parsing, the
// checks that decide whether the script may aim at a database at all, the
// TRUNCATE statement, and the before/after comparison. Nothing here touches
// the network or the disk, so scripts/wipe-school-data.test.ts can prove every
// refusal without a database. The entry point, scripts/wipe-school-data.mjs,
// does the I/O.

/** Thrown for every reason the script refuses to run. */
export class WipeRefusal extends Error {
  /** @param {string} message */
  constructor(message) {
    super(message);
    this.name = "WipeRefusal";
  }
}

export const LOCAL_DB_PORT = 54322;
export const LOCAL_API_PORT = 54321;
export const DEFAULT_BATCH = 100;
/**
 * The Storage buckets a wipe empties: every bucket Rahat stores files in
 * (#248). `documents` is made by supabase/storage/documents_bucket.sql, the
 * other five by migrations. Board circulars are no school's data, but the
 * truncate empties their rows, so their copies go too rather than stay
 * without a row. The buckets themselves and their settings stay.
 */
export const BUCKETS = Object.freeze(["documents", "admission-documents", "school-guides", "workspace-files", "board-circulars", "feedback-pictures"]);
export const APPLY_FLAG = "--i-understand-this-deletes-everything";

// The hosts a local Supabase stack answers on. Anything else is treated as
// hosted, so a mistyped hosted address without --local is still refused only
// by the project-ref checks, never by this list.
const LOCAL_HOSTS = new Set([
  "127.0.0.1",
  "localhost",
  "::1",
  "[::1]",
  "0.0.0.0",
  "host.docker.internal",
]);

/**
 * @typedef {object} WipeFlags
 * @property {boolean} local
 * @property {string | null} projectRef
 * @property {boolean} apply
 * @property {boolean} understood  the long --i-understand-this-deletes-everything flag
 * @property {string | null} keepBlobs
 * @property {number} batch
 * @property {boolean} help
 */

/**
 * Parses process.argv.slice(2). Unknown flags are an error rather than
 * ignored, so a typo like --aply cannot turn a destructive run into a report
 * or the other way round.
 * @param {string[]} argv
 * @returns {WipeFlags}
 */
export function parseArgs(argv) {
  /** @type {WipeFlags} */
  const flags = {
    local: false,
    projectRef: null,
    apply: false,
    understood: false,
    keepBlobs: null,
    batch: DEFAULT_BATCH,
    help: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = () => {
      const value = argv[i + 1];
      if (value === undefined || value.startsWith("--")) {
        throw new WipeRefusal(`${arg} needs a value`);
      }
      i += 1;
      return value;
    };
    switch (arg) {
      case "--local":
        flags.local = true;
        break;
      case "--project-ref":
        flags.projectRef = next();
        break;
      case "--report":
        break; // the default; accepted so the runbook can spell it out
      case "--apply":
        flags.apply = true;
        break;
      case APPLY_FLAG:
        flags.understood = true;
        break;
      case "--keep-blobs":
        flags.keepBlobs = next();
        break;
      case "--batch": {
        const raw = next();
        const n = Number(raw);
        if (!Number.isInteger(n) || n < 1 || n > 1000) {
          throw new WipeRefusal(`--batch must be a whole number from 1 to 1000, not "${raw}"`);
        }
        flags.batch = n;
        break;
      }
      case "--help":
      case "-h":
        flags.help = true;
        break;
      default:
        // An address typed on the command line by mistake may carry a password,
        // so anything that looks like one is named, never repeated (#182).
        throw new WipeRefusal(
          /:\/\/|@/.test(arg)
            ? "unknown argument that looks like an address (not shown, as it may hold a password); set DATABASE_URL and SUPABASE_URL instead"
            : `unknown argument "${arg}"`,
        );
    }
  }
  return flags;
}

/**
 * Reads an address. A database address carries its password, so a refusal
 * names the setting and never repeats the value: on 30 September 2026 a
 * printed address put the production password on screen (#182).
 * @param {string} raw
 * @param {string} name  the setting it came from, for the refusal
 */
function parseUrl(raw, name) {
  try {
    return new URL(raw);
  } catch {
    throw new WipeRefusal(
      `${name} is not a valid address (${raw.length} characters, not shown, as it may hold a password)`,
    );
  }
}

/**
 * The project ref in a hosted API URL, `https://<ref>.supabase.co`.
 * @param {string} supabaseUrl
 * @returns {string | null}
 */
export function projectRefFromSupabaseUrl(supabaseUrl) {
  const url = parseUrl(supabaseUrl, "SUPABASE_URL");
  const m = /^([a-z0-9]{20})\.supabase\.co$/.exec(url.hostname);
  return m ? m[1] : null;
}

/**
 * The project ref in a hosted database URL: the direct connection is
 * `db.<ref>.supabase.co`, the pooler signs in as `postgres.<ref>`.
 * @param {string} databaseUrl
 * @returns {string | null}
 */
export function projectRefFromDatabaseUrl(databaseUrl) {
  const url = parseUrl(databaseUrl, "DATABASE_URL");
  const host = /^db\.([a-z0-9]{20})\.supabase\.co$/.exec(url.hostname);
  if (host) return host[1];
  const user = /^postgres\.([a-z0-9]{20})$/.exec(decodeURIComponent(url.username));
  if (user && url.hostname.endsWith(".pooler.supabase.com")) return user[1];
  return null;
}

/**
 * True for an address the local Supabase stack answers on: a loopback host,
 * or the stack's own ports on any host.
 * @param {string} raw  a postgresql:// or http(s):// URL
 */
export function isLocalAddress(raw) {
  const url = parseUrl(raw, "an address");
  const port = Number(url.port);
  return (
    LOCAL_HOSTS.has(url.hostname) ||
    port === LOCAL_DB_PORT ||
    port === LOCAL_API_PORT
  );
}

/**
 * Hides the password so the address can be printed in the report.
 * @param {string} databaseUrl
 */
export function describeDatabaseUrl(databaseUrl) {
  const url = parseUrl(databaseUrl, "DATABASE_URL");
  const user = url.username ? `${decodeURIComponent(url.username)}@` : "";
  return `${url.protocol}//${user}${url.hostname}:${url.port || "5432"}${url.pathname}`;
}

/**
 * The API address without anything secret, for a refusal: SUPABASE_URL holds
 * none, but a swapped setting could put the database address (and its
 * password) there.
 * @param {string} supabaseUrl
 */
export function describeApiUrl(supabaseUrl) {
  const url = parseUrl(supabaseUrl, "SUPABASE_URL");
  return `${url.protocol}//${url.host}${url.pathname === "/" ? "" : url.pathname}`;
}

/**
 * @typedef {object} WipeTarget
 * @property {string} databaseUrl
 * @property {string} supabaseUrl
 * @property {string} secretKey
 * @property {string | null} projectRef  null on a local run
 * @property {string} label  "LOCAL" or the project ref, as typed in the confirmation
 */

/**
 * Decides whether the flags and the environment describe one database the
 * script is allowed to aim at. Every refusal is a WipeRefusal; nothing is
 * connected to before this passes.
 * @param {WipeFlags} flags
 * @param {Record<string, string | undefined>} env
 * @returns {WipeTarget}
 */
export function checkTarget(flags, env) {
  const databaseUrl = env.DATABASE_URL;
  const supabaseUrl = env.SUPABASE_URL;
  const secretKey = env.SUPABASE_SECRET_KEY || env.SUPABASE_SERVICE_ROLE_KEY;
  if (!databaseUrl) throw new WipeRefusal("DATABASE_URL is not set");
  if (!supabaseUrl) throw new WipeRefusal("SUPABASE_URL is not set");
  if (!secretKey) {
    throw new WipeRefusal("SUPABASE_SECRET_KEY (or SUPABASE_SERVICE_ROLE_KEY) is not set");
  }
  if (!databaseUrl.startsWith("postgres://") && !databaseUrl.startsWith("postgresql://")) {
    throw new WipeRefusal("DATABASE_URL must be a postgresql:// URL");
  }
  // Read both addresses before anything else, so an unreadable one is refused
  // here, by name, without its value.
  parseUrl(databaseUrl, "DATABASE_URL");
  parseUrl(supabaseUrl, "SUPABASE_URL");

  if (flags.apply) {
    if (!flags.understood) {
      throw new WipeRefusal(`--apply needs ${APPLY_FLAG} as well`);
    }
    if (!flags.keepBlobs) {
      throw new WipeRefusal(
        "--apply needs --keep-blobs <dir>: uploaded files are in no backup, so every one is downloaded before removal",
      );
    }
  }

  const dbIsLocal = isLocalAddress(databaseUrl);
  const apiIsLocal = isLocalAddress(supabaseUrl);

  if (flags.local) {
    if (flags.projectRef) {
      throw new WipeRefusal("--local and --project-ref do not go together");
    }
    if (!dbIsLocal) {
      throw new WipeRefusal(
        `--local was given but DATABASE_URL is not the local stack (${describeDatabaseUrl(databaseUrl)})`,
      );
    }
    if (!apiIsLocal) {
      throw new WipeRefusal(`--local was given but SUPABASE_URL is not the local stack (${describeApiUrl(supabaseUrl)})`);
    }
    return { databaseUrl, supabaseUrl, secretKey, projectRef: null, label: "LOCAL" };
  }

  if (!flags.projectRef) {
    throw new WipeRefusal("--project-ref <ref> is required (or --local for the local stack)");
  }
  if (dbIsLocal) {
    throw new WipeRefusal(
      `DATABASE_URL points at the local stack (${describeDatabaseUrl(databaseUrl)}); pass --local if that is intended`,
    );
  }
  if (apiIsLocal) {
    throw new WipeRefusal(`SUPABASE_URL points at the local stack (${describeApiUrl(supabaseUrl)}); pass --local if that is intended`);
  }
  const apiRef = projectRefFromSupabaseUrl(supabaseUrl);
  if (!apiRef) {
    throw new WipeRefusal(`SUPABASE_URL is not a hosted project address (<ref>.supabase.co): ${describeApiUrl(supabaseUrl)}`);
  }
  if (apiRef !== flags.projectRef) {
    throw new WipeRefusal(
      `--project-ref ${flags.projectRef} does not match SUPABASE_URL, which belongs to ${apiRef}`,
    );
  }
  const dbRef = projectRefFromDatabaseUrl(databaseUrl);
  if (!dbRef) {
    throw new WipeRefusal(
      `DATABASE_URL does not name a hosted project (db.<ref>.supabase.co or postgres.<ref> on the pooler): ${describeDatabaseUrl(databaseUrl)}`,
    );
  }
  if (dbRef !== flags.projectRef) {
    throw new WipeRefusal(`--project-ref ${flags.projectRef} does not match DATABASE_URL, which belongs to ${dbRef}`);
  }
  return { databaseUrl, supabaseUrl, secretKey, projectRef: flags.projectRef, label: flags.projectRef };
}

/**
 * The line the operator must type before anything is deleted.
 * @param {WipeTarget} target
 */
export function expectedConfirmation(target) {
  return `WIPE ${target.label}`;
}

/**
 * Exact match, case-sensitive, only surrounding whitespace forgiven.
 * @param {string | null | undefined} typed
 * @param {string} expected
 */
export function checkConfirmation(typed, expected) {
  if (typeof typed !== "string" || typed.trim() !== expected) {
    throw new WipeRefusal(`confirmation did not match: expected "${expected}"`);
  }
}

/** @param {string} name */
function quoteIdent(name) {
  return `"${name.replace(/"/g, '""')}"`;
}

/**
 * The tables that hold the product itself, not anything a school put there:
 * the library of modules, which only a module's own migration fills
 * (supabase/migrations/20261128200000_school_modules.sql), and the words of
 * the page that asks parents for consent, which only a migration puts in
 * (supabase/migrations/20261225030000_each_parents_answer_on_consent.sql). A
 * wipe leaves them as they are, because no migration runs again to fill them.
 * Nothing outside the wipe refers to a school from them, and a table that
 * refers to them (school_modules, family_consent_answers) is still emptied.
 */
export const PRODUCT_TABLES = Object.freeze(["rahat_modules", "family_consent_words"]);

/**
 * The tables a wipe empties: every public table but the product's own.
 * @param {string[]} tables  bare table names in schema public
 */
export function wipedTables(tables) {
  return tables.filter((t) => !PRODUCT_TABLES.includes(t));
}

/**
 * One TRUNCATE over every table in `public`, named one by one. There is no
 * CASCADE on purpose: with every public table listed none is needed, and
 * without it Postgres refuses rather than silently reaching a table that is
 * not in the printed list. The schema is hard-coded, so
 * supabase_migrations.schema_migrations can never be named. RESTART IDENTITY
 * resets the events ledger's id sequence along with the rows. TRUNCATE fires
 * no row triggers, which is how the events and consents no-delete floors are
 * passed without disabling them.
 * @param {string[]} tables  bare table names in schema public
 */
export function buildTruncateStatement(tables) {
  if (!Array.isArray(tables) || tables.length === 0) {
    throw new WipeRefusal("no tables to truncate");
  }
  for (const t of tables) {
    if (typeof t !== "string" || t.length === 0 || t.includes(".") || t.includes('"')) {
      throw new WipeRefusal(`refusing to truncate an oddly named table: ${JSON.stringify(t)}`);
    }
    if (t === "schema_migrations") {
      throw new WipeRefusal("refusing to truncate a table named schema_migrations");
    }
  }
  const list = [...tables].sort().map((t) => `public.${quoteIdent(t)}`);
  return `truncate table ${list.join(", ")} restart identity;`;
}

/**
 * @typedef {object} TruncateTrigger
 * @property {string} table
 * @property {string} trigger
 */

/**
 * The TRUNCATE-level triggers on the tables the wipe empties. Only tables in
 * `public` count: the wipe truncates nothing else, and pg_cron's own trigger
 * on `cron.job` (on every Rahat database) would otherwise stop every wipe
 * (#1449). tgtype bit 32 is TRUNCATE; internal (FK) triggers never are.
 * @param {{ query: (sql: string) => Promise<{ rows: unknown[] }> }} db
 * @returns {Promise<TruncateTrigger[]>}
 */
export async function readTruncateTriggers(db) {
  const { rows } = await db.query(
    `select tgrelid::regclass::text as "table", tgname as trigger
       from pg_trigger
      where not tgisinternal
        and (tgtype & 32) <> 0
        and tgrelid in (select oid from pg_class where relnamespace = 'public'::regnamespace)
      order by 1, 2`,
  );
  return /** @type {TruncateTrigger[]} */ (rows);
}

/**
 * TRUNCATE fires statement-level TRUNCATE triggers, so one could undo the
 * "no triggers fire" reasoning. None exists today; if one ever does, stop and
 * read it before deciding.
 * @param {TruncateTrigger[]} triggers
 */
export function checkNoTruncateTriggers(triggers) {
  if (triggers.length > 0) {
    const list = triggers.map((t) => `${t.table}.${t.trigger}`).join(", ");
    throw new WipeRefusal(`a TRUNCATE-level trigger exists, so the wipe stops: ${list}`);
  }
}

/**
 * @typedef {object} MigrationRow
 * @property {string} version
 * @property {string | null} name
 */

/**
 * @param {MigrationRow[]} before
 * @param {MigrationRow[]} after
 */
export function compareMigrations(before, after) {
  const key = (/** @type {MigrationRow} */ m) => `${m.version} ${m.name ?? ""}`;
  const b = new Set(before.map(key));
  const a = new Set(after.map(key));
  const missing = [...b].filter((k) => !a.has(k));
  const added = [...a].filter((k) => !b.has(k));
  return { same: missing.length === 0 && added.length === 0, missing, added };
}

/**
 * Whether a downloaded copy can stand for the stored file, so the file may
 * then be removed. An empty copy of a file that has bytes would be no copy at
 * all, so an empty download passes only when the bucket's listing gave the
 * file as 0 bytes (an upload link can be sent an empty body, #248) or it is
 * the dashboard's zero-byte folder placeholder. A size the listing left out
 * does not count as empty.
 * @param {string} name  the object's path in its bucket
 * @param {number} downloadedBytes
 * @param {number | undefined} listedSize  the size the listing gave, if any
 * @returns {boolean}
 */
export function copyStandsForFile(name, downloadedBytes, listedSize) {
  if (downloadedBytes > 0) return true;
  return listedSize === 0 || name.endsWith("/.emptyFolderPlaceholder");
}

/**
 * The buckets found against the ones the wipe empties. A missing one is
 * refused: every bucket comes with the schema, so its absence means the wrong
 * project or a broken one. An unknown one is refused too: the check after the
 * wipe would not look in it, so a school's files there would survive unseen.
 * @param {string[]} found  bucket ids in the project
 * @returns {void}
 */
export function checkBuckets(found) {
  const missing = BUCKETS.filter((b) => !found.includes(b));
  if (missing.length > 0) {
    throw new WipeRefusal(`bucket ${missing.map((b) => `"${b}"`).join(", ")} does not exist; nothing is expected to be missing`);
  }
  const unknown = found.filter((b) => !BUCKETS.includes(b));
  if (unknown.length > 0) {
    throw new WipeRefusal(
      `bucket ${unknown.map((b) => `"${b}"`).join(", ")} is not one the wipe knows; add it to BUCKETS in scripts/wipe-school-data-lib.mjs, or say why it stays, before wiping`,
    );
  }
}

/**
 * @typedef {object} VerifyInput
 * @property {Array<{ table: string, rows: number }>} tableCounts  every public table after the wipe
 * @property {{ rows: number, fingerprint: string }} vocabBefore  the global vocab rows before
 * @property {{ rows: number, fingerprint: string }} vocabAfter
 * @property {number} authUsers
 * @property {Record<string, number>} storageObjects  objects left in each bucket
 * @property {MigrationRow[]} migrationsBefore
 * @property {MigrationRow[]} migrationsAfter
 */

/**
 * The read-only check after the wipe. Every problem is listed so the report
 * on the issue can quote them all.
 * @param {VerifyInput} input
 * @returns {{ ok: boolean, problems: string[] }}
 */
export function verifyAfter(input) {
  /** @type {string[]} */
  const problems = [];
  for (const { table, rows } of input.tableCounts) {
    if (table === "vocab" || PRODUCT_TABLES.includes(table)) continue;
    // The hourly clock (pg_cron calling /api/clock) logs each run in
    // clock_runs, even in an empty database, so a run that started after the
    // truncate leaves a row that is not school data (#1449).
    if (table === "clock_runs") continue;
    if (rows !== 0) problems.push(`public.${table} still has ${rows} rows`);
  }
  if (input.vocabAfter.rows !== input.vocabBefore.rows) {
    problems.push(
      `vocab global rows changed: ${input.vocabBefore.rows} before, ${input.vocabAfter.rows} after`,
    );
  } else if (input.vocabAfter.fingerprint !== input.vocabBefore.fingerprint) {
    problems.push("vocab global rows have the same count but different contents");
  }
  if (input.authUsers !== 0) problems.push(`auth.users still has ${input.authUsers} users`);
  for (const [bucket, n] of Object.entries(input.storageObjects)) {
    if (n !== 0) problems.push(`bucket ${bucket} still holds ${n} objects`);
  }
  const migrations = compareMigrations(input.migrationsBefore, input.migrationsAfter);
  if (!migrations.same) {
    problems.push(
      `schema_migrations changed: missing [${migrations.missing.join(", ")}], added [${migrations.added.join(", ")}]`,
    );
  }
  return { ok: problems.length === 0, problems };
}
