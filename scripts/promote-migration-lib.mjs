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

/** Where a migration and its reverse live, by the migration's file name. */
const migrationPath = (/** @type {string} */ name) => `supabase/migrations/${name}`;
const reversePath = (/** @type {string} */ name) => `supabase/reverse/${name}`;

/** True when the pull request adds this migration's reverse. */
function addsReverse(files, migration) {
  return files.some((file) => file.filename === reversePath(migration) && file.status === "added");
}

/**
 * The migrations a pull request adds, in the order GitHub lists them, and
 * what else it does under supabase/migrations/, which is never allowed.
 *
 * @param {Array<{ filename: string, status: string, previous_filename?: string }>} files
 * @returns {{ added: string[], problems: string[] }}
 */
function readMigrationFiles(files) {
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
  return { added, problems };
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
  const { added, problems } = readMigrationFiles(files);
  if (added.length > 1) problems.push(`The pull request adds ${added.length} migrations (${added.join(", ")}); one at a time.`);
  const migration = added.length === 1 ? added[0] : null;
  if (migration) {
    if (!addsReverse(files, migration)) {
      problems.push(`The pull request has no reverse for ${migration} (${reversePath(migration)}).`);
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
  const problems = candidateProblems(facts);
  const picked = pickMigration(facts.files);
  problems.push(...picked.problems);
  return { migration: problems.length === 0 ? picked.migration : null, problems };
}

/**
 * What is wrong with the pull request itself, whatever migrations it holds:
 * a single change and a group's carrier must pass the same checks.
 *
 * @param {Parameters<typeof checkCandidate>[0]} facts
 * @returns {string[]}
 */
function candidateProblems(facts) {
  const problems = [];
  if (facts.repo.private) problems.push("The repository is private; the job runs only while it is public.");
  problems.push(...wrongPlace(facts.pull, facts.repo.full_name).map((what) => `The pull request ${what}`));
  if (facts.pull.head.sha !== facts.sha) {
    problems.push(`The pull request's head is ${facts.pull.head.sha}, not ${facts.sha}.`);
  }
  if (facts.compare.behind_by !== 0) {
    problems.push(`The pull request is ${facts.compare.behind_by} commit(s) behind main; update it and let the checks run again.`);
  }
  problems.push(...checkRequiredChecks(facts.checkRuns));
  problems.push(...findCleanReview(facts.comments, facts.sha, facts.owner).problems);
  return problems;
}

/** What is wrong with where a pull request stands, as the end of a sentence that names it. */
function wrongPlace(pull, fullName) {
  const wrong = [];
  if (pull.state !== "open") wrong.push(`is ${pull.state}, not open.`);
  if (pull.base.ref !== "main") wrong.push(`goes into ${pull.base.ref}, not main.`);
  if (pull.head.repo?.full_name !== fullName) wrong.push("comes from another repository.");
  return wrong;
}

// ---------------------------------------------------------------------------
// Groups (26 December 2026: the owner asked for a faster way "without breaking
// anything in the database or sacrificing on quality"). One pull request, the
// carrier, takes up to five database changes live in one run. Each change
// keeps its own pull request, its own clean review and its own tested reverse;
// the carrier holds copies of their files, is tested and read as a whole, and
// names them in one line of its description:
//
//   Carries database changes: #1620, #1569, #1603
//
// A pull request without that line goes the one-at-a-time way above.

/** The most changes one group carries, so a failure stays small enough to understand. */
export const MAX_GROUP = 5;

/**
 * The pull requests a carrier names, or null when the description has no such
 * line and the pull request goes the one-at-a-time way. A line that cannot be
 * read is a problem, never a guess.
 *
 * @param {string | null | undefined} body
 * @returns {{ prs: number[] | null, problems: string[] }}
 */
export function carriedPullRequests(body) {
  const lines = (body ?? "")
    .split(/\r?\n/)
    .map((line) => /^Carries database changes:(.*)$/.exec(line.trim()))
    .filter(Boolean)
    .map((match) => /** @type {RegExpExecArray} */ (match)[1].trim());
  if (lines.length === 0) return { prs: null, problems: [] };
  if (lines.length > 1) return { prs: [], problems: ['The description has more than one "Carries database changes:" line.'] };
  if (!/^#[1-9]\d*(\s*,\s*#[1-9]\d*)*\.?$/.test(lines[0])) {
    return { prs: [], problems: ['The "Carries database changes:" line must name pull requests only, such as "#1620, #1569".'] };
  }
  const prs = [...lines[0].matchAll(/#(\d+)/g)].map((match) => Number(match[1]));
  if (new Set(prs).size !== prs.length) {
    return { prs: [], problems: ['The "Carries database changes:" line names a pull request twice.'] };
  }
  return { prs, problems: [] };
}

/** One name in SQL, quoted or not, with or without its schema. */
const NAME = String.raw`(?:"[^"]+"|[\w$]+)`;
const QUALIFIED = String.raw`(?:${NAME}\s*\.\s*)?${NAME}`;

/**
 * SQL without its comments, read once from start to end, because each kind of
 * text can hold the marks of another: `/rest/v1/rpc/*` in a line comment
 * opens no block, and a cron schedule's `*` + `/5` in quotes closes none. The
 * inside of a $$ body is read the same way, by itself, so an odd quote in one
 * cannot swallow what follows it. A semicolon in quotes becomes a space, since
 * it ends no statement.
 *
 * @param {string} sql
 * @returns {string}
 */
export function withoutComments(sql) {
  let out = "";
  let at = 0;
  while (at < sql.length) {
    const rest = sql.slice(at, at + 2);
    if (rest === "--") {
      const end = sql.indexOf("\n", at);
      at = end < 0 ? sql.length : end;
      continue;
    }
    if (rest === "/*") {
      // Postgres lets block comments hold block comments.
      let depth = 0;
      do {
        const two = sql.slice(at, at + 2);
        if (two === "/*") depth += 1;
        if (two === "*/") depth -= 1;
        at += two === "/*" || two === "*/" ? 2 : 1;
      } while (depth > 0 && at < sql.length);
      out += " ";
      continue;
    }
    const quote = sql[at];
    if (quote === "'" || quote === '"') {
      const escapes = quote === "'" && /(^|[^\w$])e$/i.test(sql.slice(Math.max(0, at - 2), at));
      let end = at + 1;
      while (end < sql.length && sql[end] !== quote) end += escapes && sql[end] === "\\" ? 2 : 1;
      out += sql.slice(at, end + 1).replace(/;/g, " ");
      at = end + 1;
      continue;
    }
    const tag = quote === "$" && !/[\w$]/.test(sql[at - 1] ?? "") ? /^\$(?:[A-Za-z_]\w*)?\$/.exec(sql.slice(at, at + 70))?.[0] : undefined;
    const close = tag ? sql.indexOf(tag, at + tag.length) : -1;
    if (tag && close >= 0) {
      out += tag + withoutComments(sql.slice(at + tag.length, close)) + tag;
      at = close + tag.length;
      continue;
    }
    out += quote;
    at += 1;
  }
  return out;
}

const plain = (/** @type {string} */ name) => name.replace(/"/g, "").replace(/\s*\.\s*/g, ".").toLowerCase();
const qualified = (/** @type {string} */ name) => (plain(name).includes(".") ? plain(name) : `public.${plain(name)}`);

/** How rewrittenIn names a timed job. */
const TIMED_JOB = "timed job ";

/**
 * What a migration makes, replaces or drops as a whole by name: functions,
 * views, policies, triggers, named constraints and timed jobs (pg_cron's:
 * setting a job of the same name again replaces its time and its command).
 * Two changes that name the same one do not simply add up: the later one's
 * words replace the earlier one's. Names are compared without their case, and
 * a function without its arguments, so a doubtful pair counts as the same.
 *
 * @param {string} sql
 * @returns {string[]}
 */
export function rewrittenIn(sql) {
  const text = withoutComments(sql);
  const found = new Set();
  const whole = new RegExp(
    String.raw`\b(?:create|alter|drop)\s+(?:or\s+replace\s+)?(?:recursive\s+)?(?:materialized\s+)?(function|procedure|view)\s+(?:if\s+(?:not\s+)?exists\s+)?(${QUALIFIED})`,
    "gi",
  );
  for (const [, kind, name] of text.matchAll(whole)) found.add(`${kind.toLowerCase()} ${qualified(name)}`);
  const onTable = new RegExp(
    String.raw`\b(?:create|alter|drop)\s+(?:or\s+replace\s+)?(?:constraint\s+)?(policy|trigger)\s+(?:if\s+exists\s+)?(${NAME})\s[^;]*?\bon\s+(${QUALIFIED})`,
    "gi",
  );
  for (const [, kind, name, table] of text.matchAll(onTable)) found.add(`${kind.toLowerCase()} ${plain(name)} on ${qualified(table)}`);
  const tables = new RegExp(String.raw`\balter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?(${QUALIFIED})([^;]*)`, "gi");
  const constraints = new RegExp(String.raw`\b(?:add|drop)\s+constraint\s+(?:if\s+exists\s+)?(${NAME})`, "gi");
  for (const [, table, rest] of text.matchAll(tables)) {
    for (const [, name] of rest.matchAll(constraints)) found.add(`constraint ${plain(name)} on ${qualified(table)}`);
  }
  // A job is named where it is set or stopped, or looked up by its name first.
  const jobs = /\bcron\s*\.\s*(?:schedule|schedule_in_database|unschedule)\s*\(\s*(?:job_name\s*(?:=>|:=)\s*)?'+([^']+)'|\bjobname\s*=\s*'+([^']+)'/gi;
  for (const [, set, lookedUp] of text.matchAll(jobs)) found.add(`${TIMED_JOB}${(set ?? lookedUp).toLowerCase()}`);
  return [...found].sort();
}

/**
 * The newest of these migrations to rewrite each thing.
 *
 * @param {Record<string, string>} sql migrations' words by file name
 * @returns {Map<string, string>}
 */
export function lastToRewrite(sql) {
  const last = new Map();
  for (const name of Object.keys(sql).sort()) for (const thing of rewrittenIn(sql[name])) last.set(thing, name);
  return last;
}

/**
 * The words of each function a migration writes, by the function's name: its
 * arguments, its settings (security definer, search_path) and its body,
 * comments left out. The last one counts where a file writes the same name
 * twice.
 *
 * @param {string} sql
 * @returns {Map<string, Map<string, number>>}
 */
function functionWords(sql) {
  const text = withoutComments(sql);
  const found = new Map();
  const start = new RegExp(String.raw`\bcreate\s+(?:or\s+replace\s+)?(?:function|procedure)\s+(${QUALIFIED})\s*\(`, "gi");
  for (let match = start.exec(text); match; match = start.exec(text)) {
    const from = start.lastIndex;
    // The statement ends at its semicolon; the ones inside a $$ body or a
    // "begin atomic ... end" body do not count.
    const parts = /;|\$\w*\$|\bbegin\s+atomic\b/gi;
    parts.lastIndex = from;
    let end = text.length;
    for (let part = parts.exec(text); part; part = parts.exec(text)) {
      if (part[0] === ";") {
        end = part.index;
        break;
      }
      const close = part[0].startsWith("$") ? text.indexOf(part[0], parts.lastIndex) : text.slice(parts.lastIndex).search(/\bend\s*(;|$)/i) + parts.lastIndex;
      if (close < parts.lastIndex) break;
      parts.lastIndex = close + (part[0].startsWith("$") ? part[0].length : 0);
    }
    const words = new Map();
    for (const word of text.slice(from, end).toLowerCase().match(/[\w$]+/g) ?? []) words.set(word, (words.get(word) ?? 0) + 1);
    found.set(qualified(match[1]), words);
    start.lastIndex = end;
  }
  return found;
}

/** How many words two versions of a function do not share. */
function wordsApart(one, other) {
  let apart = 0;
  for (const word of new Set([...one.keys(), ...other.keys()])) apart += Math.abs((one.get(word) ?? 0) - (other.get(word) ?? 0));
  return apart;
}

/**
 * The functions a change seems to have copied from an older version: its
 * words are nearer to an older version than to the newest one before it, so
 * it would quietly undo what the newest one added. (The Library's menu change
 * was written from copies older than transport's and Fit my school's, 26
 * December 2026.) It is a comparison of words, so now and then a change that
 * goes back on purpose is named too: 10 of the 194 rewrites on main that day.
 *
 * @param {string} sql the change's words
 * @param {Array<{ name: string, sql: string }>} before every migration that comes before it, in order
 * @returns {Array<{ what: string, older: string, newest: string }>}
 */
export function copiedFromOlder(sql, before) {
  const written = functionWords(sql);
  /** @type {Map<string, Array<{ name: string, words: Map<string, number> }>>} */
  const versions = new Map([...written.keys()].map((what) => [what, []]));
  if (versions.size === 0) return [];
  for (const each of before) {
    for (const [what, words] of functionWords(each.sql)) versions.get(what)?.push({ name: each.name, words });
  }
  const copied = [];
  for (const [what, words] of written) {
    const known = versions.get(what) ?? [];
    const newest = known.pop();
    if (!newest || known.length === 0) continue;
    const nearest = known.map(({ name, words: old }) => ({ name, apart: wordsApart(words, old) })).reduce((best, each) => (each.apart <= best.apart ? each : best));
    if (nearest.apart < wordsApart(words, newest.words)) copied.push({ what, older: nearest.name, newest: newest.name });
  }
  return copied;
}

/**
 * Everything the job checks about a carrier before it touches production: the
 * carrier passes every check a single change does, and each migration in it is
 * the one its own pull request holds, word for word, reverse included, at a
 * commit with a clean review of its own. Where two changes rewrite the same
 * thing, the later one's own pull request must hold the earlier one, so it was
 * built, tested and reviewed on top of it. The same holds for the newest
 * migration on main that rewrites a thing, and no function may look copied
 * from an older version than the newest before it (copiedFromOlder); a change
 * that goes back on purpose goes live by itself, outside a group. A late
 * change may not set a timed job that a higher number on main set.
 *
 * `blobs` are GitHub's fingerprints of files' contents at a commit, by path:
 * the carrier's at its head, each source's at its own head. `sql` holds the
 * words of the carrier's migrations and `onMain` those of main's, by file name.
 *
 * @param {Parameters<typeof checkCandidate>[0] & {
 *   pr: number,
 *   pull: { body?: string | null },
 *   blobs: Record<string, string>,
 *   sql: Record<string, string>,
 *   onMain: Record<string, string>,
 *   sources: Array<{ pr: number, pull: Parameters<typeof checkCandidate>[0]["pull"], comments: Parameters<typeof findCleanReview>[0], files: Parameters<typeof pickMigration>[0], blobs: Record<string, string> }>,
 * }} facts
 * @returns {{ migrations: string[] | null, problems: string[] }}
 */
export function checkGroup(facts) {
  const problems = [...candidateProblems(facts), ...carriedPullRequests(facts.pull.body).problems];
  const picked = readMigrationFiles(facts.files);
  const migrations = picked.added.sort();
  problems.push(...picked.problems);
  if (migrations.length > MAX_GROUP) {
    problems.push(`The pull request adds ${migrations.length} migrations; a group carries at most ${MAX_GROUP}.`);
  }
  for (const migration of migrations) {
    if (!addsReverse(facts.files, migration)) {
      problems.push(`The pull request has no reverse for ${migration} (${reversePath(migration)}).`);
    }
  }
  const numbers = migrations.map((name) => name.slice(0, 14));
  if (new Set(numbers).size !== numbers.length) problems.push("Two migrations in the pull request have the same number.");

  /** @type {Map<string, (typeof facts.sources)[number]>} each migration's own pull request */
  const ownPullRequest = new Map();
  for (const source of facts.sources) {
    if (source.pr === facts.pr) {
      problems.push("The pull request names itself; each change needs a pull request of its own.");
      for (const name of addedMigrations(source.files)) ownPullRequest.set(name, source);
      continue;
    }
    problems.push(...wrongPlace(source.pull, facts.repo.full_name).map((what) => `Pull request #${source.pr} ${what}`));
    const review = findCleanReview(source.comments, source.pull.head.sha, facts.owner);
    problems.push(...review.problems.map((problem) => `Pull request #${source.pr}: ${problem}`));

    // A pull request built on top of another one holds that one's migration
    // too; its own is the newest it adds.
    const held = addedMigrations(source.files);
    const own = held.at(-1);
    if (!own) {
      problems.push(`Pull request #${source.pr} adds no migration.`);
      continue;
    }
    if (!migrations.includes(own)) {
      problems.push(`Pull request #${source.pr}'s own migration ${own} is not in this pull request.`);
      continue;
    }
    if (ownPullRequest.has(own)) {
      problems.push(`${own} is the own migration of two of the pull requests this one carries.`);
      continue;
    }
    ownPullRequest.set(own, source);
    if (!addsReverse(source.files, own)) {
      problems.push(`Pull request #${source.pr} has no reverse for ${own} (${reversePath(own)}).`);
    }
    // Every migration it holds, its own and those underneath, must be the one
    // here: carried beside it, or already on main.
    for (const path of held.flatMap((name) => [migrationPath(name), reversePath(name)])) {
      const missingReverse = path === reversePath(own) && (!addsReverse(source.files, own) || !addsReverse(facts.files, own));
      if (missingReverse) continue;
      if (!facts.blobs[path] || facts.blobs[path] !== source.blobs[path]) {
        problems.push(`${path} is not the same here as in pull request #${source.pr}, where it was reviewed.`);
      }
    }
  }

  /** The last migration so far that rewrites each thing: main's, then the group's. */
  const last = lastToRewrite(facts.onMain);
  const before = Object.keys(facts.onMain).sort().map((name) => ({ name, sql: facts.onMain[name] }));
  for (const migration of migrations) {
    const source = ownPullRequest.get(migration);
    if (!source) problems.push(`${migration} has no pull request of its own among those this one carries.`);
    const sql = facts.sql[migration];
    if (typeof sql !== "string") {
      problems.push(`${migration} could not be read, so what it rewrites is not known.`);
      continue;
    }
    for (const thing of rewrittenIn(sql)) {
      const earlier = last.get(thing);
      last.set(thing, migration);
      // Every other thing a late number and a higher one both touch is caught
      // by building both orders (supabase/production-order.ts). The test's
      // Postgres has no pg_cron, so a timed job is not: here a late change
      // may not touch one that a higher number on main set, however it was built.
      if (thing.startsWith(TIMED_JOB) && earlier && earlier > migration) {
        problems.push(
          `${migration} sets or stops the ${thing}, which ${earlier} on main, a higher number, did last. Production would keep this one's version and a fresh database the other's; give the change a number above main's newest.`,
        );
        continue;
      }
      if (!earlier || !source || source.blobs[migrationPath(earlier)]) continue;
      const where = migrations.includes(earlier) ? "rewrites just before it" : "on main rewrote last";
      problems.push(
        `${migration} rewrites ${thing}, which ${earlier} ${where}. Build pull request #${source.pr} on top of ${earlier} and have it reviewed again, so the later one keeps what the earlier one added.`,
      );
    }
    for (const { what, older, newest } of copiedFromOlder(sql, before)) {
      problems.push(
        `${migration} writes ${what} from the version in ${older}, it seems, not from the newest one in ${newest}, whose changes it would undo. Write it again from the newest version; if going back is meant, let this change go live by itself.`,
      );
    }
    before.push({ name: migration, sql });
  }
  return { migrations: problems.length === 0 ? migrations : null, problems };
}

/**
 * What the job's own results on this pull request say went live from it, and
 * from which commit. Only the job's account counts; anyone can write a
 * look-alike.
 *
 * @param {Array<{ body?: string | null, user?: { login?: string } | null }>} comments
 * @returns {Array<{ sha: string, migrations: string[] }>}
 */
export function liveNotes(comments) {
  return comments
    .filter((comment) => comment.user?.login === ACTIONS_BOT && (comment.body ?? "").startsWith("Promote migration"))
    .flatMap((comment) => (comment.body ?? "").split(/\r?\n/))
    .map((line) => /^Live from ([0-9a-f]{40}): (.+)$/.exec(line))
    .filter(Boolean)
    .map((match) => {
      const [, sha, names] = /** @type {RegExpExecArray} */ (match);
      return { sha, migrations: [...names.matchAll(/`(\d{14}_[a-z0-9_]+\.sql)`/g)].map((name) => name[1]) };
    });
}

/**
 * The migrations an earlier run put live from this pull request exactly as
 * they stand in it now. After a group stopped half way, this is what lets the
 * rest go on: a migration in production's history that is not on main yet is
 * accepted only with this proof.
 *
 * @param {{ comments: Parameters<typeof liveNotes>[0], blobs: Record<string, string>, blobsAt: Record<string, Record<string, string>> }} known
 *   blobs are the fingerprints at the commit being promoted, blobsAt those at each commit a note names
 * @returns {string[]}
 */
export function liveFromHere({ comments, blobs, blobsAt }) {
  const proven = new Set();
  for (const note of liveNotes(comments)) {
    for (const name of note.migrations) {
      const then = blobsAt[note.sha]?.[migrationPath(name)];
      if (then && then === blobs[migrationPath(name)]) proven.add(name);
    }
  }
  return [...proven].sort();
}

/**
 * Of these migrations, the ones production's own history holds, from the
 * Supabase CLI's `migration list --output-format json`; null when the answer
 * cannot be read.
 */
function liveInHistory(text, migrations) {
  try {
    const answer = JSON.parse(text.trim());
    if (!Array.isArray(answer?.migrations)) return null;
    const applied = new Set(answer.migrations.map((entry) => entry.remote).filter(Boolean));
    return migrations.filter((name) => applied.has(name.slice(0, 14)));
  } catch {
    return null;
  }
}

/**
 * A group's dry run must list exactly the carrier's migrations that are not
 * live yet, in the order of their numbers, with no seeds and no roles.
 *
 * @param {{ dryRun: string, history: string, migrations: string[], proven: string[] }} answers the CLI's two answers, the carrier's migrations and liveFromHere's
 * @returns {{ left: string[] | null, problems: string[] }} left is what the push must apply
 */
export function checkGroupDryRun({ dryRun, history, migrations, proven }) {
  const { result, problems } = readCliResult(dryRun);
  if (!result) return { left: null, problems };
  if (result.dryRun !== true) return { left: null, problems: ["The dry run was not a dry run."] };
  const live = liveInHistory(history, migrations);
  if (!live) return { left: null, problems: ["Production's migration history could not be read."] };
  const unproven = live.filter((name) => !proven.includes(name));
  if (unproven.length > 0) {
    return {
      left: null,
      problems: unproven.map(
        (name) => `${name} is already in production's history, but no earlier run of this pull request put it there as it stands here.`,
      ),
    };
  }
  const left = migrations.filter((name) => !live.includes(name));
  // "RLS integration" builds production's order as main first and then the
  // group by number (supabase/production-order.ts), so what is left must come
  // after what already went in.
  const newest = live.at(-1);
  if (newest && left.length > 0 && left[0] < newest) {
    return {
      left: null,
      problems: [
        `${left[0]} is numbered below ${newest}, which already went live from this pull request; give it a higher number, or let it go live after this pull request merges.`,
      ],
    };
  }
  if (!sameList(result.migrations, left)) {
    const names = (/** @type {string[]} */ list) => (list.length === 0 ? "nothing" : list.join(", "));
    return { left: null, problems: [`The dry run lists ${names(result.migrations)}, not exactly ${names(left)}.`] };
  }
  if ((result.seeds ?? []).length > 0 || (result.roles ?? []).length > 0) {
    return { left: null, problems: ["The dry run would also load seeds or roles."] };
  }
  return { left, problems: [] };
}

/**
 * After a group's push, whether it worked or not: production's own history
 * says which of the carrier's migrations are live, and the first of those left
 * to push that is not there is the one that failed (the CLI applies them in
 * order, each in a transaction of its own, and stops at the first failure).
 *
 * @param {{ pushed: string, history: string, migrations: string[], left: string[] }} answers
 * @returns {{ live: string[] | null, failed: string | null, problems: string[] }} live is null when the history could not be read
 */
export function checkGroupPushed({ pushed, history, migrations, left }) {
  const { result, problems } = readCliResult(pushed);
  if (result && (result.dryRun !== false || !sameList(result.migrations, left))) {
    problems.push(`The push did not report exactly ${left.length === 0 ? "nothing" : left.join(", ")} applied.`);
  }
  const live = liveInHistory(history, migrations);
  if (!live) {
    return { live: null, failed: null, problems: [...problems, "Production's migration history could not be read after the push."] };
  }
  const failed = migrations.find((name) => !live.includes(name)) ?? null;
  if (failed) problems.push(`${failed} did not go in; production's history does not hold it.`);
  return { live, failed, problems };
}

/**
 * The comment the job writes on a carrier when it ends. Its first words are
 * the ones a single change's result uses, because pushStarted and alreadyTried
 * read them; the "Live from" line is what liveNotes reads.
 *
 * @param {{ jobStatus: string, pushOutcome: string, afterOutcome?: string, dryRun: boolean, waited?: boolean, migrations: string[], live: string[] | null, failed: string, sha: string, runUrl: string }} run
 *   live is null when the push never ran or production's history could not be read after it
 * @returns {string}
 */
export function groupReportText({ jobStatus, pushOutcome, afterOutcome = "", dryRun, waited = false, migrations, live, failed, sha, runUrl }) {
  const names = (/** @type {string[]} */ list) => list.map((name) => `\`${name}\``).join(", ");
  const run = `Run: ${runUrl}`;
  const liveLine = live && live.length > 0 ? [`Live from ${sha}: ${names(live)}`] : [];
  const careful = 'Read the run before anything else, and attempt no repair alone (CLAUDE.md, "How a change moves").';
  const pushStarted = ["success", "failure", "cancelled"].includes(pushOutcome);
  if (dryRun || !pushStarted) {
    if (dryRun && jobStatus === "success") {
      return `Promote migration, dry run only: from ${sha} production would hold exactly ${names(migrations)}, in this order. Nothing was pushed.\n\n${run}`;
    }
    // Stopped or stood aside before touching production: the same words as
    // for a single change, which name no migration.
    return reportText({ jobStatus, pushOutcome, afterOutcome, dryRun, waited, migration: "", sha, runUrl });
  }
  if (pushOutcome === "success" && afterOutcome === "success" && jobStatus === "success") {
    return [
      `Promote migration: ${names(migrations)} ${migrations.length === 1 ? "is" : "are"} live in production, together, from ${sha}. Production's history lists ${migrations.length === 1 ? "it" : "them all"}, a second dry run found production up to date, and the app's health check answered 200.`,
      ...liveLine,
      run,
    ].join("\n\n");
  }
  if (pushOutcome === "success") {
    return [
      `Promote migration pushed ${names(migrations)} from ${sha}, and production's history lists ${migrations.length === 1 ? "it" : "them all"}, but the check after the push did not pass (a second dry run, or the app's health check). ${careful}`,
      ...liveLine,
      run,
    ].join("\n\n");
  }
  if (live && failed) {
    const notRun = migrations.slice(migrations.indexOf(failed) + 1).filter((name) => !live.includes(name));
    return [
      `Promote migration failed during the push: \`${failed}\` did not go in, from ${sha}. The group stopped there, and ${live.length === 0 ? "none of it is live" : "what went in before it stays live"}.`,
      ...liveLine,
      ...(notRun.length > 0 ? [`Did not run: ${names(notRun)}`] : []),
      `The reason is in the run. To go on, fix \`${failed}\` in its own pull request, or take it out of this one, and have this pull request read again: the next run pushes only what is not live yet (docs/operations.md, "Several changes in one group"). Until this pull request merges, no other database change goes live.`,
      run,
    ].join("\n\n");
  }
  return [
    `Promote migration failed during or after the push from ${sha}. Production may hold part of the group (${names(migrations)}). ${careful}`,
    ...liveLine,
    run,
  ].join("\n\n");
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
 * The commit and pull requests a finished run speaks for (CI, User journeys or
 * Marked ready): only a green run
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
 * A group's carrier (carries names its pull requests) waits only for a push
 * that has not merged: it may take a number lower than one already live, so
 * no order holds it, and it never waits for a pull request it carries, which
 * stays open until the carrier has merged. If that one's change is live
 * already, the dry run stops the carrier. A single change that a carrier, not a draft, carries
 * waits for that carrier, so it cannot go live twice.
 *
 * @param {{ pr: number, files: Array<{ filename: string, status: string }>, carries?: number[] | null }} candidate
 * @param {Array<{ pr: number, draft?: boolean, files: Array<{ filename: string, status: string }>, comments: Parameters<typeof pushStarted>[0], carries?: number[] | null }>} others the other open pull requests into main from this repository
 * @returns {string[]}
 */
export function waitsForAnother(candidate, others) {
  const reasons = [];
  const own = addedMigrations(candidate.files)[0];
  for (const other of others) {
    if (other.pr === candidate.pr || candidate.carries?.includes(other.pr)) continue;
    if (pushStarted(other.comments)) {
      reasons.push(`Pull request #${other.pr}'s migration was pushed and it has not merged yet; one migration at a time.`);
      continue;
    }
    if (other.draft || !own || candidate.carries) continue;
    if (other.carries?.includes(candidate.pr)) {
      reasons.push(`Pull request #${other.pr} carries this change in its group; it goes live from there.`);
      continue;
    }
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
 * @param {Array<{ number: number, draft?: boolean, body?: string | null, base?: { ref?: string }, head?: { repo?: { full_name?: string } | null } }>} open
 * @param {number} pr
 * @param {string} fullName this repository, owner/name
 * @returns {Array<{ number: number, draft: boolean, body?: string | null }>}
 */
export function pullRequestsToWeigh(open, pr, fullName) {
  return open
    .filter((pull) => pull.number !== pr && pull.base?.ref === "main" && pull.head?.repo?.full_name === fullName)
    .map((pull) => ({ number: pull.number, draft: pull.draft === true, body: pull.body }));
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
 * timer every 20 minutes, which catches a pull request made a draft, closed or
 * reopened.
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
 * @param {{ again: boolean, pr: number, sha: string, pull: { draft?: boolean, body?: string | null }, comments: Parameters<typeof alreadyTried>[0], files: Array<{ filename: string, status: string }>, others: Parameters<typeof waitsForAnother>[1] }} queued
 * @returns {string[]}
 */
export function waitsInQueue(queued) {
  if (!queued.again && alreadyTried(queued.comments, queued.sha)) {
    return [`The job already ran for pull request #${queued.pr} at ${queued.sha}.`];
  }
  return [
    ...(queued.pull.draft ? [`Pull request #${queued.pr} became a draft; a draft is never promoted by itself.`] : []),
    ...waitsForAnother({ pr: queued.pr, files: queued.files, carries: carriedPullRequests(queued.pull.body).prs }, queued.others),
  ];
}

/**
 * Whether a pull request is ready for the job to start by itself: everything
 * checkCandidate asks about the pull request, its checks and its review, and
 * it is not a draft, it touches supabase/migrations/ and the job has not tried
 * this commit yet. A pull request that is not ready yet is left alone, with
 * nothing written on it: the event that makes it ready starts the job then.
 * One that is ready but whose migration files are wrong (two migrations, no
 * reverse, a group with a change that has no clean review of its own) is
 * handed over, so the job stops on it loudly instead of waiting in silence.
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
  reasons.push(...candidateProblems(facts));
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
