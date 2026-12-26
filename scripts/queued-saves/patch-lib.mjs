// A three-line fix to the line in which Next.js 15.5 keeps saves waiting (#2031).
//
// The bug: in the browser, Next.js keeps one line for everything a person
// starts: pages they press and saves (server actions). A page pressed goes to
// the front and pushes out whatever was under way. When what it pushed out was
// also the last in the line, the line goes on calling that the last one, so the
// next save is put behind something that is no longer there and never leaves
// the browser, without a word. Two everyday orders do it: a page, another page,
// then Save; and a save, a page, then another save. The fix makes the page the
// last in the line when it takes the place of the last one.
//
// Next.js corrected it with these same three lines in version 16 (read in
// 16.5.3), and no Next.js 15 release has them, so they are put in here, after
// every install and before every build, like the React fix (scripts/react-ping,
// whose Next.js version it shares). They go away with the move to a Next.js
// whose own dispatchAction already holds them.
//
// The copies inside dist/compiled/next-server are left alone: they only draw a
// page on the server, where nobody presses anything.
//
// Everything is exact on purpose: a missing copy or a changed line stops the
// install or the build, so an update can never drop the fix unnoticed.

/** Every copy of the line a browser runs, from node_modules/next/dist. */
export const FILES = [
  "client/components/app-router-instance.js",
  "esm/client/components/app-router-instance.js",
];

const TAKES_OVER = "newAction.next = actionQueue.pending.next;";
const NOW_LAST = `
        if (actionQueue.last === actionQueue.pending) {
            actionQueue.last = newAction;
        }`;

/** The file's words with the fix in, or null when they already hold it. Throws when the line is not exactly as expected. */
export function patchSource(source, name) {
  const [before, after, ...more] = source.split(TAKES_OVER);
  if (after === undefined || more.length > 0) {
    throw new Error(`Fix for waiting saves (#2031): ${name} does not hold the expected line exactly once, so nothing was changed. See scripts/queued-saves/patch-lib.mjs.`);
  }
  if (after.startsWith(NOW_LAST)) return null;
  return before + TAKES_OVER + NOW_LAST + after;
}

// The same place once a build has squeezed it: names are shortened, the shape stays.
const BUILT_FAULTY = /[\w$]+\.next=([\w$]+)\.pending\.next,\1\.pending\.payload\.type/;
const BUILT_FIXED = /([\w$]+)\.next=([\w$]+)\.pending\.next,\2\.last===\2\.pending&&\(\2\.last=\1\)/;

/** What is wrong with the scripts a build sends to the browser, or null when they carry the fix. */
export function builtProblem(scripts) {
  if (scripts.some((script) => BUILT_FAULTY.test(script))) {
    return "Fix for waiting saves (#2031): the built scripts still hold the faulty line. The build cache has been dropped: build again.";
  }
  if (!scripts.some((script) => BUILT_FIXED.test(script))) {
    return "Fix for waiting saves (#2031): the fixed line was not found in the built scripts, so the build cannot be trusted. See scripts/queued-saves/patch-lib.mjs.";
  }
  return null;
}

/** The marker that says the build cache was made with this fix in place (clearOldCache in scripts/react-ping/patch-lib.mjs). */
export const MARKER = "waiting-saves-2031";
