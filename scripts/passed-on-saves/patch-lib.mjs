// A one-line fix to how Next.js 15.5 passes a save on to the page that can keep it (#2003).
//
// The bug: a save (a server action) is sent to whatever page the browser is on
// at that moment. When a person has already pressed another page, that page's
// code may not hold the save, so Next.js passes it on to "the first" place
// whose code does. That first place can be an API route (app/api/.../route.ts)
// that merely shares some code with the save, and an API route cannot run one:
// it refuses, Next.js answers "200 {}", and the save is gone without a word.
// The clock's route alone (app/api/clock/tasks) stood first for about half of
// Rahat's saves. The fix skips API routes, so a save is passed on to a page.
//
// It is made in the installed packages, after every install and before every
// build, like the React fix (scripts/react-ping, whose Next.js version it
// shares). It goes away with a Next.js whose own selectWorkerForForwarding
// (dist/server/app-render/action-utils.js) no longer picks an API route.
//
// Everything is exact on purpose: a missing copy or a changed line stops the
// install or the build, so an update can never drop the fix unnoticed.

/** Every copy of the line Next.js ships, from node_modules/next/dist. */
export const FILES = [
  ...["", "-turbo", "-experimental", "-turbo-experimental"].flatMap((kind) =>
    ["dev", "prod"].map((mode) => `compiled/next-server/app-page${kind}.runtime.${mode}.js`)),
  "server/app-render/action-utils.js",
  "esm/server/app-render/action-utils.js",
];

// The line as the built files write it, and as the plain files do. The first
// group is what stands before it, the second the list of places.
const FAULTY = [
  /(if\(([\w$]+)&&!\2\[[\w$]+\]\)\{return [\w$]+=)Object\.keys\(\2\)\[0\]/g,
  /(return denormalizeWorkerPageName\()Object\.keys\((workers)\)\[0\]/g,
];
const FIXED = /\(Object\.keys\(([\w$]+)\)\.find\(\(name\) => !name\.endsWith\("\/route"\)\) \|\| Object\.keys\(\1\)\[0\]\)/g;

/** The file's words with the fix in, or null when they already hold it. Throws when the line is not exactly as expected. */
export function patchSource(source, name) {
  const faulty = FAULTY.flatMap((pattern) => [...source.matchAll(pattern)]);
  const fixed = [...source.matchAll(FIXED)];
  if (faulty.length === 0 && fixed.length === 1) return null;
  if (faulty.length !== 1 || fixed.length !== 0) {
    throw new Error(`Fix for passed-on saves (#2003): ${name} does not hold the expected line exactly once, so nothing was changed. See scripts/passed-on-saves/patch-lib.mjs.`);
  }
  const [match] = faulty;
  const [whole, before, places] = match;
  const pick = `(Object.keys(${places}).find((name) => !name.endsWith("/route")) || Object.keys(${places})[0])`;
  return source.slice(0, match.index) + before + pick + source.slice(match.index + whole.length);
}
