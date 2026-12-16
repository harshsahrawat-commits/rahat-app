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
//   node scripts/promote-migration.mjs find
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
  firstToPromote,
  parseInputs,
  pullRequestsFromRun,
  readCliResult,
  readyToStart,
  reportText,
  reviewFromComment,
  waitsForAnother,
  waitsInQueue,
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

/** GitHub's answers about one pull request at one commit, as checkCandidate reads them. */
async function facts(pr, sha, repo) {
  const [pull, compare, checkRuns, comments, files] = await Promise.all([
    get(`/repos/${REPOSITORY}/pulls/${pr}`),
    get(`/repos/${REPOSITORY}/compare/main...${sha}`),
    getAll(`/repos/${REPOSITORY}/commits/${sha}/check-runs`, (page) => page.check_runs),
    getAll(`/repos/${REPOSITORY}/issues/${pr}/comments`),
    getAll(`/repos/${REPOSITORY}/pulls/${pr}/files`),
  ]);
  return { sha, owner: OWNER, repo, pull, compare, checkRuns, comments, files };
}

/** The other open pull requests into main from this repository, with their files and the job's comments. */
async function otherOpenPullRequests(pr, repo) {
  const open = await getAll(`/repos/${REPOSITORY}/pulls?state=open&base=main`);
  const others = open.filter((pull) => pull.number !== pr && pull.head?.repo?.full_name === repo.full_name);
  return Promise.all(
    others.map(async (pull) => ({
      pr: pull.number,
      draft: pull.draft === true,
      files: await getAll(`/repos/${REPOSITORY}/pulls/${pull.number}/files`),
      comments: await getAll(`/repos/${REPOSITORY}/issues/${pull.number}/comments`),
    })),
  );
}

/** True when the run was started by an event, not by a person or a thread by hand. */
const startedByItself = () => (process.env.GITHUB_EVENT_NAME ?? "") !== "workflow_dispatch";

/**
 * Decides what the job works on. Started by hand, it takes the inputs as
 * given (the check that follows refuses bad ones). Started by an event, it
 * names a pull request only when one is ready (readyToStart), and otherwise
 * ends quietly, writing nothing on any pull request.
 */
async function find() {
  if (!startedByItself()) {
    setOutput("start", "true");
    setOutput("pr", (process.env.INPUT_PR ?? "").trim());
    setOutput("sha", (process.env.INPUT_SHA ?? "").trim());
    setOutput("dry_run", process.env.INPUT_DRY_RUN === "true" ? "true" : "false");
    return;
  }
  const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH ?? "", "utf8"));
  const name = process.env.GITHUB_EVENT_NAME;
  /** @type {Array<{ pr: number, sha: string }>} */
  let candidates = [];
  if (name === "issue_comment") {
    const named = reviewFromComment(event, OWNER);
    if (named) candidates = [named];
  } else if (name === "workflow_run") {
    const run = pullRequestsFromRun(event);
    if (run) {
      let prs = run.prs;
      if (prs.length === 0) {
        const pulls = await get(`/repos/${REPOSITORY}/commits/${run.sha}/pulls`);
        prs = pulls
          .filter((pull) => pull.state === "open" && pull.base?.ref === "main" && pull.head?.sha === run.sha)
          .map((pull) => pull.number);
      }
      candidates = prs.map((pr) => ({ pr, sha: run.sha }));
    }
  } else if (name === "public" || name === "pull_request_target") {
    const open = await getAll(`/repos/${REPOSITORY}/pulls?state=open&base=main`);
    candidates = open.map((pull) => ({ pr: pull.number, sha: pull.head.sha }));
  }

  const repo = await get(`/repos/${REPOSITORY}`);
  const ready = [];
  for (const candidate of candidates) {
    const known = await facts(candidate.pr, candidate.sha, repo);
    const verdict = readyToStart(known);
    if (verdict.ready) {
      verdict.reasons = waitsForAnother({ pr: candidate.pr, files: known.files }, await otherOpenPullRequests(candidate.pr, repo));
      verdict.ready = verdict.reasons.length === 0;
    }
    if (verdict.ready) ready.push({ ...candidate, files: known.files });
    else console.log(`Not starting for pull request #${candidate.pr} at ${candidate.sha}: ${verdict.reasons.join(" ")}`);
  }
  const chosen = firstToPromote(ready);
  if (!chosen) {
    console.log("No pull request is ready to promote; nothing starts.");
    setOutput("start", "false");
    return;
  }
  console.log(`Pull request #${chosen.pr} at ${chosen.sha} is ready: the job starts and checks it all again.`);
  setOutput("start", "true");
  setOutput("pr", String(chosen.pr));
  setOutput("sha", chosen.sha);
  setOutput("dry_run", "false");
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
  const known = await facts(inputs.pr, inputs.sha, repo);
  // Runs started by events wait in a queue, and the world can change while
  // they wait. Two events can hand over the same commit (the review and CI
  // finishing together): the second must not try again. And another pull
  // request's migration may have been pushed, or come first, in the meantime:
  // this one then does nothing now and writes nothing, so a later event (its
  // update with main after the other merges) starts it again.
  if (startedByItself()) {
    const again = process.env.CHECK_STAGE === "again";
    const waits = waitsInQueue({
      again,
      pr: inputs.pr,
      sha: inputs.sha,
      pull: known.pull,
      comments: known.comments,
      files: known.files,
      others: await otherOpenPullRequests(inputs.pr, repo),
    });
    // Just before the push it is too late to step aside quietly: stop, and
    // the result on the pull request says it stood aside, which the next
    // event does not count as a try.
    if (waits.length > 0 && again) {
      setOutput("waited", "true");
      stop(waits);
    }
    if (waits.length > 0) {
      console.log(`This run does nothing: ${waits.join(" ")}`);
      setOutput("skip", "true");
      setOutput("migration", "");
      return;
    }
  }
  const result = checkCandidate(known);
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
    waited: process.env.WAITED === "true",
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
  if (command === "find") await find();
  else if (command === "check") await check();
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
