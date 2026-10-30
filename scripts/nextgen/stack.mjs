#!/usr/bin/env node
// scripts/nextgen/stack.mjs
//
// Sets up NextGen's own local Supabase stack, beside the everyday one the
// threads reset several times a day, so a reset there never wipes NextGen
// (docs/operations.md, "NextGen's own local stack"). The Supabase CLI names
// every container and volume after the config's project_id, so a stack with
// its own id and its own ports runs next to the everyday one.
//
//   npm run nextgen:stack -- make ~/Desktop/Rahat-NextGen/stack
//     writes <folder>/supabase from this checkout: config.toml with the id
//     rahat-nextgen and every port moved up by 100 (the API on 54421, the
//     database on 54422, Mailpit on 54424, the app on 3100), the migrations,
//     the documents bucket's SQL and the email templates, but not the
//     everyday seed's made-up school. Run it again after new migrations.
//
//   npm run nextgen:stack -- env ~/Desktop/Rahat-NextGen/stack ~/Desktop/Rahat-NextGen/app
//     with that stack running, points the app checkout's .env.local at it,
//     leaving every other line as it is. It prints names, never keys.
//
// The stack runs from its own folder, never from a checkout: a stack started
// from a worktree that is later removed loses its email templates (#393).

import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const PROJECT_ID = "rahat-nextgen";
export const PORT_SHIFT = 100;
export const APP_PORT = 3100;
const EVERYDAY_APP_PORT = 3000;

const USAGE = `Usage:
  npm run nextgen:stack -- make <stack folder>
  npm run nextgen:stack -- env <stack folder> <app checkout>`;

export class StackRefusal extends Error {}

/**
 * The everyday config.toml, made into NextGen's: its own project id, every
 * port moved up, the app's address on its own port, and no everyday seed.
 * Refuses a config that has changed shape, rather than guess.
 * @param {string} text
 * @returns {string}
 */
export function nextgenConfig(text) {
  let ports = 0;
  let ids = 0;
  let seeds = 0;
  let urls = 0;
  const lines = text.split("\n").map((line) => {
    if (/^project_id = /.test(line)) {
      ids += 1;
      return `project_id = "${PROJECT_ID}"`;
    }
    const port = /^(\s*(?:port|shadow_port|inspector_port) = )(\d+)\s*$/.exec(line);
    if (port) {
      ports += 1;
      return `${port[1]}${Number(port[2]) + PORT_SHIFT}`;
    }
    if (/^sql_paths = /.test(line)) {
      seeds += 1;
      return 'sql_paths = ["./storage/documents_bucket.sql"]';
    }
    if (/^(site_url|additional_redirect_urls) = /.test(line)) {
      urls += 1;
      return line.replaceAll(`:${EVERYDAY_APP_PORT}`, `:${APP_PORT}`);
    }
    return line;
  });
  if (ids !== 1 || seeds !== 1 || urls !== 2 || ports < 8) {
    throw new StackRefusal(
      `supabase/config.toml has changed shape (project_id ${ids}, sql_paths ${seeds}, app addresses ${urls}, ports ${ports}): update scripts/nextgen/stack.mjs`,
    );
  }
  return lines.join("\n");
}

/**
 * Copy every file of one folder into another, replacing what was there.
 * @param {string} from
 * @param {string} to
 */
function copyFolder(from, to) {
  rmSync(to, { recursive: true, force: true });
  mkdirSync(to, { recursive: true });
  for (const name of readdirSync(from)) {
    const src = join(from, name);
    if (statSync(src).isDirectory()) copyFolder(src, join(to, name));
    else copyFileSync(src, join(to, name));
  }
}

/** @param {string} folder */
function make(folder) {
  if (!relative(ROOT, folder).startsWith("..")) {
    throw new StackRefusal(`${folder} is inside this checkout; NextGen's stack runs from a folder of its own`);
  }
  const target = join(folder, "supabase");
  mkdirSync(target, { recursive: true });
  writeFileSync(join(target, "config.toml"), nextgenConfig(readFileSync(join(ROOT, "supabase", "config.toml"), "utf8")));
  for (const sub of ["migrations", "storage", "email-templates"]) copyFolder(join(ROOT, "supabase", sub), join(target, sub));
  const migrations = readdirSync(join(target, "migrations")).filter((n) => n.endsWith(".sql")).length;
  console.log(`Wrote NextGen's stack to ${target}: project ${PROJECT_ID}, ${migrations} migrations, no everyday seed.`);
  console.log(`Start it with:   supabase start --workdir ${folder}`);
  console.log(`Its database:    postgresql://postgres:postgres@127.0.0.1:${54322 + PORT_SHIFT}/postgres`);
  console.log(`Its Mailpit:     http://127.0.0.1:${54324 + PORT_SHIFT}`);
}

/**
 * Set some lines of a .env file, keeping every other line as it is.
 * @param {string} text
 * @param {Record<string, string>} values
 * @returns {string}
 */
export function setEnv(text, values) {
  const left = new Map(Object.entries(values));
  const lines = text.split("\n").map((line) => {
    const name = /^([A-Z0-9_]+)=/.exec(line)?.[1];
    if (!name || !left.has(name)) return line;
    const value = left.get(name);
    left.delete(name);
    return `${name}=${value}`;
  });
  while (lines.length && lines[lines.length - 1] === "") lines.pop();
  for (const [name, value] of left) lines.push(`${name}=${value}`);
  return `${lines.join("\n")}\n`;
}

/**
 * What `supabase status` says of the stack running from a folder: its
 * addresses and its keys. NextGen's own, or refused.
 * @param {string} folder
 * @returns {Record<string, string>}
 */
export function nextgenStatus(folder) {
  /** @type {Record<string, string>} */
  let status;
  try {
    status = JSON.parse(execFileSync("supabase", ["status", "-o", "json", "--workdir", folder], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }));
  } catch {
    throw new StackRefusal(`no stack is running from ${folder}: start it with supabase start --workdir ${folder}`);
  }
  const api = new URL(status.API_URL);
  if (Number(api.port) !== 54321 + PORT_SHIFT || !["127.0.0.1", "localhost"].includes(api.hostname) || !status.PUBLISHABLE_KEY || !status.SECRET_KEY) {
    throw new StackRefusal(`the stack at ${folder} is not NextGen's (its API is at ${api.host})`);
  }
  return status;
}

/**
 * @param {string} folder
 * @param {string} app
 */
function env(folder, app) {
  if (!existsSync(join(app, "package.json"))) throw new StackRefusal(`${app} is not a checkout of Rahat`);
  if (existsSync(join(app, ".git")) && statSync(join(app, ".git")).isDirectory()) {
    throw new StackRefusal(`${app} is a main checkout; NextGen's app runs from a worktree of its own, so the everyday app keeps its stack`);
  }
  const status = nextgenStatus(folder);
  const file = join(app, ".env.local");
  const values = {
    NEXT_PUBLIC_SUPABASE_URL: status.API_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: status.PUBLISHABLE_KEY,
    SUPABASE_SECRET_KEY: status.SECRET_KEY,
    NEXT_PUBLIC_SITE_URL: `http://localhost:${APP_PORT}`,
  };
  writeFileSync(file, setEnv(existsSync(file) ? readFileSync(file, "utf8") : "", values));
  console.log(`Pointed ${file} at NextGen's stack (${status.API_URL}): set ${Object.keys(values).join(", ")}.`);
  console.log(`Run the app there with:   npm run build && npx next start -p ${APP_PORT}`);
}

function main() {
  const [command, ...args] = process.argv.slice(2);
  if (command === "make" && args.length === 1) make(resolve(args[0]));
  else if (command === "env" && args.length === 2) env(resolve(args[0]), resolve(args[1]));
  else throw new StackRefusal(USAGE);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  try {
    main();
  } catch (e) {
    console.error(e instanceof StackRefusal ? e.message : e);
    process.exit(1);
  }
}
