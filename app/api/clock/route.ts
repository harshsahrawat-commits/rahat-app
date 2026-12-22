import { rahatOutcome, runRahatClock } from "@/lib/agent/clock";
import { clockAnswer as answer, clockRefusal } from "@/lib/clock-bearer";
import { documentsOutcome, runDocumentsClock } from "@/lib/documents/clock";
import { plannerClockHadWork, plannerOutcome, runPlannerClock } from "@/lib/calendar/planner-clock";
import { feedbackOutcome, runFeedbackClock } from "@/lib/feedback/clock";
import { feedbackPicturesHadWork, feedbackPicturesOutcome, runFeedbackPictureClock } from "@/lib/feedback/picture-clock";
import { habitsOutcome, runHabitsClock } from "@/lib/habits/clock";
import { memoryOutcome, runMemoryClock } from "@/lib/memory/clock";
import { patternsOutcome, runPatternsClock } from "@/lib/memory/patterns-clock";
import { patternTellingsHadWork, patternTellingsOutcome, runPatternTellingsClock } from "@/lib/memory/pattern-tellings-clock";
import { claudeNoteLines } from "@/lib/memory/note-lines";
import { noteLinesOutcome, runNoteLinesClock } from "@/lib/memory/note-lines-clock";
import { memoryCopy } from "@/lib/memory/operations";
import { productKey } from "@/lib/memory/copy.mjs";
import { creditHadWork, creditOutcome, readCredit, runCreditWatch } from "@/lib/memory/credit-watch";
import { claudeCreditHadWork, claudeCreditOutcome, runClaudeCreditWatch, takeClaudeOrganizations, takeClaudeRefusals } from "@/lib/claude-credit";
import { sendEmail } from "@/lib/email/resend";
import { recheckOutcome, runRecheckClock } from "@/lib/recheck/clock";
import { leaversOutcome, runLeaversClock } from "@/lib/leaving/clock";
import { formsClockHadWork, formsOutcome, runFormsClock } from "@/lib/parent/forms-clock";
import { runTransferClock, transferOutcome } from "@/lib/leaving/transfer-clock";
import { downloadFrom, fileSortOutcome, runFileSortClock } from "@/lib/leaving/file-sort-clock";
import { sortWorkingFile } from "@/lib/leaving/file-sort";
import { rahatFileInput, uploadInput } from "@/lib/leaving/file-sort-input";
import { fileServerPdf, printIssue } from "@/lib/documents/issuing";
import { readDocumentLook } from "@/lib/documents/look-read";
import { boardOutcome, runBoardClock } from "@/lib/board-circulars/watch";
import { firecrawlFile, firecrawlPage, takeFirecrawlRefusal } from "@/lib/board-circulars/firecrawl";
import { firecrawlCreditHadWork, firecrawlCreditOutcome, firecrawlCreditToKeep, readFirecrawlCredit, runFirecrawlCreditWatch } from "@/lib/board-circulars/firecrawl-credit";
import { readCircularPdf, readerOutcome, runReaderClock } from "@/lib/board-circulars/reader";
import { jevAsker } from "@/lib/jev/system-one";
import { boardCircularsEnabled, noteLinesEnabled } from "@/lib/feature-flags";
import { fileCopyOutcome, fileCopySettings, runFileCopyClock } from "@/lib/file-copy/clock";
import { requestsOutcome, runRequestsClock } from "@/lib/requests/clock";
import { createAdminClient } from "@/lib/supabase/admin";
import { handOnClockHadWork, handOnOutcome, runHandOnClock } from "@/lib/staff-page/hand-on-clock";
import { learnedOutcome, runLearnedClock } from "@/lib/staff-page/learned-clock";

/**
 * Rahat's clock (migration 20261031200000; docs/operations.md, "Rahat's
 * clock"). Once an hour the database's pg_cron job calls this address, and it
 * does the work nobody's visit would: memory's (lib/memory/clock.ts) and the
 * warning before Supermemory's credit runs out (lib/memory/credit-watch.ts), then
 * habits' nightly summary (lib/habits/clock.ts), then the nightly checks
 * behind a child's memory page (lib/memory/patterns-clock.ts) and telling
 * families what they found (lib/memory/pattern-tellings-clock.ts), then the nightly checks
 * behind Part B of a staff member's page (lib/staff-page/learned-clock.ts), then the Workspace's
 * Deleted list and unused uploads after 30 days (lib/documents/clock.ts),
 * then the year planners read in (lib/calendar/planner-clock.ts), then the
 * pictures that went with feedback, once past their last day (lib/feedback/picture-clock.ts),
 * then Rahat's chats after 30 days and its cards after 7
 * (lib/agent/clock.ts), then requests' upkeep and counters
 * (lib/requests/clock.ts), then the cards raised when the calendar changed
 * under a cover (lib/recheck/clock.ts), then a hand-over of an admin account
 * nobody finished (lib/staff-page/hand-on-clock.ts), then asking families to
 * check their child's details before an official form
 * (lib/parent/forms-clock.ts), then, once a day, CBSE's new
 * circulars (lib/board-circulars/watch.ts), the credit that check runs on
 * (lib/board-circulars/firecrawl-credit.ts) and, in the morning's first
 * hours, their two plain lines (lib/board-circulars/reader.ts), then the
 * fortnightly review of Feedback and ideas (lib/feedback/clock.ts), then
 * Rahat's sort of leavers' working files to the parts of their work
 * (lib/leaving/file-sort-clock.ts), then Rahat's short lines repeating
 * each new note on a child's page (lib/memory/note-lines-clock.ts), then,
 * last, the warning to the Rahat team when Claude refused any of these for
 * want of credit, or refused the key or the account (lib/claude-credit.ts),
 * each reported on its own.
 * Each run is one row in clock_runs, started before the work and finished
 * after it, so an admin can see that the clock is running.
 *
 * The bearer token is the whole of its security (lib/clock-bearer.ts):
 * RAHAT_CLOCK_SECRET is the same value Vault gives the database. Without one
 * of at least 32 characters it answers 503 and does nothing; a wrong one
 * answers 401. The answer carries counts only, and is never cached.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Memory stops starting new work after a minute and a half (RUN_BUDGET_MS),
// habits after 45 seconds more (HABITS_BUDGET_MS) and never later than
// STOP_STARTING_MS into the run, which leaves half a minute of the three for
// the last call to finish and the run to be recorded; the Workspace's few
// calls start only before that moment too. The database waits four.
export const maxDuration = 180;
const STOP_STARTING_MS = 150_000;

export async function POST(request: Request) {
  const runStarted = Date.now();
  const refused = clockRefusal(request, "clock");
  if (refused) return refused;

  let db: ReturnType<typeof createAdminClient>;
  try {
    db = createAdminClient();
  } catch (e) {
    console.error("[clock] no service-role client:", e instanceof Error ? e.message : "unknown error");
    return answer({ ok: false, error: "unconfigured" }, 503);
  }

  // The heartbeat first: a run that dies half-way still shows it started.
  const started = await db.from("clock_runs").insert({ summary: {} }).select("id").single();
  if (started.error) {
    console.error("[clock] recording the run's start failed:", started.error.code, started.error.message);
  }

  const memory = await runMemoryClock(db, memoryCopy());
  // The credit warning, right after memory's work so a refusal there is
  // emailed in the same hour: one read of today's runs, and once a day one
  // read of Supermemory's balance.
  const credit = await runCreditWatch(db, {
    key: productKey(process.env),
    outOfCredit: memory.outOfCredit,
    now: new Date(),
    env: process.env,
    read: (key) => readCredit(key),
    send: sendEmail,
  });
  // Saved at once, not only with the run's end: the next hour reads what this
  // one emailed from it, so a run that dies later must not send it again.
  if (started.data && creditHadWork(credit)) {
    const kept = await db.from("clock_runs").update({ summary: { credit } }).eq("id", started.data.id);
    if (kept.error) console.error("[clock] recording the credit warning failed:", kept.error.code, kept.error.message);
  }
  // Habits' night, beside memory's work and not inside it: each keeps its
  // own counts in the run's summary.
  const habits = await runHabitsClock(db, { stopBy: runStarted + STOP_STARTING_MS });
  // The nightly checks for a child's memory page: each child once a day,
  // plain code and a few quick calls, started only before the moment to stop.
  const patterns = await runPatternsClock(db, { stopBy: runStarted + STOP_STARTING_MS });
  // The lines those checks found, put to each child's family (directly, or
  // through the Class teacher's card): a few quick calls, right after them so
  // a line found tonight reaches the family tonight.
  const patternTellings = await runPatternTellingsClock(db, { stopBy: runStarted + STOP_STARTING_MS });
  // The nightly checks for Part B of a staff member's page: each person once
  // a day, plain code and a few quick calls, started only before the moment to stop.
  const learned = await runLearnedClock(db, { stopBy: runStarted + STOP_STARTING_MS });
  // The Workspace's 30 days: a few capped calls, after habits'.
  const documents = await runDocumentsClock(db, { stopBy: runStarted + STOP_STARTING_MS });
  // A year planner once read in (audit F-096): a few capped calls, after the Workspace's.
  const planners = await runPlannerClock(db, { stopBy: runStarted + STOP_STARTING_MS });
  // The pictures that went with feedback, past their last day: a few capped calls, after the planners'.
  const feedbackPictures = await runFeedbackPictureClock(db, { stopBy: runStarted + STOP_STARTING_MS });
  // Rahat's own records: one call, whatever the time left, since it is the
  // database's own work and quick.
  const rahat = await runRahatClock(db);
  // Requests' upkeep and counters: the database's work too, and quick.
  const requests = await runRequestsClock(db);
  const recheck = await runRecheckClock(db);
  // A leaver's working files, the day after her last day: one quick call.
  const leavers = await runLeaversClock(db);
  // A hand-over of an admin account its server did not finish, from fifteen
  // minutes after it: a handful a year, started only before the moment to stop.
  const handOns = await runHandOnClock(db, { copy: memoryCopy(), stopBy: runStarted + STOP_STARTING_MS });
  // Families asked to check their child's details before an official form (CBSE, the
  // transfer certificate): one quick call, whatever the time left.
  const forms = await runFormsClock(db);
  // A leaving child's progress record and cover page, from the evening of
  // the last day: a few prints at most, started only before the moment to stop.
  const transfer = await runTransferClock(db, {
    look: (schoolId) => readDocumentLook(db, schoolId),
    print: printIssue,
    file: fileServerPdf,
    stopBy: runStarted + STOP_STARTING_MS,
  });
  // CBSE's page, once a day from early morning in India; a few downloads at
  // most, started only before the run's moment to stop. Off until switched on
  // (boardCircularsEnabled), when it reports itself skipped.
  const circularsOn = boardCircularsEnabled();
  const board = circularsOn
    ? await runBoardClock(db, { fetchPage: firecrawlPage(), fetchFile: firecrawlFile(), now: () => new Date(), stopBy: runStarted + STOP_STARTING_MS })
    : { outcome: "skipped" as const, kept: 0, notFetched: 0 };
  // The credit that check runs on, read once a day right after it, so a
  // refusal or low credit is emailed the same morning.
  const firecrawlCredit = await runFirecrawlCreditWatch(db, {
    key: circularsOn ? process.env.FIRECRAWL_API_KEY?.trim() || null : null,
    refusal: takeFirecrawlRefusal(),
    now: new Date(),
    env: process.env,
    read: (key) => readFirecrawlCredit(key),
    send: sendEmail,
    stopBy: runStarted + STOP_STARTING_MS,
  });
  // Saved at once, as Supermemory's: CBSE's page is not asked for again today,
  // so a run that dies later must not lose the refusal, nor email it twice.
  const keptFirecrawl = firecrawlCreditToKeep(firecrawlCredit) ? { firecrawlCredit } : {};
  if (started.data && firecrawlCreditToKeep(firecrawlCredit)) {
    const kept = await db.from("clock_runs").update({ summary: { credit, ...keptFirecrawl } }).eq("id", started.data.id);
    if (kept.error) console.error("[clock] recording the Firecrawl credit warning failed:", kept.error.code, kept.error.message);
  }
  // Each new circular's two lines and judgments: a few Claude and JEV calls
  // in the morning's first hours, started only before the moment to stop.
  // JEV gets longer than a notice's five seconds: nobody waits on the clock.
  const boardReading = circularsOn
    ? await runReaderClock(db, {
        read: readCircularPdf,
        asker: jevAsker(process.env, fetch, undefined, 15_000),
        now: () => new Date(),
        stopBy: runStarted + STOP_STARTING_MS,
        // Ten seconds before the function is stopped, to record the run.
        endBy: runStarted + maxDuration * 1000 - 10_000,
      })
    : { read: 0, failed: 0, waiting: 0, misses: {}, trouble: null };
  // Saved at once, as the credit warning: later mornings count these tries, so
  // a run that dies later must not lose one Claude was paid for.
  if (started.data && Object.keys(boardReading.misses).length > 0) {
    const kept = await db.from("clock_runs").update({ summary: { credit, ...keptFirecrawl, boardReading } }).eq("id", started.data.id);
    if (kept.error) console.error("[clock] recording the circulars' failed tries failed:", kept.error.code, kept.error.message);
  }
  // The fortnightly review of feedback: one quick call to Anthropic's batches at most, so last.
  const feedback = await runFeedbackClock(db, { stopBy: runStarted + STOP_STARTING_MS });
  // The second copy of uploaded files (docs/second-copy-of-files-plan.md): up
  // to forty files an hour, started only before the moment to stop. Off until
  // the keys are set, when it reports itself skipped.
  const fileCopy = await runFileCopyClock({ settings: fileCopySettings(), stopBy: runStarted + STOP_STARTING_MS });
  // Leavers' working files, each to the part of her work it goes with: a few
  // Claude calls, started only before the moment to stop and never waited for
  // past ten seconds before the function is stopped, so near the end. Files left over
  // wait for the next hour; her last day is usually weeks away.
  const fileSort = await runFileSortClock(db, {
    sort: sortWorkingFile,
    readRahat: rahatFileInput,
    readUpload: uploadInput,
    download: downloadFrom(db),
    stopBy: runStarted + STOP_STARTING_MS,
    endBy: runStarted + maxDuration * 1000 - 10_000,
  });
  // Rahat's lines repeating new notes for the record: up to twenty Claude
  // calls, so after every quick part and the file sort, started only before
  // the moment to stop and never waited for past ten seconds before the
  // function is stopped. Off until switched on (noteLinesEnabled), when it
  // reports nothing read.
  const noteLines = noteLinesEnabled()
    ? await runNoteLinesClock(db, {
        reader: claudeNoteLines(),
        stopBy: runStarted + STOP_STARTING_MS,
        endBy: runStarted + maxDuration * 1000 - 10_000,
      })
    : { read: 0, lines: 0, dropped: 0, failed: 0, unreadable: 0, listFailed: false, usd: 0 };
  // Claude's refusals for want of credit, or of the key or the account,
  // whichever part met them, so after the last call to Claude: one email of
  // each kind to the Rahat team a day.
  // Whose account answered is kept with the run, so a refusal is never put down to another account.
  const claudeOrganizations = takeClaudeOrganizations();
  const claudeCredit = await runClaudeCreditWatch(db, {
    refused: takeClaudeRefusals(),
    organizations: claudeOrganizations,
    now: new Date(),
    env: process.env,
    send: sendEmail,
    // Five seconds before the function is stopped, to record the run.
    endBy: runStarted + maxDuration * 1000 - 5_000,
  });
  // The answer keeps counts only; the run's record keeps the circulars' ids
  // and those of the leavers' files Claude's service failed on.
  const boardCounts = { read: boardReading.read, failed: boardReading.failed, waiting: boardReading.waiting, trouble: boardReading.trouble };
  const { listFailed, sorted, notSure, failed, callsFailed, waiting, inputTokens, outputTokens } = fileSort;
  const fileSortCounts = { listFailed, sorted, notSure, failed, callsFailed, waiting, inputTokens, outputTokens };
  const firecrawlCounts = { checked: firecrawlCredit.checked, remaining: firecrawlCredit.remaining, emailed: firecrawlCredit.emailed };
  const outcome = runOutcome(
    memoryOutcome(memory),
    // The credit warning counts only in an hour it did something: most hours it has nothing to read or send.
    ...(creditHadWork(credit) ? [creditOutcome(credit)] : []),
    ...(claudeCreditHadWork(claudeCredit) ? [claudeCreditOutcome(claudeCredit)] : []),
    ...(firecrawlCreditHadWork(firecrawlCredit) ? [firecrawlCreditOutcome(firecrawlCredit)] : []),
    habitsOutcome(habits),
    // The checks count only in an hour they had children: after each child's
    // check for the day the list is empty, as the feedback review's idle hours.
    // An hour that ran out of time first still counts: children were waiting.
    ...(!patterns.behind && patterns.calls === 1 && patterns.children + patterns.failed + patterns.callsFailed === 0 ? [] : [patternsOutcome(patterns)]),
    // Telling families counts only in an hour it had lines or questions to withdraw, as the checks.
    ...(patternTellingsHadWork(patternTellings) ? [patternTellingsOutcome(patternTellings)] : []),
    // The lines count only in an hour they had notes, or could not list them.
    ...(!noteLines.listFailed && noteLines.read + noteLines.failed + noteLines.unreadable === 0 ? [] : [noteLinesOutcome(noteLines)]),
    // The copy counts only when it ran: switched off, it would turn a run whose every other part failed into a "partial".
    ...(fileCopy.skipped ? [] : [fileCopyOutcome(fileCopy)]),
    documentsOutcome(documents),
    // The planners count only in an hour they had pages: most hours there are none,
    // and an idle "ok" would turn a run whose every other part failed into a "partial".
    ...(plannerClockHadWork(planners) ? [plannerOutcome(planners)] : []),
    // The feedback pictures count only in an hour they had any, as the planners.
    ...(feedbackPicturesHadWork(feedbackPictures) ? [feedbackPicturesOutcome(feedbackPictures)] : []),
    rahatOutcome(rahat),
    requestsOutcome(requests),
    recheckOutcome(recheck),
    leaversOutcome(leavers),
    // The hand-overs count only in an hour that had one: most never do.
    ...(handOnClockHadWork(handOns) ? [handOnOutcome(handOns)] : []),
    // Asking families counts only in an hour it asked somebody or could not: most hours there is nobody.
    ...(formsClockHadWork(forms) ? [formsOutcome(forms)] : []),
    transferOutcome(transfer),
    // The circulars' parts count only when they ran: skipped (switched off,
    // outside the morning, or already done today) or with nothing to read,
    // they would turn a run whose every other part failed into a "partial".
    ...(board.outcome === "skipped" ? [] : [boardOutcome(board)]),
    ...(boardReading.read + boardReading.failed === 0 ? [] : [readerOutcome(boardReading)]),
    // The review of feedback counts only in an hour it had work: most hours
    // nothing is due or its batch is still running, and an idle "ok" would turn
    // a run whose every other part failed into a "partial", as the circulars'.
    ...(feedback.errors === 0 && (feedback.did === "nothing" || feedback.did === "skipped" || feedback.did === "running") ? [] : [feedbackOutcome(feedback)]),
    // The checks count only in an hour they had people: after each person's
    // check for the day the list is empty, as the feedback review's idle hours.
    ...(!learned.behind && learned.calls === 1 && learned.staff + learned.failed + learned.callsFailed === 0 ? [] : [learnedOutcome(learned)]),
    // The sort counts only in an hour it had files: most hours there are none,
    // and an idle "ok" would turn a run whose every other part failed into a "partial".
    ...(!fileSort.listFailed && fileSort.sorted + fileSort.notSure + fileSort.failed + fileSort.callsFailed === 0 ? [] : [fileSortOutcome(fileSort)]),
  );

  if (started.data) {
    const finished = await db
      .from("clock_runs")
      .update({ finished_at: new Date().toISOString(), outcome, summary: { memory, credit, habits, patterns, patternTellings, learned, noteLines, documents, planners, feedbackPictures, rahat, requests, recheck, leavers, handOns, forms, transfer, board, boardReading, feedback, fileSort, fileCopy, claudeCredit, claudeOrganizations, firecrawlCredit } })
      .eq("id", started.data.id);
    if (finished.error) {
      console.error("[clock] recording the run's end failed:", finished.error.code, finished.error.message);
    }
  }

  return answer({ ok: outcome !== "failed", outcome, memory, credit, habits, patterns, patternTellings, learned, noteLines, documents, planners, feedbackPictures, rahat, requests, recheck, leavers, handOns, forms, transfer, board, boardReading: boardCounts, feedback, fileSort: fileSortCounts, fileCopy, claudeCredit, firecrawlCredit: firecrawlCounts }, outcome === "failed" ? 500 : 200);
}

type Outcome = "ok" | "partial" | "failed";

/** One word for the run: failed only when every part failed, ok only when every part was. Not exported: a route file may export only what Next.js reads. */
function runOutcome(...parts: Outcome[]): Outcome {
  if (parts.every((p) => p === "failed")) return "failed";
  return parts.every((p) => p === "ok") ? "ok" : "partial";
}
