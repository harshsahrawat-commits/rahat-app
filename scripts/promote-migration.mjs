// scripts/promote-migration.mjs
//
// The steps of the "Promote migration" job (.github/workflows/
// promote-migration.yml) that need GitHub's answers or a file: reading the
// pull request, its checks, reviews and files; reading the Supabase CLI's
// answers; and writing the result on the pull request. The checks
// themselves are pure functions in scripts/promote-migration-lib.mjs, tested
// in scripts/promote-migration.test.ts. The job runs this file from main,
// never from the pull request it promotes.
//
//   node scripts/promote-migration.mjs check
//   node scripts/promote-migration.mjs connection <cli answer file>
//   node scripts/promote-migration.mjs dry-run <cli answer file> <migration>
//   node scripts/promote-migration.mjs pushed <cli answer file> <migration>
//   node scripts/promote-migration.mjs up-to-date <cli answer file>
//   node scripts/promote-migration.mjs report

import { appendFileSync, readFileSync } from "node:fs";
import {
  checkCandidate,
  checkDryRun,
  checkPushed,
  checkUpToDate,
  parseInputs,
  readCliResult,
  reportText,
} from "./promote-migration-lib.mjs";

const API = process.env.GITHUB_API_URL ?? "https://api.github.com";
const REPOSITORY = process.env.GITHUB_REPOSITORY ?? "";
const OWNER = process.env.GITHUB_REPOSITORY_OWNER ?? "";

/** One GET on GitHub's REST API with the job's own token. */
async function get(path) {
  const response = await fetch(`${API}${path}`, {
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${process.env.GH_TOKEN ?? ""}`,
      "X-GitHub-Api-Version": "2022-11-28",
    },
  });
  if (!response.ok) throw new Error(`GitHub answered ${response.status} for ${path}`);
  return response.json();
}

/** Every page of a list, 100 at a time (`--paginate` can stop after one page). */
async function getAll(path, pick = (page) => page) {
  const all = [];
  for (let page = 1; page <= 100; page += 1) {
    const separator = path.includes("?") ? "&" : "?";
    const items = pick(await get(`${path}${separator}per_page=100&page=${page}`));
    all.push(...items);
    if (items.length < 100) return all;
  }
  throw new Error(`${path} has more than 10,000 entries`);
}

/** Prints each reason the job stops, as an error GitHub shows on the run. */
function stop(problems) {
  for (const problem of problems) console.log(`::error::${problem}`);
  process.exit(1);
}

function setOutput(name, value) {
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `${name}=${value}\n`);
}

async function check() {
  const inputs = parseInputs({
    pr: process.env.INPUT_PR,
    sha: process.env.INPUT_SHA,
    dryRun: process.env.INPUT_DRY_RUN,
  });
  if (inputs.problems.length > 0) stop(inputs.problems);
  const repo = await get(`/repos/${REPOSITORY}`);
  if (inputs.pr === null) {
    if (repo.private) stop(["The repository is private; the job runs only while it is public."]);
    console.log("No pull request named: a connection check, which lists what main would push and pushes nothing.");
    setOutput("migration", "");
    return;
  }
  const [pull, compare, checkRuns, comments, files] = await Promise.all([
    get(`/repos/${REPOSITORY}/pulls/${inputs.pr}`),
    get(`/repos/${REPOSITORY}/compare/main...${inputs.sha}`),
    getAll(`/repos/${REPOSITORY}/commits/${inputs.sha}/check-runs`, (page) => page.check_runs),
    getAll(`/repos/${REPOSITORY}/issues/${inputs.pr}/comments`),
    getAll(`/repos/${REPOSITORY}/pulls/${inputs.pr}/files`),
  ]);
  const result = checkCandidate({ sha: inputs.sha, owner: OWNER, repo, pull, compare, checkRuns, comments, files });
  if (result.problems.length > 0) stop(result.problems);
  console.log(`Pull request #${inputs.pr} at ${inputs.sha} may be promoted: it adds ${result.migration}.`);
  setOutput("migration", result.migration);
}

function connection(file) {
  const { result, problems } = readCliResult(readFileSync(file, "utf8"));
  if (!result) stop(problems);
  const listed = result.migrations.length === 0 ? "nothing: production is up to date" : result.migrations.join(", ");
  console.log(`The connection works. From main, a push would apply ${listed}.`);
}

function verdict(problems, success) {
  if (problems.length > 0) stop(problems);
  console.log(success);
}

async function report() {
  const pr = (process.env.INPUT_PR ?? "").trim();
  // A number the check refused has no pull request to write on.
  if (!/^[1-9]\d*$/.test(pr)) return;
  const body = reportText({
    jobStatus: process.env.JOB_STATUS ?? "",
    pushOutcome: process.env.PUSH_OUTCOME ?? "",
    afterOutcome: process.env.AFTER_OUTCOME ?? "",
    dryRun: process.env.INPUT_DRY_RUN === "true",
    migration: process.env.MIGRATION ?? "",
    sha: process.env.INPUT_SHA ?? "",
    runUrl: `${process.env.GITHUB_SERVER_URL}/${REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}`,
  });
  const response = await fetch(`${API}/repos/${REPOSITORY}/issues/${pr}/comments`, {
    method: "POST",
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${process.env.GH_TOKEN ?? ""}`,
      "X-GitHub-Api-Version": "2022-11-28",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ body }),
  });
  if (!response.ok) throw new Error(`GitHub answered ${response.status} to the result comment`);
  console.log(body);
}

const [command, ...args] = process.argv.slice(2);
const read = (file) => readFileSync(file, "utf8");
try {
  if (command === "check") await check();
  else if (command === "connection") connection(args[0]);
  else if (command === "dry-run") {
    verdict(checkDryRun(read(args[0]), args[1]), `The dry run lists exactly ${args[1]}.`);
  } else if (command === "pushed") {
    verdict(checkPushed(read(args[0]), args[1]), `${args[1]} was applied to production.`);
  } else if (command === "up-to-date") {
    verdict(checkUpToDate(read(args[0])), "A second dry run finds production up to date.");
  } else if (command === "report") await report();
  else stop([`Unknown step "${command}".`]);
} catch (error) {
  stop([error instanceof Error ? error.message : String(error)]);
}
