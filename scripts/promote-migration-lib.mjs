// scripts/promote-migration-lib.mjs
//
// The pure parts of the "Promote migration" job (.github/workflows/
// promote-migration.yml), which pushes one pull request's migration to
// production from GitHub's machines instead of the owner's Mac (the owner,
// 12 December 2026; docs/operations.md, "Promoting a migration"). Every check
// the job makes before it touches production lives here, so
// scripts/promote-migration.test.ts can prove each refusal without GitHub or a
// database. The entry point, scripts/promote-migration.mjs, does the I/O.

/**
 * The checks main's ruleset requires (.github/rulesets/main.json). "User journeys"
 * joined after its trial week (the owner, 9 December 2026, answer 1b): a migration
 * pushed while a journey is red could not be merged.
 */
export const REQUIRED_CHECKS = ["Quality gates", "RLS integration", "User journeys"];

/** GitHub Actions' app id: the required checks must come from it (main.json's integration_id). */
export const ACTIONS_APP_ID = 15368;

/** The second lines that mark a review as read by someone who did not build the change. */
const INDEPENDENT_REVIEWERS = ["By the reviewer thread.", "By a second session."];

const SHA = /^[0-9a-f]{40}$/;
const MIGRATION = /^supabase\/migrations\/(\d{14}_[a-z0-9_]+\.sql)$/;
const CARRIED = /^Carried over from the clean review of ([0-9a-f]{40}):/;
/** A clean review's line: "No findings." alone, or followed by a note on the same line. */
const NO_FINDINGS = /^(\*\*)?No findings\.(\*\*)?(\s|$)/;

/**
 * Reads the job's inputs. A run with no pull request is a connection check:
 * it may only list what main would push, never push.
 *
 * @param {{ pr?: string, sha?: string, dryRun?: string }} raw
 * @returns {{ pr: number | null, sha: string | null, dryRun: boolean, problems: string[] }}
 */
export function parseInputs(raw) {
  const problems = [];
  const prText = (raw.pr ?? "").trim();
  const shaText = (raw.sha ?? "").trim();
  const dryRun = (raw.dryRun ?? "").trim() === "true";
  let pr = null;
  let sha = null;
  if (prText !== "") {
    if (/^[1-9]\d*$/.test(prText)) pr = Number(prText);
    else problems.push(`The pull request number "${prText}" is not a number.`);
  }
  if (shaText !== "") {
    if (SHA.test(shaText)) sha = shaText;
    else problems.push("The commit must be the pull request's full 40-character head commit.");
  }
  if (prText === "" && shaText !== "") problems.push("A commit was named without its pull request.");
  if (prText !== "" && shaText === "") problems.push("The pull request's head commit must be named too.");
  if (prText === "" && !dryRun) problems.push("A push needs a pull request and its head commit; only a dry run may name neither.");
  return { pr, sha, dryRun, problems };
}

/**
 * The newest run of each required check on the commit, from GitHub Actions only.
 *
 * @param {Array<{ id: number, name: string, status: string, conclusion: string | null, app?: { id?: number } | null }>} checkRuns
 * @returns {string[]} what is wrong, empty when every one is green
 */
export function checkRequiredChecks(checkRuns) {
  const problems = [];
  for (const name of REQUIRED_CHECKS) {
    const runs = checkRuns
      .filter((run) => run.name === name && run.app?.id === ACTIONS_APP_ID)
      .sort((a, b) => b.id - a.id);
    const newest = runs[0];
    if (!newest) problems.push(`${name} has not run on this commit.`);
    else if (newest.status !== "completed") problems.push(`${name} is still running on this commit.`);
    else if (newest.conclusion === "success") continue;
    // User journeys is skipped exactly when the pull request was last pushed
    // while the repository was private (the Mac cannot walk the journeys), and
    // main's ruleset counts that skip as passed. Judging it the same way keeps
    // the job from waiting, silently, for a run that will never come.
    else if (name === "User journeys" && newest.conclusion === "skipped") continue;
    else problems.push(`${name} is not green on this commit (${newest.conclusion}).`);
  }
  return problems;
}

/**
 * Finds the clean review that lets this commit be promoted, as
 * docs/code-review.md defines one: a comment from the owner's account whose
 * first line is "Claude review of <sha>", written by the reviewer thread or a
 * second session, with the line "No findings.". A carried-over review counts
 * when the review it carries is itself clean (followed down the chain).
 * Anyone can comment on a public pull request, so a comment from any other
 * account is ignored.
 *
 * @param {Array<{ body?: string | null, user?: { login?: string, type?: string } | null }>} comments
 * @param {string} sha
 * @param {string} owner
 * @returns {{ ok: boolean, problems: string[], chain: string[] }}
 */
export function findCleanReview(comments, sha, owner) {
  const reviews = new Map();
  for (const comment of comments) {
    if (comment.user?.login !== owner || comment.user?.type !== "User") continue;
    const lines = (comment.body ?? "").split(/\r?\n/).map((line) => line.trim());
    const match = /^Claude review of ([0-9a-f]{40})$/.exec(lines[0] ?? "");
    if (!match) continue;
    const list = reviews.get(match[1]) ?? [];
    list.push(lines);
    reviews.set(match[1], list);
  }

  const chain = [];
  let current = sha;
  for (let step = 0; step < 50; step += 1) {
    chain.push(current);
    const list = reviews.get(current) ?? [];
    if (list.length === 0) {
      return {
        ok: false,
        chain,
        problems: [
          current === sha
            ? `No review of ${sha} from the reviewer thread was found.`
            : `The review carried over to ${sha} names ${current}, which has no review.`,
        ],
      };
    }
    const withFindings = list.filter((lines) => !lines.some((line) => NO_FINDINGS.test(line)));
    if (withFindings.length > 0) {
      return { ok: false, chain, problems: [`The review of ${current} has findings; it is not clean.`] };
    }
    const independent = list.find((lines) => INDEPENDENT_REVIEWERS.includes(lines[1] ?? ""));
    if (independent) return { ok: true, chain, problems: [] };
    const carried = list.map((lines) => CARRIED.exec(lines[1] ?? "")).find(Boolean);
    if (!carried) {
      return {
        ok: false,
        chain,
        problems: [`The review of ${current} was not written by the reviewer thread or a second session.`],
      };
    }
    if (chain.includes(carried[1])) {
      return { ok: false, chain, problems: [`The carried-over reviews of ${sha} go round in a circle.`] };
    }
    current = carried[1];
  }
  return { ok: false, chain, problems: [`The carried-over reviews of ${sha} are too long a chain to follow.`] };
}

/**
 * The one migration the pull request adds, with its reverse beside it. A
 * finalized migration is never edited (CLAUDE.md, "Database"), so any other
 * change under supabase/migrations/ stops the job.
 *
 * @param {Array<{ filename: string, status: string, previous_filename?: string }>} files
 * @returns {{ migration: string | null, problems: string[] }}
 */
export function pickMigration(files) {
  const problems = [];
  const added = [];
  for (const file of files) {
    const touched = [file.filename, file.previous_filename].filter(Boolean);
    if (!touched.some((name) => name.startsWith("supabase/migrations/"))) continue;
    const match = MIGRATION.exec(file.filename);
    if (file.status === "added" && match) added.push(match[1]);
    else problems.push(`The pull request ${file.status === "added" ? "adds" : "changes"} ${file.previous_filename ?? file.filename}, which is not a new migration.`);
  }
  if (added.length === 0) problems.push("The pull request adds no migration.");
  if (added.length > 1) problems.push(`The pull request adds ${added.length} migrations (${added.join(", ")}); one at a time.`);
  const migration = added.length === 1 ? added[0] : null;
  if (migration) {
    const reverse = `supabase/reverse/${migration}`;
    if (!files.some((file) => file.filename === reverse && file.status === "added")) {
      problems.push(`The pull request has no reverse for ${migration} (${reverse}).`);
    }
  }
  return { migration: problems.length === 0 ? migration : null, problems };
}

/**
 * Everything the job checks about the pull request before it touches
 * production. Each input is GitHub's own answer, fetched by
 * scripts/promote-migration.mjs.
 *
 * @param {{
 *   sha: string,
 *   owner: string,
 *   repo: { private: boolean, full_name: string },
 *   pull: { state: string, head: { sha: string, repo?: { full_name?: string } | null }, base: { ref: string } },
 *   compare: { behind_by: number },
 *   checkRuns: Parameters<typeof checkRequiredChecks>[0],
 *   comments: Parameters<typeof findCleanReview>[0],
 *   files: Parameters<typeof pickMigration>[0],
 * }} facts
 * @returns {{ migration: string | null, problems: string[] }}
 */
export function checkCandidate(facts) {
  const problems = [];
  if (facts.repo.private) problems.push("The repository is private; the job runs only while it is public.");
  if (facts.pull.state !== "open") problems.push(`The pull request is ${facts.pull.state}, not open.`);
  if (facts.pull.base.ref !== "main") problems.push(`The pull request goes into ${facts.pull.base.ref}, not main.`);
  if (facts.pull.head.repo?.full_name !== facts.repo.full_name) problems.push("The pull request comes from another repository.");
  if (facts.pull.head.sha !== facts.sha) {
    problems.push(`The pull request's head is ${facts.pull.head.sha}, not ${facts.sha}.`);
  }
  if (facts.compare.behind_by !== 0) {
    problems.push(`The pull request is ${facts.compare.behind_by} commit(s) behind main; update it and let the checks run again.`);
  }
  problems.push(...checkRequiredChecks(facts.checkRuns));
  problems.push(...findCleanReview(facts.comments, facts.sha, facts.owner).problems);
  const picked = pickMigration(facts.files);
  problems.push(...picked.problems);
  return { migration: problems.length === 0 ? picked.migration : null, problems };
}

// ---------------------------------------------------------------------------
// Starting by itself (the owner, 16 December 2026: "Why are you still
// requiring me to push these database changes by sending the go command?").
// A Claude thread's own safety check will not start a production push without
// the owner's line in that thread, so GitHub starts the job on the events that
// make a pull request ready: the reviewer's clean review, CI finishing green,
// or the repository turning public in the morning. Nothing here can push: it
// only decides whether to hand the pull request to the job, which then runs
// every check above again before it touches production.

/** The account GitHub Actions' own token writes as, which writes the job's results. */
export const ACTIONS_BOT = "github-actions[bot]";

/**
 * The pull request and commit a newly posted review names, when it is a
 * review comment from the owner's account on a pull request. Anything else
 * (a comment on an issue, by someone else, or of another kind) names nothing.
 *
 * @param {{ action?: string, issue?: { number?: number, pull_request?: object | null }, comment?: { body?: string | null, user?: { login?: string, type?: string } | null } }} event
 * @param {string} owner
 * @returns {{ pr: number, sha: string } | null}
 */
export function reviewFromComment(event, owner) {
  if (event.action !== "created" || !event.issue?.pull_request) return null;
  const user = event.comment?.user;
  if (user?.login !== owner || user?.type !== "User") return null;
  const first = (event.comment?.body ?? "").split(/\r?\n/)[0].trim();
  const match = /^Claude review of ([0-9a-f]{40})$/.exec(first);
  if (!match || !Number.isInteger(event.issue.number)) return null;
  return { pr: event.issue.number, sha: match[1] };
}

/**
 * The commit and pull requests a finished CI run speaks for: only a green run
 * started by a pull request counts. GitHub leaves the list of pull requests
 * empty for one from another repository, and sometimes for its own, so an
 * empty list means "look the commit up".
 *
 * @param {{ workflow_run?: { event?: string, conclusion?: string | null, head_sha?: string, pull_requests?: Array<{ number: number, base?: { ref?: string } }> } }} event
 * @returns {{ sha: string, prs: number[] } | null}
 */
export function pullRequestsFromRun(event) {
  const run = event.workflow_run;
  if (!run || run.event !== "pull_request" || run.conclusion !== "success") return null;
  if (!SHA.test(run.head_sha ?? "")) return null;
  const prs = (run.pull_requests ?? []).filter((pull) => pull.base?.ref === "main").map((pull) => pull.number);
  return { sha: /** @type {string} */ (run.head_sha), prs };
}

/**
 * True when the job has already tried this commit: it wrote a result on the
 * pull request naming it, other than a dry run's (passed or stopped) or a
 * run that stood aside for another migration. The job starts by itself
 * once for each head commit; a new commit gets a new try, and a thread or the
 * owner can always start it by hand.
 *
 * @param {Array<{ body?: string | null, user?: { login?: string } | null }>} comments
 * @param {string} sha
 * @returns {boolean}
 */
export function alreadyTried(comments, sha) {
  return comments.some((comment) => {
    const body = comment.body ?? "";
    return (
      comment.user?.login === ACTIONS_BOT &&
      body.startsWith("Promote migration") &&
      !body.startsWith("Promote migration, dry run only") &&
      !body.startsWith("Promote migration stood aside") &&
      body.includes(sha)
    );
  });
}

/** The migrations a pull request adds, by file name, in order. */
function addedMigrations(files) {
  return files
    .filter((file) => file.status === "added")
    .map((file) => MIGRATION.exec(file.filename))
    .filter(Boolean)
    .map((match) => /** @type {RegExpExecArray} */ (match)[1])
    .sort();
}

/**
 * True when the job's comments say a push started on this pull request: its
 * migration went live, or the push failed part way. A result that stopped or
 * stood aside before touching production, or a dry run's, does not count.
 *
 * @param {Array<{ body?: string | null, user?: { login?: string } | null }>} comments
 * @returns {boolean}
 */
export function pushStarted(comments) {
  return comments.some((comment) => {
    const body = comment.body ?? "";
    return (
      comment.user?.login === ACTIONS_BOT &&
      ["Promote migration: `", "Promote migration pushed", "Promote migration failed during"].some((start) => body.startsWith(start))
    );
  });
}

/**
 * Why a ready pull request must still wait for another open one, so that one
 * migration is in flight at a time and they reach production in the order of
 * their timestamps (the Supabase CLI refuses one older than production's
 * newest). It waits while another open pull request's migration was pushed and
 * has not merged yet, and while another open pull request, not a draft, adds a
 * migration that comes before its own. A thread lets it go ahead by merging
 * the other, or by making the other a draft when it is set aside.
 *
 * @param {{ pr: number, files: Array<{ filename: string, status: string }> }} candidate
 * @param {Array<{ pr: number, draft?: boolean, files: Array<{ filename: string, status: string }>, comments: Parameters<typeof pushStarted>[0] }>} others the other open pull requests into main from this repository
 * @returns {string[]}
 */
export function waitsForAnother(candidate, others) {
  const reasons = [];
  const own = addedMigrations(candidate.files)[0];
  for (const other of others) {
    if (other.pr === candidate.pr) continue;
    if (pushStarted(other.comments)) {
      reasons.push(`Pull request #${other.pr}'s migration was pushed and it has not merged yet; one migration at a time.`);
      continue;
    }
    if (other.draft || !own) continue;
    const earlier = addedMigrations(other.files).find((name) => name < own);
    if (earlier) {
      reasons.push(`Pull request #${other.pr} adds ${earlier}, which comes first; merge it, or make it a draft to let this one go ahead.`);
    }
  }
  return reasons;
}

/** True when an event started the run, not a person or a thread by hand. */
export function startedByItself(eventName) {
  return eventName !== "workflow_dispatch";
}

/**
 * The open pull requests that can hold a migration back: those into main
 * from this repository, other than the one being promoted. A pull request
 * from someone else's copy never counts, so a stranger cannot stop the queue
 * by opening one with an early-named migration.
 *
 * @param {Array<{ number: number, draft?: boolean, base?: { ref?: string }, head?: { repo?: { full_name?: string } | null } }>} open
 * @param {number} pr
 * @param {string} fullName this repository, owner/name
 * @returns {Array<{ number: number, draft: boolean }>}
 */
export function pullRequestsToWeigh(open, pr, fullName) {
  return open
    .filter((pull) => pull.number !== pr && pull.base?.ref === "main" && pull.head?.repo?.full_name === fullName)
    .map((pull) => ({ number: pull.number, draft: pull.draft === true }));
}

/**
 * What the push job does with a run after looking again: go on, do nothing
 * and write nothing (skip), or, just before the push, stop and say it stood
 * aside (stop). A run started by hand always goes on to the full checks.
 *
 * @param {{ byItself: boolean, again: boolean, waits: string[] }} state
 * @returns {"go" | "skip" | "stop"}
 */
export function queueDecision({ byItself, again, waits }) {
  if (!byItself || waits.length === 0) return "go";
  return again ? "stop" : "skip";
}

/**
 * The whole look a run takes after waiting in the queue: a run an event
 * started asks every reason to wait (waitsInQueue), and the answer decides
 * what it does (queueDecision). A run started by hand asks none, since the
 * thread that started it chose this commit. Kept in one function, with tests,
 * so the job cannot act on the answer without asking the question.
 *
 * @param {{ byItself: boolean } & Parameters<typeof waitsInQueue>[0]} queued
 * @returns {{ decision: "go" | "skip" | "stop", waits: string[] }}
 */
export function queueVerdict(queued) {
  const waits = queued.byItself ? waitsInQueue(queued) : [];
  return { decision: queueDecision({ byItself: queued.byItself, again: queued.again, waits }), waits };
}

/**
 * Whether an event names no pull request of its own, so the job looks at
 * every open one: the repository turning public in the morning, and the
 * timer every 20 minutes, which catches a pull request made a draft, closed,
 * reopened or marked ready.
 *
 * @param {string} eventName
 * @returns {boolean}
 */
export function listsEveryOpenPullRequest(eventName) {
  return eventName === "public" || eventName === "schedule";
}

/**
 * Why a run that an event started, and that waited in the queue, must not go
 * on now: the job already tried this commit, the pull request became a
 * draft, or another migration was pushed or comes first. The check just
 * before the push (again) skips the first reason, since this run's own result
 * is not written yet.
 *
 * @param {{ again: boolean, pr: number, sha: string, pull: { draft?: boolean }, comments: Parameters<typeof alreadyTried>[0], files: Array<{ filename: string, status: string }>, others: Parameters<typeof waitsForAnother>[1] }} queued
 * @returns {string[]}
 */
export function waitsInQueue(queued) {
  if (!queued.again && alreadyTried(queued.comments, queued.sha)) {
    return [`The job already ran for pull request #${queued.pr} at ${queued.sha}.`];
  }
  return [
    ...(queued.pull.draft ? [`Pull request #${queued.pr} became a draft; a draft is never promoted by itself.`] : []),
    ...waitsForAnother({ pr: queued.pr, files: queued.files }, queued.others),
  ];
}

/**
 * Whether a pull request is ready for the job to start by itself: everything
 * checkCandidate asks about the pull request, its checks and its review, and
 * it is not a draft, it touches supabase/migrations/ and the job has not tried
 * this commit yet. A pull request that is not ready yet is left alone, with
 * nothing written on it: the event that makes it ready starts the job then.
 * One that is ready but whose migration files are wrong (two migrations, no
 * reverse) is handed over, so the job stops on it loudly instead of waiting
 * in silence.
 *
 * @param {Parameters<typeof checkCandidate>[0] & { pull: { draft?: boolean } }} facts
 * @returns {{ ready: boolean, reasons: string[] }}
 */
export function readyToStart(facts) {
  const reasons = [];
  if (!facts.files.some((file) => [file.filename, file.previous_filename].some((name) => name?.startsWith("supabase/migrations/")))) {
    return { ready: false, reasons: ["It changes no migration."] };
  }
  if (facts.pull.draft) reasons.push("It is a draft; a draft is never promoted by itself.");
  const { problems } = checkCandidate(facts);
  const fileProblems = new Set(pickMigration(facts.files).problems);
  reasons.push(...problems.filter((problem) => !fileProblems.has(problem)));
  if (alreadyTried(facts.comments, facts.sha)) {
    reasons.push(`The job already ran for ${facts.sha}; start it by hand to try that commit again.`);
  }
  return { ready: reasons.length === 0, reasons };
}

/**
 * Of the pull requests ready at once (the morning scan can find several), the
 * one whose migration comes first, so they reach production in the order of
 * their timestamps. The others follow: each must be brought up to date with
 * main after this one merges, and its checks finishing starts the job again.
 *
 * @param {Array<{ pr: number, sha: string, files: Array<{ filename: string, status: string }> }>} ready
 * @returns {{ pr: number, sha: string } | null}
 */
export function firstToPromote(ready) {
  const named = ready.map((candidate) => ({ candidate, first: addedMigrations(candidate.files)[0] ?? "" }));
  named.sort((a, b) => (a.first < b.first ? -1 : a.first > b.first ? 1 : a.candidate.pr - b.candidate.pr));
  return named.length > 0 ? { pr: named[0].candidate.pr, sha: named[0].candidate.sha } : null;
}

/**
 * Reads the Supabase CLI's answer (`--output-format json`, CLI 2.122.1).
 *
 * @param {string} text
 * @returns {{ result: { upToDate?: boolean, dryRun?: boolean, migrations?: string[], seeds?: string[], roles?: string[] } | null, problems: string[] }}
 */
export function readCliResult(text) {
  try {
    const result = JSON.parse(text.trim());
    if (result && typeof result === "object" && result._tag === "Error") {
      return { result: null, problems: [`The Supabase CLI stopped: ${result.error?.message ?? "no reason given"}`] };
    }
    if (!result || typeof result !== "object" || !Array.isArray(result.migrations)) {
      return { result: null, problems: ["The Supabase CLI gave an answer the job cannot read."] };
    }
    return { result, problems: [] };
  } catch {
    return { result: null, problems: ["The Supabase CLI gave an answer the job cannot read."] };
  }
}

/** True when the two lists hold the same names in the same order. */
function sameList(a, b) {
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

/**
 * The dry run must list exactly this pull request's migration, with no seeds
 * and no roles; anything else means production's history and the repository
 * disagree.
 *
 * @param {string} text the CLI's JSON answer
 * @param {string} migration
 * @returns {string[]}
 */
export function checkDryRun(text, migration) {
  const { result, problems } = readCliResult(text);
  if (!result) return problems;
  if (result.dryRun !== true) return ["The dry run was not a dry run."];
  if (!sameList(result.migrations, [migration])) {
    const listed = result.migrations.length === 0 ? "nothing" : result.migrations.join(", ");
    return [`The dry run lists ${listed}, not only ${migration}.`];
  }
  if ((result.seeds ?? []).length > 0 || (result.roles ?? []).length > 0) {
    return ["The dry run would also load seeds or roles."];
  }
  return [];
}

/**
 * The push must report exactly this migration applied.
 *
 * @param {string} text
 * @param {string} migration
 * @returns {string[]}
 */
export function checkPushed(text, migration) {
  const { result, problems } = readCliResult(text);
  if (!result) return problems;
  if (result.dryRun !== false || !sameList(result.migrations, [migration])) {
    return [`The push did not report ${migration} applied.`];
  }
  return [];
}

/**
 * After the push, a second dry run must find production up to date: the
 * migration is then in production's history under its own name.
 *
 * @param {string} text
 * @returns {string[]}
 */
export function checkUpToDate(text) {
  const { result, problems } = readCliResult(text);
  if (!result) return problems;
  if (result.upToDate !== true || result.migrations.length > 0) {
    return ["After the push, production is still not up to date."];
  }
  return [];
}

/**
 * The comment the job writes on the pull request when it ends, so the thread
 * and the owner read the result where the change lives.
 *
 * @param {{ jobStatus: string, pushOutcome: string, afterOutcome?: string, dryRun: boolean, waited?: boolean, migration: string, sha: string, runUrl: string }} run
 *   jobStatus is GitHub's job.status; pushOutcome and afterOutcome are the
 *   outcomes of the push step and of the check after it ("success",
 *   "failure", "cancelled" or "skipped", or "" when it never started).
 * @returns {string}
 */
export function reportText({ jobStatus, pushOutcome, afterOutcome = "", dryRun, waited = false, migration, sha, runUrl }) {
  const pushStarted = pushOutcome === "success" || pushOutcome === "failure" || pushOutcome === "cancelled";
  if (jobStatus === "success" && dryRun) {
    return `Promote migration, dry run only: production would receive exactly \`${migration}\` from ${sha}. Nothing was pushed.\n\nRun: ${runUrl}`;
  }
  if (dryRun) {
    return `Promote migration, dry run only, stopped at ${sha}. Nothing was pushed; the reasons are in the run.\n\nRun: ${runUrl}`;
  }
  if (waited && !pushStarted) {
    return `Promote migration stood aside before touching production, at ${sha}: another pull request's migration goes first, or this one became a draft. It starts again by itself on the next event.\n\nRun: ${runUrl}`;
  }
  if (jobStatus === "success" && pushOutcome === "success") {
    return `Promote migration: \`${migration}\` is live in production from ${sha}. A second dry run found production up to date, and app.userahat.com/api/health answered 200.\n\nRun: ${runUrl}`;
  }
  if (pushOutcome === "success" && afterOutcome !== "success") {
    return `Promote migration pushed \`${migration}\` from ${sha}, and the CLI reported it applied, but the check after the push did not pass (a second dry run, or app.userahat.com/api/health). Read the run before anything else, and attempt no repair alone (CLAUDE.md, "How a change moves").\n\nRun: ${runUrl}`;
  }
  if (pushStarted) {
    return `Promote migration failed during or after the push${migration ? ` of \`${migration}\`` : ""} from ${sha}. Production may hold part of it: read the run before anything else, and attempt no repair alone (CLAUDE.md, "How a change moves").\n\nRun: ${runUrl}`;
  }
  return `Promote migration stopped before touching production${sha ? `, at ${sha}` : ""}. The reasons are in the run.\n\nRun: ${runUrl}`;
}
