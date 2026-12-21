#!/usr/bin/env node
// scripts/nextgen/day.mjs
//
// NextGen's daily load: adds what happened in the simulated school up to
// today in India (registers, tests and marks, remarks, notices, staff leave,
// substitutions, pay) to NextGen's own local stack on the Mac, so the school
// keeps living day by day while people and agents use it (audit F-245;
// docs/operations.md, "NextGen's own local stack").
//
//   npm run nextgen:day [-- <package folder>]
//
// The package folder is ~/Desktop/Rahat-NextGen/package unless one is given,
// and the database NextGen's stack (port 54422) unless DATABASE_URL names
// another on the same port. It refuses any other port, so it never writes
// into the everyday stack, and connectLocal refuses any database not on this
// machine. The loader skips what is already in and never changes a register
// line or a mark somebody entered in Rahat, so running it twice in a day, or
// after a missed day, is safe. Its last line is the problem report.

import { homedir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { LoadRefusal, connectLocal, describeUrl } from "../school-import/db.mjs";
import { PackageRefusal } from "../school-import/package.mjs";
import { describeReport, importPackage, todayInIndia } from "../school-import/school-import.mjs";

/** NextGen's stack's database: the everyday 54322 moved up by 100 (stack.mjs). */
export const NEXTGEN_DB_PORT = 54422;
const DEFAULT_URL = `postgresql://postgres:postgres@127.0.0.1:${NEXTGEN_DB_PORT}/postgres`;

/**
 * What the daily load reads and writes.
 * @param {string[]} argv @param {Record<string, string | undefined>} env @param {Date} now
 */
export function parseDayArgs(argv, env, now = new Date()) {
  if (argv.length > 1) throw new LoadRefusal("Usage: npm run nextgen:day [-- <package folder>]");
  const url = env.DATABASE_URL || DEFAULT_URL;
  let port;
  try {
    port = Number(new URL(url).port);
  } catch {
    throw new LoadRefusal("DATABASE_URL is not a database address");
  }
  if (port !== NEXTGEN_DB_PORT) {
    throw new LoadRefusal(`NextGen's daily load writes only to NextGen's stack, on port ${NEXTGEN_DB_PORT}; this address is on ${port || "no port"}`);
  }
  return { dir: argv[0] ?? join(homedir(), "Desktop", "Rahat-NextGen", "package"), url, upTo: todayInIndia(now) };
}

/** The one line a run ends with, for whoever reads the log. @param {{ problems: unknown[], more: number }} report */
export function problemLine(report) {
  const n = report.problems.length + report.more;
  return n === 0 ? "Problem report: none" : `Problem report: ${n} record(s) left out; the lines above name them`;
}

async function main() {
  const { dir, url, upTo } = parseDayArgs(process.argv.slice(2), process.env);
  const db = await connectLocal(url);
  try {
    console.log(`NextGen's daily load, up to ${upTo}. Database: ${describeUrl(url)}`);
    const report = await importPackage(db, dir, { upTo });
    console.log(describeReport(report, upTo));
    console.log(problemLine(report));
    return report.problems.length + report.more === 0;
  } finally {
    await db.end();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main()
    .then((clean) => process.exit(clean ? 0 : 1))
    .catch((e) => {
      const known = e instanceof LoadRefusal || e instanceof PackageRefusal;
      console.error(known ? e.message : e);
      console.log(`Problem report: the load stopped: ${known ? e.message : "an error, printed above"}`);
      process.exit(1);
    });
}
