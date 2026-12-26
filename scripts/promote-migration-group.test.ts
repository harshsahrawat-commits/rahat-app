// Proves the "Promote migration" job's second way of working: a carrier pull
// request that takes up to five database changes live in one run (Harsh left
// the choice to Claude on 26 December 2026, asking for a faster way "without
// breaking anything in the database or sacrificing on quality"). Each describe
// is one of the eight checks of that plan, named by its sentence. The one-at-a-time
// way keeps its own tests, scripts/promote-migration.test.ts. That a
// fresh database matches production after a lower number arrives late is proved
// on a real Postgres in supabase/production-order.integration.test.ts.

import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { testLimit } from "../lib/test-time";
import {
  ACTIONS_APP_ID,
  ACTIONS_BOT,
  alreadyTried,
  carriedPullRequests,
  checkCandidate,
  checkGroup,
  checkGroupDryRun,
  checkGroupPushed,
  checkUpToDate,
  groupReportText,
  lastToRewrite,
  liveFromHere,
  MAX_GROUP,
  pullRequestsToWeigh,
  pushStarted,
  readyToStart,
  rewrittenIn,
  waitsForAnother,
  waitsInQueue,
} from "./promote-migration-lib.mjs";

const OWNER = "harshsahrawat-commits";
const REPO = "harshsahrawat-commits/rahat-app";
const CARRIER = "f".repeat(40);
const OLDER_CARRIER = "e".repeat(40);
const RUN = "https://github.com/x/actions/runs/1";

const LIBRARY = "20261223210000_library_books.sql";
const MEDICAL = "20261223200000_medical_room.sql";
const BUS_STOPS = "20261224050000_bus_stops.sql";
const PROCEDURES = "20261224110000_procedures.sql";
const PROGRESS_CARD = "20261224080000_progress_card.sql";
/** In the order the job pushes them, by number. */
const FIVE = [MEDICAL, LIBRARY, BUS_STOPS, PROGRESS_CARD, PROCEDURES];

const WORKFLOW = readFileSync(path.join(__dirname, "..", ".github", "workflows", "promote-migration.yml"), "utf8");
const SCRIPT = readFileSync(path.join(__dirname, "promote-migration.mjs"), "utf8");

const headOf = (pr: number) => String(pr).padStart(40, "0");
const migrationPath = (name: string) => `supabase/migrations/${name}`;
const reversePath = (name: string) => `supabase/reverse/${name}`;
const cli = (value: object) => JSON.stringify(value);

const cleanReview = (sha: string) => ({
  body: [`Claude review of ${sha}`, "By the reviewer thread.", "", "No findings."].join("\n"),
  user: { login: OWNER, type: "User" },
});
const findingReview = (sha: string) => ({
  body: [`Claude review of ${sha}`, "By the reviewer thread.", "", "1. **A finding.**"].join("\n"),
  user: { login: OWNER, type: "User" },
});
const botSays = (body: string) => ({ body, user: { login: ACTIONS_BOT, type: "Bot" } });

const adds = (names: string[]) =>
  names.flatMap((name) => [
    { filename: migrationPath(name), status: "added" },
    { filename: reversePath(name), status: "added" },
  ]);
/** The fingerprint GitHub gives each file's contents at a commit. */
const blobsFor = (names: string[]) =>
  Object.fromEntries(names.flatMap((name) => [[migrationPath(name), `blob of ${name}`], [reversePath(name), `blob of the reverse of ${name}`]]));

/** One change's own pull request, a draft as it waits: reviewed clean at its head. */
function ownPullRequest(pr: number, names: string[]) {
  return {
    pr,
    pull: { state: "open", draft: true, body: "The library's books.", head: { sha: headOf(pr), repo: { full_name: REPO } }, base: { ref: "main" } },
    comments: [cleanReview(headOf(pr))],
    files: adds(names),
    blobs: blobsFor(names) as Record<string, string>,
  };
}

/** A carrier with the medical room, the Library, bus stops, the progress card and procedures, ready to go. */
function carrier(names = FIVE) {
  const prs = names.map((_, index) => 1601 + index);
  return {
    pr: 1900,
    sha: CARRIER,
    owner: OWNER,
    repo: { private: false, full_name: REPO },
    pull: {
      state: "open",
      draft: false,
      body: `Five database changes together.\r\n\r\nCarries database changes: ${prs.map((pr) => `#${pr}`).join(", ")}\r\n\r\nMore words.`,
      head: { sha: CARRIER, repo: { full_name: REPO } },
      base: { ref: "main" },
    },
    compare: { behind_by: 0 },
    checkRuns: ["Quality gates", "RLS integration", "User journeys"].map((name, id) => ({
      id,
      name,
      status: "completed",
      conclusion: "success",
      app: { id: ACTIONS_APP_ID },
    })),
    comments: [cleanReview(CARRIER)],
    files: [...adds(names), { filename: "supabase/migrations.checksums.json", status: "modified" }],
    blobs: blobsFor(names) as Record<string, string>,
    sql: Object.fromEntries(names.map((name) => [name, `create table public.t_${name.slice(0, 14)}(id uuid);`])) as Record<string, string>,
    onMain: {} as Record<string, string>,
    sources: names.map((name, index) => ownPullRequest(1601 + index, [name])),
  };
}

/** GitHub as the job sees it: pull requests with their files' words at their head commit. */
type StandIn = { pr: number; draft: boolean; body: string; files: Record<string, string>; adds: string[]; says?: string[] };

/**
 * Runs the job's own script (`check` or `find`) against a stand-in GitHub, so
 * what it gathers is tested and not only what it decides. `slow` names files
 * whose words arrive last.
 */
async function runScript(command: "check" | "find", pr: number, open: StandIn[], slow = "nothing") {
  const answers = (pull: StandIn) => ({
    number: pull.pr,
    state: "open",
    draft: pull.draft,
    body: pull.body,
    head: { sha: headOf(pull.pr), repo: { full_name: REPO } },
    base: { ref: "main" },
  });
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? "", "http://github");
    const at = url.pathname.replace(`/repos/${REPO}`, "");
    const send = (value: unknown, status = 200) => {
      const answer = () => {
        response.writeHead(status, { "content-type": "application/json" });
        response.end(JSON.stringify(value));
      };
      if (at.includes(slow)) setTimeout(answer, 150);
      else answer();
    };
    const pull = open.find((each) => at.includes(`/${each.pr}`) || at.includes(headOf(each.pr)) || url.searchParams.get("ref") === headOf(each.pr));
    if (at === "") return send({ private: false, full_name: REPO });
    if (at === "/pulls") return send(open.map(answers));
    if (!pull) return send({}, 404);
    if (at.endsWith("/files")) return send(adds(pull.adds));
    if (at.endsWith("/comments")) return send([cleanReview(headOf(pull.pr)), ...(pull.says ?? []).map(botSays)]);
    if (at.startsWith("/compare/")) return send({ behind_by: 0 });
    if (at.endsWith("/check-runs")) return send({ check_runs: carrier().checkRuns });
    if (at.startsWith("/contents/")) {
      const words = pull.files[at.slice("/contents/".length)];
      if (words === undefined) return send({}, 404);
      return send({ type: "file", sha: `blob of ${words}`, encoding: "base64", content: Buffer.from(words).toString("base64") });
    }
    return send(answers(pull));
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const folder = mkdtempSync(path.join(tmpdir(), "promote-script-"));
  const event = path.join(folder, "event.json");
  writeFileSync(event, "{}");
  try {
    return await new Promise<{ code: number | null; said: string; outputs: string }>((done) => {
      const run = spawn(process.execPath, [path.join(__dirname, "promote-migration.mjs"), command], {
        env: {
          PATH: process.env.PATH,
          GITHUB_API_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
          GITHUB_REPOSITORY: REPO,
          GITHUB_REPOSITORY_OWNER: OWNER,
          GITHUB_EVENT_NAME: "schedule",
          GITHUB_EVENT_PATH: event,
          GITHUB_OUTPUT: path.join(folder, "output"),
          INPUT_PR: String(pr),
          INPUT_SHA: headOf(pr),
          INPUT_DRY_RUN: "false",
        } as unknown as NodeJS.ProcessEnv,
      });
      let said = "";
      run.stdout.on("data", (words) => (said += words));
      run.stderr.on("data", (words) => (said += words));
      const output = path.join(folder, "output");
      run.on("close", (code) => done({ code, said, outputs: existsSync(output) ? readFileSync(output, "utf8") : "" }));
    });
  } finally {
    server.close();
  }
}
/** A migration with its reverse, as files at a commit. */
const written = (name: string, sql: string, reverse = "select 1;") => ({ [migrationPath(name)]: sql, [reversePath(name)]: reverse });

const history = (names: string[], live: string[]) =>
  cli({
    migrations: ["20261223100000_certificates.sql", ...names].map((name) => ({
      local: name.slice(0, 14),
      remote: name.startsWith("20261223100000") || live.includes(name) ? name.slice(0, 14) : "",
      time: "",
    })),
    message: "Migrations listed",
  });
const dryRunOf = (migrations: string[]) => cli({ upToDate: migrations.length === 0, dryRun: true, migrations, seeds: [], roles: [] });
const pushOf = (migrations: string[]) => cli({ upToDate: migrations.length === 0, dryRun: false, migrations, seeds: [], roles: [] });

describe("Group check 1: a carrier with five database changes goes live in one run, and production's history then lists all five", () => {
  it("reads the pull requests a carrier names from its own line in the description", () => {
    expect(carriedPullRequests(carrier().pull.body)).toEqual({ prs: [1601, 1602, 1603, 1604, 1605], problems: [] });
    expect(carriedPullRequests("Carries database changes: #1620.")).toEqual({ prs: [1620], problems: [] });
  });

  it("takes any other pull request the one-at-a-time way", () => {
    for (const body of [null, undefined, "", "This carries database changes: see #12", "| #1620 | New updates in Rahat |"]) {
      expect(carriedPullRequests(body)).toEqual({ prs: null, problems: [] });
    }
  });

  it("stops on a line it cannot read rather than guessing which changes were meant", () => {
    for (const body of [
      "Carries database changes:",
      "Carries database changes: #1620 and #1569",
      "Carries database changes: 1620",
      "Carries database changes: #1620, #1620",
      "Carries database changes: #1620\nCarries database changes: #1569",
    ]) {
      const { prs, problems } = carriedPullRequests(body);
      expect(prs).toEqual([]);
      expect(problems).toHaveLength(1);
    }
  });

  it("lets a ready carrier through with its five changes in the order of their numbers, whatever order GitHub lists them in", () => {
    const facts = carrier();
    facts.files.reverse();
    expect(checkGroup(facts)).toEqual({ migrations: FIVE, problems: [] });
  });

  it("accepts the push when it applied exactly the five and production's history lists them all", () => {
    expect(checkGroupPushed({ pushed: pushOf(FIVE), history: history(FIVE, FIVE), migrations: FIVE, left: FIVE })).toEqual({
      live: FIVE,
      failed: null,
      problems: [],
    });
  });

  it("does not take the push's word for it: a change missing from production's history stops the job", () => {
    const result = checkGroupPushed({ pushed: pushOf(FIVE), history: history(FIVE, FIVE.slice(0, 4)), migrations: FIVE, left: FIVE });
    expect(result.live).toEqual(FIVE.slice(0, 4));
    expect(result.failed).toBe(PROCEDURES);
    expect(result.problems).not.toEqual([]);
  });

  it("writes on the carrier that all five are live, and from which commit", () => {
    const text = groupReportText({ jobStatus: "success", pushOutcome: "success", afterOutcome: "success", dryRun: false, migrations: FIVE, live: FIVE, failed: "", sha: CARRIER, runUrl: RUN });
    expect(text).toMatch(/^Promote migration: `/);
    expect(text).toContain("are live in production");
    expect(text).toContain(`\nLive from ${CARRIER}: ${FIVE.map((name) => `\`${name}\``).join(", ")}\n`);
  });

  it("carries at most five", () => {
    expect(MAX_GROUP).toBe(5);
    const six = [...FIVE, "20261225010000_sixth.sql"];
    expect(checkGroup(carrier(six)).migrations).toBeNull();
    expect(checkGroup(carrier(six)).problems).toEqual(["The pull request adds 6 migrations; a group carries at most 5."]);
  });

  it("carries a single change too, which is how one with a late number goes live", () => {
    expect(checkGroup(carrier([LIBRARY]))).toEqual({ migrations: [LIBRARY], problems: [] });
  });
});

describe("Group check 2: the job refuses a carrier when any one of its changes has no clean sensitive review of its own or no tested reverse file", () => {
  const refused = (facts: ReturnType<typeof carrier>) => {
    const result = checkGroup(facts);
    expect(result.migrations).toBeNull();
    return result.problems;
  };

  it("refuses when the Library's own pull request has no review of its head commit", () => {
    const facts = carrier();
    facts.sources[1].comments = [cleanReview(headOf(9999))];
    expect(refused(facts)).toEqual([`Pull request #1602: No review of ${headOf(1602)} from the reviewer thread was found.`]);
  });

  it("refuses when the Library's own review has a finding", () => {
    const facts = carrier();
    facts.sources[1].comments = [findingReview(headOf(1602))];
    expect(refused(facts)).toEqual([`Pull request #1602: The review of ${headOf(1602)} has findings; it is not clean.`]);
  });

  it("refuses when the carrier's own reading is missing, even with five clean changes", () => {
    const facts = carrier();
    facts.comments = [];
    expect(refused(facts)).toEqual([`No review of ${CARRIER} from the reviewer thread was found.`]);
  });

  it("refuses when a change's reverse is missing from the carrier or from its own pull request", () => {
    const noneHere = carrier();
    noneHere.files = noneHere.files.filter((file) => file.filename !== reversePath(LIBRARY));
    expect(refused(noneHere)).toContain(`The pull request has no reverse for ${LIBRARY} (${reversePath(LIBRARY)}).`);
    const noneThere = carrier();
    noneThere.sources[1].files = noneThere.sources[1].files.filter((file) => file.filename !== reversePath(LIBRARY));
    expect(refused(noneThere)).toContain(`Pull request #1602 has no reverse for ${LIBRARY} (${reversePath(LIBRARY)}).`);
  });

  it("refuses when a migration in the carrier is not the one that was reviewed", () => {
    const facts = carrier();
    facts.blobs[migrationPath(LIBRARY)] = "edited while the carrier was built";
    expect(refused(facts)).toEqual([`${migrationPath(LIBRARY)} is not the same here as in pull request #1602, where it was reviewed.`]);
  });

  it("refuses when a reverse in the carrier is not the one that was reviewed", () => {
    const facts = carrier();
    facts.sources[1].blobs[reversePath(LIBRARY)] = "changed after the carrier was built";
    expect(refused(facts)).toEqual([`${reversePath(LIBRARY)} is not the same here as in pull request #1602, where it was reviewed.`]);
  });

  it("refuses when GitHub's answer holds no fingerprint for a file, on either side", () => {
    const facts = carrier();
    delete facts.blobs[migrationPath(LIBRARY)];
    delete facts.sources[1].blobs[migrationPath(LIBRARY)];
    expect(refused(facts)).toEqual([`${migrationPath(LIBRARY)} is not the same here as in pull request #1602, where it was reviewed.`]);
  });

  it("refuses a sixth passenger: a migration in the carrier that no named pull request brought", () => {
    const facts = carrier();
    facts.sources.pop();
    expect(refused(facts)).toEqual([`${PROCEDURES} has no pull request of its own among those this one carries.`]);
  });

  it("refuses when a named pull request's change is not in the carrier", () => {
    const facts = carrier([MEDICAL, LIBRARY]);
    facts.sources.push(ownPullRequest(1620, [BUS_STOPS]));
    expect(refused(facts)).toEqual([`Pull request #1620's own migration ${BUS_STOPS} is not in this pull request.`]);
  });

  it("refuses when a named pull request was closed, goes elsewhere or comes from someone else's copy", () => {
    const facts = carrier();
    facts.sources[0].pull.state = "closed";
    facts.sources[1].pull.base.ref = "release";
    facts.sources[2].pull.head.repo.full_name = "stranger/rahat-app";
    expect(refused(facts)).toEqual([
      "Pull request #1601 is closed, not open.",
      "Pull request #1602 goes into release, not main.",
      "Pull request #1603 comes from another repository.",
    ]);
  });

  it("refuses a carrier that names itself as its change's own pull request", () => {
    const facts = carrier([LIBRARY]);
    facts.sources = [{ ...ownPullRequest(1900, [LIBRARY]) }];
    expect(refused(facts)).toEqual(["The pull request names itself; each change needs a pull request of its own."]);
  });

  it("refuses a carrier that edits a finalized migration", () => {
    const facts = carrier();
    facts.files.push({ filename: migrationPath("20261101000000_old.sql"), status: "modified" });
    expect(refused(facts)).toEqual(["The pull request changes supabase/migrations/20261101000000_old.sql, which is not a new migration."]);
  });

  it("keeps every check of the one-at-a-time way: public, up to date with main and all three checks green", () => {
    const facts = carrier();
    facts.repo.private = true;
    facts.compare.behind_by = 1;
    facts.checkRuns[1].conclusion = "failure";
    expect(refused(facts)).toEqual([
      "The repository is private; the job runs only while it is public.",
      "The pull request is 1 commit(s) behind main; update it and let the checks run again.",
      "RLS integration is not green on this commit (failure).",
    ]);
  });

  it("still refuses five migrations in a pull request that names no pull requests of their own", () => {
    expect(checkCandidate(carrier()).migration).toBeNull();
    expect(checkCandidate(carrier()).problems.join(" ")).toContain("one at a time");
  });

  it("hands a ready carrier over even when one change lacks its review, so the job stops on it loudly instead of waiting in silence", () => {
    const facts = carrier();
    facts.sources[1].comments = [];
    expect(readyToStart(facts)).toEqual({ ready: true, reasons: [] });
  });
});

describe("Group check 3: the dry run must list exactly the carrier's changes that are not yet live", () => {
  const look = (listed: string[], live: string[] = [], proven: string[] = []) =>
    checkGroupDryRun({ dryRun: dryRunOf(listed), history: history(FIVE, live), migrations: FIVE, proven });

  it("passes when it lists exactly the five, in order", () => {
    expect(look(FIVE)).toEqual({ left: FIVE, problems: [] });
  });

  it("stops on one name more", () => {
    expect(look(["20261223150000_someone_elses.sql", ...FIVE]).problems).toEqual([
      `The dry run lists 20261223150000_someone_elses.sql, ${FIVE.join(", ")}, not exactly ${FIVE.join(", ")}.`,
    ]);
  });

  it("stops on one name fewer that production's history does not hold either", () => {
    expect(look(FIVE.slice(0, 4)).problems).toHaveLength(1);
  });

  it("stops when the same five come in another order", () => {
    expect(look([LIBRARY, MEDICAL, ...FIVE.slice(2)]).problems).toHaveLength(1);
  });

  it("goes on with the rest when the first two went live from this pull request in an earlier run", () => {
    expect(look(FIVE.slice(2), FIVE.slice(0, 2), FIVE.slice(0, 2))).toEqual({ left: FIVE.slice(2), problems: [] });
  });

  it("stops when a change is already in production but did not go live from this pull request as it stands here", () => {
    const result = look(FIVE.slice(1), [MEDICAL], []);
    expect(result.left).toBeNull();
    expect(result.problems).toEqual([`${MEDICAL} is already in production's history, but no earlier run of this pull request put it there as it stands here.`]);
  });

  it("stops when a change added after a group stopped half way is numbered below one that went in, an order no database was built in", () => {
    const result = look([LIBRARY, ...FIVE.slice(2)], [MEDICAL, BUS_STOPS], [MEDICAL, BUS_STOPS]);
    expect(result.left).toBeNull();
    expect(result.problems).toEqual([
      `${LIBRARY} is numbered below ${BUS_STOPS}, which already went live from this pull request; give it a higher number, or let it go live after this pull request merges.`,
    ]);
  });

  it("stops when the dry run would load seeds or roles, was not a dry run, or cannot be read", () => {
    const base = { history: history(FIVE, []), migrations: FIVE, proven: [] };
    expect(checkGroupDryRun({ ...base, dryRun: cli({ dryRun: true, migrations: FIVE, seeds: ["supabase/seed.sql"], roles: [] }) }).problems).toEqual(["The dry run would also load seeds or roles."]);
    expect(checkGroupDryRun({ ...base, dryRun: pushOf(FIVE) }).problems).toEqual(["The dry run was not a dry run."]);
    expect(checkGroupDryRun({ ...base, dryRun: "Connecting..." }).problems).toEqual(["The Supabase CLI gave an answer the job cannot read."]);
  });

  it("stops when production's history cannot be read", () => {
    for (const unreadable of ["", "{}", cli({ _tag: "Error", error: { message: "connection refused" } })]) {
      expect(checkGroupDryRun({ dryRun: dryRunOf(FIVE), history: unreadable, migrations: FIVE, proven: [] }).left).toBeNull();
    }
  });
});

describe("Group check 4: when the third of five fails, the first two stay live, the last two do not run, and the job names the one that failed", () => {
  const failure = cli({ _tag: "Error", error: { code: "DbPushApplyError", message: 'ERROR: relation "bus_stops" already exists (SQLSTATE 42P07)' } });
  const result = checkGroupPushed({ pushed: failure, history: history(FIVE, FIVE.slice(0, 2)), migrations: FIVE, left: FIVE });

  it("works out from production's own history which are live and which one failed", () => {
    expect(result.live).toEqual([MEDICAL, LIBRARY]);
    expect(result.failed).toBe(BUS_STOPS);
    expect(result.problems.join(" ")).toContain("already exists");
    expect(result.problems.join(" ")).toContain(`${BUS_STOPS} did not go in`);
  });

  const text = groupReportText({ jobStatus: "failure", pushOutcome: "failure", dryRun: false, migrations: FIVE, live: [MEDICAL, LIBRARY], failed: BUS_STOPS, sha: CARRIER, runUrl: RUN });

  it("names on the pull request the one that failed, the two that are live and the two that did not run", () => {
    expect(text).toMatch(new RegExp(`^Promote migration failed during the push: \`${BUS_STOPS}\` did not go in`));
    expect(text).toContain(`\nLive from ${CARRIER}: \`${MEDICAL}\`, \`${LIBRARY}\`\n`);
    expect(text).toContain(`Did not run: \`${PROGRESS_CARD}\`, \`${PROCEDURES}\``);
  });

  it("holds every other change until the carrier is settled, and does not try the same commit again by itself", () => {
    expect(pushStarted([botSays(text)])).toBe(true);
    expect(alreadyTried([botSays(text)], CARRIER)).toBe(true);
  });

  it("remembers what went live, so the carrier without the failed change pushes only the other two", () => {
    const smaller = [MEDICAL, LIBRARY, PROGRESS_CARD, PROCEDURES];
    const blobsAt = { [CARRIER]: blobsFor(FIVE), [OLDER_CARRIER]: {} };
    const proven = liveFromHere({ comments: [botSays(text)], blobs: blobsFor(smaller), blobsAt });
    expect(proven).toEqual([MEDICAL, LIBRARY]);
    expect(checkGroupDryRun({ dryRun: dryRunOf([PROGRESS_CARD, PROCEDURES]), history: history(smaller, proven), migrations: smaller, proven })).toEqual({
      left: [PROGRESS_CARD, PROCEDURES],
      problems: [],
    });
    expect(
      checkGroupPushed({ pushed: pushOf([PROGRESS_CARD, PROCEDURES]), history: history(smaller, smaller), migrations: smaller, left: [PROGRESS_CARD, PROCEDURES] }),
    ).toEqual({ live: smaller, failed: null, problems: [] });
  });

  it("does not count a live change that was edited afterwards, or a look-alike result written by a person", () => {
    const edited = { ...blobsFor(FIVE), [migrationPath(MEDICAL)]: "edited after it went live" };
    expect(liveFromHere({ comments: [botSays(text)], blobs: edited, blobsAt: { [CARRIER]: blobsFor(FIVE) } })).toEqual([LIBRARY]);
    expect(liveFromHere({ comments: [{ body: text, user: { login: OWNER } }], blobs: blobsFor(FIVE), blobsAt: { [CARRIER]: blobsFor(FIVE) } })).toEqual([]);
  });

  it("says nothing it does not know when production's history could not be read after a failed push", () => {
    const blind = checkGroupPushed({ pushed: failure, history: "", migrations: FIVE, left: FIVE });
    expect(blind.live).toBeNull();
    expect(blind.failed).toBeNull();
    const words = groupReportText({ jobStatus: "failure", pushOutcome: "failure", dryRun: false, migrations: FIVE, live: null, failed: "", sha: CARRIER, runUrl: RUN });
    expect(words).toContain("Production may hold part of the group");
    expect(words).not.toContain("Live from");
    expect(pushStarted([botSays(words)])).toBe(true);
  });

  it("looks at production's history in the push step itself, also after a failed push", () => {
    const push = WORKFLOW.slice(WORKFLOW.indexOf("- name: Push the migration to production"), WORKFLOW.indexOf("- name: Check production after the push"));
    expect(push.indexOf("supabase migration list")).toBeGreaterThan(push.indexOf("|| status=$?"));
    expect(push).toMatch(/pushed-group[^\n]*\n[\s\S]*exit "\$status"/);
  });
});

describe("Group check 5: when two changes in a group rewrite the same thing, the later one was built and reviewed on top of the earlier one", () => {
  const list = (settings: string[]) =>
    `-- create or replace function public.only_in_a_comment()\ncreate or replace function public.school_setting_is_valid(setting text, value jsonb) returns boolean language sql as $$ select case setting ${settings.map((s) => `when '${s}' then true`).join(" ")} else false end; $$;`;

  /** The medical room and the Library both rewrite the list of allowed school settings. */
  function bothRewriteTheList() {
    const facts = carrier([MEDICAL, LIBRARY]);
    facts.sql[MEDICAL] = list(["medical_room"]);
    facts.sql[LIBRARY] = list(["medical_room", "library"]);
    return facts;
  }

  it("refuses the Library's change when it was written without the medical room's, whose setting it would drop", () => {
    expect(checkGroup(bothRewriteTheList()).problems).toEqual([
      `${LIBRARY} rewrites function public.school_setting_is_valid, which ${MEDICAL} rewrites just before it. Build pull request #1602 on top of ${MEDICAL} and have it reviewed again, so the later one keeps what the earlier one added.`,
    ]);
  });

  it("lets them through once the Library's own pull request holds the medical room's change underneath", () => {
    const facts = bothRewriteTheList();
    facts.sources[1] = ownPullRequest(1602, [MEDICAL, LIBRARY]);
    expect(checkGroup(facts)).toEqual({ migrations: [MEDICAL, LIBRARY], problems: [] });
  });

  it("refuses when the medical room's change underneath is an older version than the one carried", () => {
    const facts = bothRewriteTheList();
    facts.sources[1] = ownPullRequest(1602, [MEDICAL, LIBRARY]);
    facts.sources[1].blobs[migrationPath(MEDICAL)] = "an older version";
    expect(checkGroup(facts).problems).toEqual([`${migrationPath(MEDICAL)} is not the same here as in pull request #1602, where it was reviewed.`]);
  });

  const rewritesIt = (words: string) => `create or replace function public.made_up_for_this_test() returns text language sql as $$ select '${words}' $$;`;
  const together = (medical: Record<string, string>, library: Record<string, string>): StandIn[] => [
    { pr: 1601, draft: true, body: "The medical room.", files: medical, adds: [MEDICAL] },
    { pr: 1602, draft: true, body: "The Library.", files: library, adds: [LIBRARY] },
    { pr: 1900, draft: false, body: "Carries database changes: #1601, #1602", files: { ...medical, ...library }, adds: [MEDICAL, LIBRARY] },
  ];

  it("reads what a change rewrites from the migration in the job too, never from its reverse, whichever arrives last", async () => {
    const both = together(written(MEDICAL, rewritesIt("medical"), "drop table public.a;"), written(LIBRARY, rewritesIt("library"), "drop table public.b;"));
    const reverseOnly = together(written(MEDICAL, "select 1;", rewritesIt("before")), written(LIBRARY, "select 2;", rewritesIt("before")));
    const [reverseLast, migrationLast, fine, fineToo] = await Promise.all([
      runScript("check", 1900, both, "supabase/reverse/"),
      runScript("check", 1900, both, "supabase/migrations/"),
      runScript("check", 1900, reverseOnly, "supabase/reverse/"),
      runScript("check", 1900, reverseOnly, "supabase/migrations/"),
    ]);
    for (const { code, said } of [reverseLast, migrationLast]) {
      expect(said).toContain(`${LIBRARY} rewrites function public.made_up_for_this_test, which ${MEDICAL} rewrites just before it.`);
      expect(code).toBe(1);
    }
    for (const { said, outputs } of [fine, fineToo]) {
      expect(said).toContain("may be promoted as a group");
      expect(outputs).toContain(`migration=${MEDICAL} ${LIBRARY}\n`);
    }
  }, testLimit(20_000));

  const TRANSPORT = "20261223120000_transport_in_the_menu.sql";
  const FIT_MY_SCHOOL = "20261223010000_fit_my_school.sql";
  const DEPARTMENTS = "20261201000000_departments.sql";
  const menu = (pages: string[]) =>
    `create or replace function public.pages_in_the_menu(p_school uuid) returns text[] language sql as $$ select array[${pages.map((page) => `'${page}'`).join(", ")}] $$;`;

  it("refuses a change whose own pull request was built before main last rewrote the same thing", () => {
    const facts = carrier([LIBRARY]);
    facts.onMain = { [FIT_MY_SCHOOL]: menu(["leave", "fit"]) };
    facts.sql[LIBRARY] = menu(["leave", "fit", "library"]);
    expect(checkGroup(facts).problems).toEqual([
      `${LIBRARY} rewrites function public.pages_in_the_menu, which ${FIT_MY_SCHOOL} on main rewrote last. Build pull request #1601 on top of ${FIT_MY_SCHOOL} and have it reviewed again, so the later one keeps what the earlier one added.`,
    ]);
    facts.sources[0].blobs[migrationPath(FIT_MY_SCHOOL)] = "main's";
    expect(checkGroup(facts)).toEqual({ migrations: [LIBRARY], problems: [] });
  });

  it("refuses the Library's change written from a copy of the menu older than Fit my school's, although its pull request holds main", () => {
    const facts = carrier([LIBRARY]);
    facts.onMain = { [DEPARTMENTS]: menu(["leave"]), [FIT_MY_SCHOOL]: menu(["leave", "fit"]) };
    facts.sources[0].blobs[migrationPath(FIT_MY_SCHOOL)] = "main's";
    facts.sql[LIBRARY] = menu(["leave", "library"]);
    expect(checkGroup(facts).problems).toEqual([
      `${LIBRARY} writes public.pages_in_the_menu from the version in ${DEPARTMENTS}, it seems, not from the newest one in ${FIT_MY_SCHOOL}, whose changes it would undo. Write it again from the newest version; if going back is meant, let this change go live by itself.`,
    ]);
    facts.sql[LIBRARY] = menu(["leave", "fit", "library"]);
    expect(checkGroup(facts).problems).toEqual([]);
  });

  it("refuses the Library's change written from a copy older than transport's in the same group, although it is built on top of it", () => {
    const facts = carrier([TRANSPORT, LIBRARY]);
    facts.onMain = { [FIT_MY_SCHOOL]: menu(["leave", "fit"]) };
    facts.sources[1] = ownPullRequest(1602, [TRANSPORT, LIBRARY]);
    for (const source of facts.sources) source.blobs[migrationPath(FIT_MY_SCHOOL)] = "main's";
    facts.sql[TRANSPORT] = menu(["leave", "fit", "transport"]);
    facts.sql[LIBRARY] = menu(["leave", "fit", "library"]);
    expect(checkGroup(facts).problems).toEqual([expect.stringContaining(`not from the newest one in ${TRANSPORT}, whose changes it would undo`)]);
    facts.sql[LIBRARY] = menu(["leave", "fit", "transport", "library"]);
    expect(checkGroup(facts).problems).toEqual([]);
  });

  it("knows an old copy whatever part of the function the newest version changed, and whatever stands before it in the file", () => {
    const refusal = (oldest: string, newest: string, change: string) => {
      const facts = carrier([LIBRARY]);
      facts.onMain = { [DEPARTMENTS]: oldest, [FIT_MY_SCHOOL]: newest };
      facts.sources[0].blobs[migrationPath(FIT_MY_SCHOOL)] = "main's";
      facts.sql[LIBRARY] = change;
      return checkGroup(facts).problems;
    };
    const issue = (args: string, settings: string, body: string) => `create or replace function public.start_issue(${args}) returns uuid language plpgsql ${settings} as $$ begin ${body} end; $$;`;
    const old = issue("p_child uuid", "security definer", "return p_child;");
    const undone = [expect.stringContaining(`${LIBRARY} writes public.start_issue from the version in ${DEPARTMENTS}`)];
    // main gave it another argument, so the old copy would come back beside it
    expect(refusal(old, `drop function public.start_issue(uuid); ${issue("p_child uuid, p_term uuid default null", "security definer", "return p_child;")}`, old)).toEqual(undone);
    // main changed only who it runs as
    const added = "perform 1; return p_child;";
    expect(refusal(old, issue("p_child uuid", "security invoker set search_path = ''", "return p_child;"), issue("p_child uuid", "security definer", added))).toEqual(undone);
    expect(refusal(old, issue("p_child uuid", "security invoker set search_path = ''", "return p_child;"), issue("p_child uuid", "security invoker set search_path = ''", added))).toEqual([]);
    // functions written without $$ stand before it
    for (const before of [
      "create function public.a() returns int language sql return 1;",
      "create function public.a() returns int language sql begin atomic select 1; select 2; end;",
      "create function public.a() returns int language sql as 'select 1; select 2';",
    ]) {
      expect(refusal(menu(["leave"]), menu(["leave", "fit"]), `${before}\n${menu(["leave", "library"])}`)).toHaveLength(1);
    }
  });

  it("asks in the job for main's newest version of what a change rewrites, on the change's own pull request", async () => {
    const folder = path.join(__dirname, "..", "supabase", "migrations");
    const newest = lastToRewrite(
      Object.fromEntries(readdirSync(folder).filter((name) => name.endsWith(".sql")).map((name) => [name, readFileSync(path.join(folder, name), "utf8")])),
    ).get("function public.school_setting_is_valid") as string;
    // Only that one function, so a later change to anything else in the same
    // file leaves this test alone.
    const file = readFileSync(path.join(folder, newest), "utf8");
    const from = file.indexOf("create or replace function public.school_setting_is_valid");
    const words = file.slice(from, file.indexOf("$$;", from) + 3);
    expect(from >= 0 && words.endsWith("$$;")).toBe(true);
    const change = "29991231000000_one_more_setting.sql";
    const world = (own: Record<string, string>): StandIn[] => [
      { pr: 1601, draft: true, body: "One more setting.", files: own, adds: [change] },
      { pr: 1900, draft: false, body: "Carries database changes: #1601", files: { ...own, [migrationPath(newest)]: file }, adds: [change] },
    ];
    const [without, withIt] = await Promise.all([
      runScript("check", 1900, world(written(change, words))),
      runScript("check", 1900, world({ ...written(change, words), [migrationPath(newest)]: file })),
    ]);
    expect(without.said).toContain(`rewrites function public.school_setting_is_valid, which ${newest} on main rewrote last.`);
    expect(withIt.said).toContain("may be promoted as a group");
  }, testLimit(20_000));

  it("asks nothing of changes that rewrite different things", () => {
    const facts = bothRewriteTheList();
    facts.sql[LIBRARY] = "create or replace function public.library_books() returns int language sql as $$ select 1 $$;";
    expect(checkGroup(facts).problems).toEqual([]);
  });

  it("refuses when a change's own words could not be read", () => {
    const facts = bothRewriteTheList();
    delete facts.sql[LIBRARY];
    expect(checkGroup(facts).problems).toEqual([`${LIBRARY} could not be read, so what it rewrites is not known.`]);
  });

  it("sees functions, views and policies, however they are written, and nothing in a comment", () => {
    expect(
      rewrittenIn(`
        /* create function public.hidden() */ -- create view public.hidden_too as select 1;
        CREATE OR REPLACE FUNCTION "public"."Fees_due" (a int) returns int language sql as $$ select 1 $$;
        create function no_schema() returns int language sql as $$ select 1 $$;
        create or replace view public.open_requests as select 1;
        create policy "staff read" on public.books for select using (true);
        alter policy "staff read" on public.shelves using (false);
        drop function if exists public.old_one(int);
      `),
    ).toEqual([
      "function public.fees_due",
      "function public.no_schema",
      "function public.old_one",
      "policy staff read on public.books",
      "policy staff read on public.shelves",
      "view public.open_requests",
    ]);
  });

  it("is not fooled by the marks of a comment inside another kind of text", () => {
    const rewrite = "create or replace function public.school_setting_is_valid() returns boolean language sql as $$ select true $$;";
    const found = ["function public.school_setting_is_valid"];
    expect(rewrittenIn(`-- callable via /rest/v1/rpc/* by anon\n${rewrite}\nselect cron.schedule('nightly', '*/5 * * * *', 'select 1');`)).toEqual(found);
    expect(rewrittenIn(`comment on table public.a is 'see /* here'; ${rewrite} comment on table public.b is 'and */ there';`)).toEqual(found);
    expect(rewrittenIn(`comment on table public.a is 'it''s -- not a comment'; ${rewrite}`)).toEqual(found);
    expect(rewrittenIn(`-- it's one apostrophe\n${rewrite}`)).toEqual(found);
    expect(rewrittenIn(`select $$don't$$; ${rewrite} select $$won't$$;`)).toEqual(found);
    expect(rewrittenIn(`select e'\\' -- '; ${rewrite}`)).toEqual(found);
    expect(rewrittenIn(`/* one /* inside */ ${rewrite} */ select 1;`)).toEqual([]);
    expect(rewrittenIn(`alter table public.a add constraint a_text check (words <> ';'), add constraint a_more check (true);`)).toEqual([
      "constraint a_more on public.a",
      "constraint a_text on public.a",
    ]);
  });
});

describe("Group check 6: a change with a lower number than one already live goes in without being re-dated", () => {
  it("tells the Supabase CLI to take late numbers for a carrier only, in the dry run and in the push alike", () => {
    const steps = WORKFLOW.split("\n      - name: ");
    for (const name of ["Dry run", "Push the migration to production"]) {
      const step = steps.find((each) => each.startsWith(name)) ?? "";
      expect(step).toContain("GROUP: ${{ steps.check.outputs.group }}");
      expect(step).toContain('late=(); if [ "$GROUP" = "true" ]; then late=(--include-all); fi');
      expect(step).toMatch(/supabase db push [^\n]*"\$\{late\[@\]\}"/);
    }
    expect(WORKFLOW.match(/late=\(--include-all\)/g)).toHaveLength(2);
  });

  it("does not wait for a lower number whose pull request is still open", () => {
    const lower = { pr: 1572, draft: false, files: adds(["20261223140000_family_days.sql"]), comments: [] };
    expect(waitsForAnother({ pr: 1900, files: carrier().files, carries: [1601, 1602] }, [lower])).toEqual([]);
  });

  it("finds production up to date afterwards", () => {
    expect(checkUpToDate(cli({ upToDate: true, dryRun: true, migrations: [], seeds: [], roles: [] }))).toEqual([]);
  });
});

describe("Group check 7: while one group is being pushed and not yet merged, a second carrier waits", () => {
  const live = groupReportText({ jobStatus: "success", pushOutcome: "success", afterOutcome: "success", dryRun: false, migrations: FIVE, live: FIVE, failed: "", sha: OLDER_CARRIER, runUrl: RUN });
  const first = { pr: 1899, draft: false, files: carrier().files, comments: [botSays(live)], carries: [1501] };
  const second = { pr: 1900, files: adds([LIBRARY]), carries: [1602] };

  it("holds the second carrier until the first has merged", () => {
    expect(waitsForAnother(second, [first])).toEqual(["Pull request #1899's migration was pushed and it has not merged yet; one migration at a time."]);
    expect(waitsForAnother(second, [])).toEqual([]);
  });

  it("holds it again just before the push, and holds a single change the same way", () => {
    const queued = { again: true, sha: CARRIER, comments: [], others: [first] };
    const secondPull = { draft: false, body: "Carries database changes: #1602" };
    expect(waitsInQueue({ ...queued, pr: 1900, files: second.files, pull: secondPull })).toHaveLength(1);
    expect(waitsInQueue({ ...queued, pr: 1700, files: adds([LIBRARY]), pull: { draft: false, body: "One change." } })).toHaveLength(1);
  });

  it("does not push a change by itself while a carrier that is ready to go carries it", () => {
    const notPushed = { ...first, comments: [], carries: [1605] };
    const own = { pr: 1605, files: adds([MEDICAL]) };
    expect(waitsForAnother(own, [notPushed])).toEqual(["Pull request #1899 carries this change in its group; it goes live from there."]);
    expect(waitsForAnother(own, [{ ...notPushed, draft: true }])).toEqual([]);
  });

  it("tells the job which change a waiting carrier holds, from GitHub's own list of open pull requests", async () => {
    const lowest = written(MEDICAL, "select 1;");
    const open: StandIn[] = [
      { pr: 1605, draft: false, body: "The medical room.", files: lowest, adds: [MEDICAL] },
      { pr: 1900, draft: false, body: "Carries database changes: #1605", files: lowest, adds: [MEDICAL] },
    ];
    const [weighed] = pullRequestsToWeigh([{ number: 1900, draft: false, body: open[1].body, base: { ref: "main" }, head: { repo: { full_name: REPO } } }], 1605, REPO);
    expect(carriedPullRequests(weighed.body).prs).toEqual([1605]);
    const found = await runScript("find", 1605, open);
    expect(found.said).toContain("Pull request #1900 carries this change in its group; it goes live from there.");
    expect(found.outputs).toContain("pr=1900\n");
  }, testLimit(20_000));

  it("does not let a carrier wait for a change it carries itself, whose own push failed earlier", () => {
    const failed = { pr: 1602, draft: true, files: adds([LIBRARY]), comments: [botSays("Promote migration failed during or after the push")] };
    expect(waitsForAnother(second, [failed])).toEqual([]);
    expect(waitsForAnother({ ...second, carries: [1603] }, [failed])).toHaveLength(1);
  });

  it("asks in the job which changes a pull request carries, for itself and for every other open one", () => {
    const lower = { pr: 1572, draft: false, files: adds(["20261223140000_family_days.sql"]), comments: [] };
    const queued = { again: false, pr: 1900, sha: CARRIER, comments: [], files: adds([LIBRARY]), others: [lower] };
    expect(waitsInQueue({ ...queued, pull: { draft: false, body: "Carries database changes: #1602" } })).toEqual([]);
    expect(waitsInQueue({ ...queued, pull: { draft: false, body: "One change." } })).toHaveLength(1);
    expect(SCRIPT).toContain("carries: carriedPullRequests(known.pull.body).prs");
    expect(SCRIPT).toContain("carries: carriedPullRequests(pull.body).prs,");
  });
});

describe("Group check 8: while the repository is private the job starts nothing, as today", () => {
  it("does not start a carrier while GitHub says the repository is private", () => {
    const facts = carrier();
    facts.repo.private = true;
    expect(readyToStart(facts).ready).toBe(false);
    expect(checkGroup(facts).migrations).toBeNull();
  });

  it("starts a ready carrier while it is public, once for each commit and never as a draft", () => {
    expect(readyToStart(carrier())).toEqual({ ready: true, reasons: [] });
    const draft = carrier();
    draft.pull.draft = true;
    expect(readyToStart(draft).ready).toBe(false);
  });
});

describe("What the job writes when a group never reached production", () => {
  const run = { migrations: FIVE, live: null, failed: "", sha: CARRIER, runUrl: RUN };

  it("lists the whole group after a dry run by hand", () => {
    const text = groupReportText({ ...run, jobStatus: "success", pushOutcome: "skipped", dryRun: true });
    expect(text).toContain("dry run only");
    for (const name of FIVE) expect(text).toContain(`\`${name}\``);
    expect(alreadyTried([botSays(text)], CARRIER)).toBe(false);
  });

  it("says it stopped, or stood aside, before touching production", () => {
    expect(groupReportText({ ...run, jobStatus: "failure", pushOutcome: "skipped", dryRun: false })).toContain("stopped before touching production");
    expect(groupReportText({ ...run, jobStatus: "failure", pushOutcome: "skipped", dryRun: false, waited: true })).toContain("stood aside");
  });

  it("says all are live but a check after the push failed, without calling it half applied", () => {
    const text = groupReportText({ ...run, jobStatus: "failure", pushOutcome: "success", afterOutcome: "failure", dryRun: false, live: FIVE });
    expect(text).toMatch(/^Promote migration pushed `/);
    expect(text).toContain(`\nLive from ${CARRIER}: `);
    expect(text).not.toContain("may hold part");
  });
});
