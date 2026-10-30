// scripts/school-import/db.mjs
//
// The loading tools' one way to a database: DATABASE_URL, and only a
// database on this machine. The tools write a whole school over a direct
// connection as the migrations' role, so they must never reach the hosted
// project (docs/school-import-format.md; the onboarding plan, phase 7).

import pg from "pg";

export class LoadRefusal extends Error {
  /** @param {string} message */
  constructor(message) {
    super(message);
    this.name = "LoadRefusal";
  }
}

const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);

/**
 * The address without its password, for printing.
 * @param {string} url
 */
export function describeUrl(url) {
  const u = new URL(url);
  const user = u.username ? `${decodeURIComponent(u.username)}@` : "";
  return `${u.protocol}//${user}${u.hostname}:${u.port || "5432"}${u.pathname}`;
}

/**
 * Refuse any database not on this machine. A refusal names the host only,
 * never the address, which may carry a password.
 * @param {string | undefined} url
 * @returns {string}
 */
export function checkLocalUrl(url) {
  if (!url) throw new LoadRefusal("DATABASE_URL is not set: give the local stack's address (supabase status shows it)");
  /** @type {URL} */
  let u;
  try {
    u = new URL(url);
  } catch {
    throw new LoadRefusal("DATABASE_URL is not an address");
  }
  if (u.protocol !== "postgresql:" && u.protocol !== "postgres:") {
    throw new LoadRefusal(`DATABASE_URL must be a postgresql:// address, not ${u.protocol}`);
  }
  if (!LOCAL_HOSTS.has(u.hostname)) {
    throw new LoadRefusal(
      `REFUSING: DATABASE_URL points at ${u.hostname}. The loading tools write only to a database on this machine (127.0.0.1 or localhost), never to the hosted project.`,
    );
  }
  return url;
}

/**
 * Connect, after checking the address.
 * @param {string | undefined} url
 */
export async function connectLocal(url) {
  const client = new pg.Client({ connectionString: checkLocalUrl(url) });
  await client.connect();
  return client;
}

/**
 * Run fn inside one transaction.
 * @template T
 * @param {import("pg").Client} db
 * @param {() => Promise<T>} fn
 * @returns {Promise<T>}
 */
export async function inTransaction(db, fn) {
  await db.query("begin");
  try {
    const out = await fn();
    await db.query("commit");
    return out;
  } catch (e) {
    await db.query("rollback");
    throw e;
  }
}
