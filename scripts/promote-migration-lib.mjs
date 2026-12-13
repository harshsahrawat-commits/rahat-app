// scripts/promote-migration-lib.mjs
//
// The pure parts of the "Promote migration" job (.github/workflows/
// promote-migration.yml), which pushes one pull request's migration to
// production from GitHub's machines instead of the owner's Mac (the owner,
// 12 December 2026; docs/operations.md, "Promoting a migration"). Every check
// the job makes before it touches production lives here, so
// scripts/promote-migration.test.ts can prove each refusal without GitHub or a
// database. The entry point, scripts/promote-migration.mjs, does the I/O.

/** The two checks main's ruleset requires (.github/rulesets/main.json). */
export const REQUIRED_CHECKS = ["Quality gates", "RLS integration"];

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
 * @returns {string[]} what is wrong, empty when both are green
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
    else if (newest.conclusion !== "success") problems.push(`${name} is not green on this commit (${newest.conclusion}).`);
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
 * @param {{ jobStatus: string, pushOutcome: string, afterOutcome?: string, dryRun: boolean, migration: string, sha: string, runUrl: string }} run
 *   jobStatus is GitHub's job.status; pushOutcome and afterOutcome are the
 *   outcomes of the push step and of the check after it ("success",
 *   "failure", "cancelled" or "skipped", or "" when it never started).
 * @returns {string}
 */
export function reportText({ jobStatus, pushOutcome, afterOutcome = "", dryRun, migration, sha, runUrl }) {
  const pushStarted = pushOutcome === "success" || pushOutcome === "failure" || pushOutcome === "cancelled";
  if (jobStatus === "success" && dryRun) {
    return `Promote migration, dry run only: production would receive exactly \`${migration}\` from ${sha}. Nothing was pushed.\n\nRun: ${runUrl}`;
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
  return `Promote migration stopped before touching production. The reasons are in the run.\n\nRun: ${runUrl}`;
}
