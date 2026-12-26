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
//   node scripts/promote-migration.mjs dry-run-group <cli answer file> <history file> <migrations> <proven live>
//   node scripts/promote-migration.mjs pushed-group <cli answer file> <history file> <migrations> <left to push>
//   node scripts/promote-migration.mjs up-to-date <cli answer file>
//   node scripts/promote-migration.mjs report
//
// A group's lists of migrations travel between the steps as one line, the
// file names with a space between them.

import { appendFileSync, readdirSync, readFileSync } from "node:fs";
import {
  carriedPullRequests,
  checkCandidate,
  checkDryRun,
  checkGroup,
  checkGroupDryRun,
  checkGroupPushed,
  checkPushed,
  checkUpToDate,
  firstToPromote,
  groupReportText,
  lastToRewrite,
  listsEveryOpenPullRequest,
  liveFromHere,
  liveNotes,
  parseInputs,
  pullRequestsFromRun,
  pullRequestsToWeigh,
  queueVerdict,
  readCliResult,
  readyToStart,
  rewrittenIn,
  reportText,
  reviewFromComment,
  startedByItself,
  waitsForAnother,
} from "./promote-migration-lib.mjs";

const API = process.env.GITHUB_API_URL ?? "https://api.github.com";
const REPOSITORY = process.env.GITHUB_REPOSITORY ?? "";
const OWNER = process.env.GITHUB_REPOSITORY_OWNER ?? "";

/** One GET on GitHub's REST API with the job's own token; `orNull` turns "not there" into null. */
async function get(path, orNull = false) {
  const response = await fetch(`${API}${path}`, {
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${process.env.GH_TOKEN ?? ""}`,
      "X-GitHub-Api-Version": "2022-11-28",
    },
  });
  if (orNull && response.status === 404) return null;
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

/**
 * The fingerprint of each file's contents at one exact commit, and the words
 * of the files asked for. A file that is not there is left out.
 */
async function contents(paths, sha) {
  const blobs = {};
  const text = {};
  await Promise.all(
    paths.map(async (path) => {
      const file = await get(`/repos/${REPOSITORY}/contents/${path}?ref=${sha}`, true);
      if (!file || file.type !== "file") return;
      blobs[path] = file.sha;
      if (file.encoding === "base64") text[path] = Buffer.from(file.content, "base64").toString("utf8");
    }),
  );
  return { blobs, text };
}

/** The migrations a pull request adds, with the path of each one's reverse. */
function migrationPaths(files) {
  const added = files.filter((file) => file.status === "added" && file.filename.startsWith("supabase/migrations/")).map((file) => file.filename);
  return added.flatMap((path) => [path, path.replace("supabase/migrations/", "supabase/reverse/")]);
}

/** Every migration on main with its words, from the checkout this file runs from, which is main's. */
function migrationsOnMain() {
  const folder = new URL("../supabase/migrations/", import.meta.url);
  const names = readdirSync(folder).filter((name) => name.endsWith(".sql"));
  return Object.fromEntries(names.map((name) => [name, readFileSync(new URL(name, folder), "utf8")]));
}

/** What checkGroup and liveFromHere need besides a carrier's own facts: each change's own pull request, and the files at each commit. */
async function groupFacts(known, pr, prs) {
  const sources = await Promise.all(
    prs.map(async (source) => {
      const [pull, comments, files] = await Promise.all([
        get(`/repos/${REPOSITORY}/pulls/${source}`),
        getAll(`/repos/${REPOSITORY}/issues/${source}/comments`),
        getAll(`/repos/${REPOSITORY}/pulls/${source}/files`),
      ]);
      return { pr: source, pull, comments, files };
    }),
  );
  const carried = migrationPaths(known.files);
  const everyPath = [...new Set([...carried, ...sources.flatMap((source) => migrationPaths(source.files))])];
  const here = await contents(everyPath, known.sha);
  // A file's reverse has the same name in another folder; only the migration
  // itself says what the change does.
  const sql = Object.fromEntries(
    Object.entries(here.text)
      .filter(([path]) => path.startsWith("supabase/migrations/"))
      .map(([path, words]) => [path.slice("supabase/migrations/".length), words]),
  );
  // Each change's own pull request must hold main's newest version of what it
  // rewrites, so those files are looked up there too.
  const onMain = migrationsOnMain();
  const last = lastToRewrite(onMain);
  const underneath = Object.values(sql)
    .flatMap(rewrittenIn)
    .flatMap((thing) => (last.has(thing) ? [`supabase/migrations/${last.get(thing)}`] : []));
  const sourcePaths = [...new Set([...everyPath, ...underneath])];
  const blobsAt = {};
  for (const { sha } of liveNotes(known.comments)) blobsAt[sha] ??= (await contents(carried, sha)).blobs;
  return {
    ...known,
    pr,
    blobs: here.blobs,
    sql,
    onMain,
    blobsAt,
    sources: await Promise.all(
      sources.map(async (source) => ({ ...source, blobs: (await contents(sourcePaths, source.pull.head.sha)).blobs })),
    ),
  };
}

/** The other open pull requests into main from this repository, with their files and the job's comments. */
async function otherOpenPullRequests(pr, repo) {
  const open = await getAll(`/repos/${REPOSITORY}/pulls?state=open&base=main`);
  return Promise.all(
    pullRequestsToWeigh(open, pr, repo.full_name).map(async (pull) => ({
      pr: pull.number,
      draft: pull.draft,
      carries: carriedPullRequests(pull.body).prs,
      files: await getAll(`/repos/${REPOSITORY}/pulls/${pull.number}/files`),
      comments: await getAll(`/repos/${REPOSITORY}/issues/${pull.number}/comments`),
    })),
  );
}

const byItself = startedByItself(process.env.GITHUB_EVENT_NAME ?? "");

/**
 * Decides what the job works on. Started by hand, it takes the inputs as
 * given (the check that follows refuses bad ones). Started by an event, it
 * names a pull request only when one is ready (readyToStart), and otherwise
 * ends quietly, writing nothing on any pull request.
 */
async function find() {
  if (!byItself) {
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
  } else if (listsEveryOpenPullRequest(name)) {
    const open = await getAll(`/repos/${REPOSITORY}/pulls?state=open&base=main`);
    candidates = open.map((pull) => ({ pr: pull.number, sha: pull.head.sha }));
  }

  const repo = await get(`/repos/${REPOSITORY}`);
  const ready = [];
  for (const candidate of candidates) {
    const known = await facts(candidate.pr, candidate.sha, repo);
    const verdict = readyToStart(known);
    if (verdict.ready) {
      verdict.reasons = waitsForAnother(
        { pr: candidate.pr, files: known.files, carries: carriedPullRequests(known.pull.body).prs },
        await otherOpenPullRequests(candidate.pr, repo),
      );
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
  const again = process.env.CHECK_STAGE === "again";
  const { decision, waits } = queueVerdict({
    byItself,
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
  if (decision === "stop") {
    setOutput("waited", "true");
    stop(waits);
  }
  if (decision === "skip") {
    console.log(`This run does nothing: ${waits.join(" ")}`);
    setOutput("skip", "true");
    setOutput("migration", "");
    return;
  }
  const { prs } = carriedPullRequests(known.pull.body);
  if (prs) {
    const group = await groupFacts(known, inputs.pr, prs);
    const { migrations, problems } = checkGroup(group);
    if (!migrations) stop(problems);
    console.log(`Pull request #${inputs.pr} at ${inputs.sha} may be promoted as a group: it carries ${migrations.join(", ")}.`);
    setOutput("group", "true");
    setOutput("migration", migrations.join(" "));
    setOutput("proven", liveFromHere(group).filter((name) => migrations.includes(name)).join(" "));
    return;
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

/** A list of migrations as the steps hand it on: file names with a space between them. */
const list = (line) => (line ?? "").split(" ").filter(Boolean);

function groupDryRun([dryRun, history, migrations, proven]) {
  const { left, problems } = checkGroupDryRun({
    dryRun: readFileSync(dryRun, "utf8"),
    history: readFileSync(history, "utf8"),
    migrations: list(migrations),
    proven: list(proven),
  });
  if (!left) stop(problems);
  setOutput("left", left.join(" "));
  const already = list(migrations).filter((name) => !left.includes(name));
  if (already.length > 0) console.log(`Live from this pull request already: ${already.join(", ")}.`);
  console.log(left.length === 0 ? "Nothing is left to push." : `The dry run lists exactly ${left.join(", ")}.`);
}

function groupPushed([pushed, history, migrations, left]) {
  const result = checkGroupPushed({
    pushed: readFileSync(pushed, "utf8"),
    history: readFileSync(history, "utf8"),
    migrations: list(migrations),
    left: list(left),
  });
  // Written before stopping, so the result on the pull request can name what
  // is live and what failed.
  setOutput("live", (result.live ?? []).join(" "));
  setOutput("failed", result.failed ?? "");
  verdict(result.problems, `Production's history lists ${list(migrations).join(", ")}.`);
}

async function report() {
  const pr = (process.env.INPUT_PR ?? "").trim();
  // A number the check refused has no pull request to write on.
  if (!/^[1-9]\d*$/.test(pr)) return;
  const live = list(process.env.LIVE);
  const run = {
    jobStatus: process.env.JOB_STATUS ?? "",
    pushOutcome: process.env.PUSH_OUTCOME ?? "",
    afterOutcome: process.env.AFTER_OUTCOME ?? "",
    dryRun: process.env.INPUT_DRY_RUN === "true",
    waited: process.env.WAITED === "true",
    sha: process.env.INPUT_SHA ?? "",
    runUrl: `${process.env.GITHUB_SERVER_URL}/${REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}`,
  };
  const failed = process.env.FAILED ?? "";
  const body =
    process.env.GROUP === "true"
      ? groupReportText({
          ...run,
          migrations: list(process.env.MIGRATION),
          // Neither named: the push never ran, or the history could not be read.
          live: live.length === 0 && failed === "" ? null : live,
          failed,
        })
      : reportText({ ...run, migration: process.env.MIGRATION ?? "" });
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
  } else if (command === "dry-run-group") groupDryRun(args);
  else if (command === "pushed-group") groupPushed(args);
  else if (command === "up-to-date") {
    verdict(checkUpToDate(read(args[0])), "A second dry run finds production up to date.");
  } else if (command === "report") await report();
  else stop([`Unknown step "${command}".`]);
} catch (error) {
  stop([error instanceof Error ? error.message : String(error)]);
}
