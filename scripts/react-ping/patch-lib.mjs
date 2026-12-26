// A one-line fix to the copy of React that Next.js 15.5 carries inside it (#252).
//
// The bug: when a page's data arrives while React is still drawing that page,
// that copy of React forgets it arrived, and the new page waits for good: a
// link or a save appears to do nothing until something else on the page
// changes. React fixed it in "Fix useDeferredValue getting stuck",
// https://github.com/react/react/pull/36134 (commit c0d218f0), released in
// React 19.3.0: the arrival is written down, so React tries the page again.
// No Next.js 15 release carries that fix, so it is made here, when the
// packages are installed and again before a build. It goes away with the move
// to a Next.js whose own copy already has the fixed line: pingSuspendedRoot in
// its react-dom-client.production.js reads "? prepareFreshStack(root, 0) :
// (workInProgressRootPingedLanes |= pingedLanes)". The React version it is
// labelled with does not tell: Next.js 16.0.0 to 16.2.12 say 19.3.0-canary and
// still hold the faulty line.
//
// Everything is exact on purpose: another Next.js version, a missing copy or a
// changed line stops the install or the build, so an update can never drop the
// fix unnoticed.

import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

export const NEXT_VERSION = "15.5.31";

/** Every copy of React's page-drawing code that Next.js ships to a browser, from node_modules/next/dist/compiled. */
export const FILES = [
  "react-dom/cjs/react-dom-client.development.js",
  "react-dom/cjs/react-dom-client.production.js",
  "react-dom/cjs/react-dom-profiling.development.js",
  "react-dom/cjs/react-dom-profiling.profiling.js",
  "react-dom-experimental/cjs/react-dom-client.development.js",
  "react-dom-experimental/cjs/react-dom-client.production.js",
  "react-dom-experimental/cjs/react-dom-profiling.development.js",
  "react-dom-experimental/cjs/react-dom-profiling.profiling.js",
  "react-dom-experimental/cjs/react-dom-unstable_testing.development.js",
  "react-dom-experimental/cjs/react-dom-unstable_testing.production.js",
];

const RECORD = "(workInProgressRootPingedLanes |= pingedLanes)";

// The faulty line as the built files write it, and as the development files do.
const FAULTY = [
  /0 === \(executionContext & 2\) && prepareFreshStack\(root, 0\)/g,
  /\(executionContext & RenderContext\) === NoContext &&\s*prepareFreshStack\(root, 0\)/g,
];
const FIXED = /(?:0 === \(executionContext & 2\)|\(executionContext & RenderContext\) === NoContext) \? prepareFreshStack\(root, 0\) : \(workInProgressRootPingedLanes \|= pingedLanes\)/g;

/** The file's words with the fix in, or null when they already hold it. Throws when the line is not exactly as expected. */
export function patchSource(source, name) {
  const faulty = FAULTY.flatMap((pattern) => [...source.matchAll(pattern)]);
  const fixed = [...source.matchAll(FIXED)];
  if (faulty.length === 0 && fixed.length === 1) return null;
  if (faulty.length !== 1 || fixed.length !== 0) {
    throw new Error(`React fix for #252: ${name} does not hold the expected line exactly once, so nothing was changed. See scripts/react-ping/patch-lib.mjs.`);
  }
  const [match] = faulty;
  const condition = match[0].slice(0, match[0].lastIndexOf("&&")).trim();
  return source.slice(0, match.index) + `${condition} ? prepareFreshStack(root, 0) : ${RECORD}` + source.slice(match.index + match[0].length);
}

// The same line once a build has squeezed it: names are shortened, the shape stays.
const BUILT_FAULTY = /0==\(2&[\w$]+\)&&[\w$]+\([\w$]+,0\):([\w$]+)\|=([\w$]+)/;
const BUILT_FIXED = /0==\(2&[\w$]+\)\?[\w$]+\([\w$]+,0\):[\w$]+\|=[\w$]+/;

/** What is wrong with the scripts a build sends to the browser, or null when they carry the fix. */
export function builtProblem(scripts) {
  if (scripts.some((script) => BUILT_FAULTY.test(script))) {
    return "React fix for #252: the built scripts still hold the faulty line. The build cache has been dropped: build again.";
  }
  if (!scripts.some((script) => BUILT_FIXED.test(script))) {
    return "React fix for #252: the fixed line was not found in the built scripts, so the build cannot be trusted. See scripts/react-ping/patch-lib.mjs.";
  }
  return null;
}

/**
 * Drops the build cache once if it may date from before the fix. The cache
 * knows a package by its version alone, so it would ship the old line again.
 * The marker sits inside the cache folder, so it travels with the cache
 * (Vercel and the checks both restore it). Says whether anything was dropped.
 * The fix for waiting saves (#2031, scripts/queued-saves) has its own marker.
 */
export function clearOldCache(root, name = "react-fix-252") {
  const cache = path.join(root, ".next/cache");
  const marker = path.join(cache, name);
  if (existsSync(marker)) return false;
  const webpack = path.join(cache, "webpack");
  const dropped = existsSync(webpack);
  rmSync(webpack, { recursive: true, force: true });
  mkdirSync(cache, { recursive: true });
  writeFileSync(marker, `The build cache was made with this fix in place: ${name}.\n`);
  return dropped;
}
