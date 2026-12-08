#!/usr/bin/env node
/**
 * Reads Rahat's code and writes what the product map knows FROM THE CODE
 * ALONE: every screen (a page route), where each one leads (links, redirects
 * and pushes), the checks that decide who may open it, and the actions and
 * API routes it calls (docs/product-map.md).
 *
 * Nothing here is taken from a plan or a document. The plain words a person
 * reads on the map live beside this, in docs/product-map/screens.json, and
 * the test scripts/product-map/map.test.ts fails when either falls out of
 * step with the code.
 *
 * How it reads: a screen is app/**\/page.tsx. Its code is that file, the
 * layouts above it, and every file of this repository they import, followed
 * import by import. In those files it looks for href="…", redirect(…),
 * router.push(…) and the like, for calls to the functions that refuse a
 * person (notFound, requireAdminSchool, registersIKeep …), for server
 * actions imported from app/actions, and for fetch("/api/…"). A link written
 * with ${…} becomes a route pattern ("/[school]/students/*") and is matched
 * to a screen. A link held in a variable is listed as "computed".
 *
 *   node scripts/product-map/extract.mjs          writes docs/product-map/code-facts.json
 *   node scripts/product-map/extract.mjs --check  exits 1 if that file is stale
 *
 * Plain Node, no dependencies, and no timestamps, so the output only changes
 * when the code does.
 */

import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const OUT = path.join(ROOT, "docs/product-map/code-facts.json");

/** The functions whose call decides whether a person may open a screen. */
const GATES = [
  "notFound",
  "redirect",
  "requireAdminSchool",
  "isAdminOf",
  "staffForPage",
  // Who takes a Section's attendance register, as the database answers (lib/attendance/takers.ts).
  "registersIKeep",
  "registersITakeToday",
  "requireRole",
  "roleSatisfies",
  "isAdminRole",
  "schoolBySlug",
  "staffRoleIn",
  "currentSchoolId",
  "currentSchool",
  "destinationFor",
];

const rel = (abs) => path.relative(ROOT, abs).split(path.sep).join("/");

function walk(dir, out = []) {
  for (const name of readdirSync(dir).sort()) {
    const abs = path.join(dir, name);
    if (statSync(abs).isDirectory()) walk(abs, out);
    else out.push(abs);
  }
  return out;
}

/** "app/[school]/students/page.tsx" -> "/[school]/students"; route groups like (marketing) are not in the address. */
function routeOf(file) {
  const parts = rel(file).split("/").slice(1, -1).filter((p) => !/^\(.*\)$/.test(p));
  return "/" + parts.join("/");
}

/** The layouts above a page, outermost first. */
function layoutsOf(file) {
  const out = [];
  let dir = path.dirname(file);
  const appDir = path.join(ROOT, "app");
  while (dir.startsWith(appDir)) {
    const layout = path.join(dir, "layout.tsx");
    if (existsSync(layout) && layout !== file) out.unshift(layout);
    if (dir === appDir) break;
    dir = path.dirname(dir);
  }
  return out;
}

function resolveImport(fromFile, spec) {
  let base;
  if (spec.startsWith("@/")) base = path.join(ROOT, spec.slice(2));
  else if (spec.startsWith(".")) base = path.resolve(path.dirname(fromFile), spec);
  else return null;
  for (const candidate of [base, `${base}.tsx`, `${base}.ts`, path.join(base, "index.tsx"), path.join(base, "index.ts")]) {
    if (existsSync(candidate) && statSync(candidate).isFile() && /\.(tsx?|mjs)$/.test(candidate)) return candidate;
  }
  return null;
}

const IMPORT_RE = /(?:import|export)\s[^;]*?\sfrom\s+["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)/g;

/** Every repository file a set of entry files reaches through its imports. */
function closure(entries) {
  const seen = new Set();
  const stack = [...entries];
  while (stack.length) {
    const file = stack.pop();
    if (seen.has(file)) continue;
    seen.add(file);
    const src = readFileSync(file, "utf8");
    for (const m of src.matchAll(IMPORT_RE)) {
      const target = resolveImport(file, m[1] ?? m[2]);
      if (target && !target.includes(`${path.sep}node_modules${path.sep}`) && !/\.test\.tsx?$/.test(target)) stack.push(target);
    }
  }
  return [...seen].sort();
}

/** Comments out, so a link or a gate named in a comment is not counted. Keeps line numbers. */
function stripComments(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "))
    .replace(/(^|[^:"'`\\])\/\/[^\n]*/g, (m, lead) => lead + " ".repeat(m.length - lead.length))
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, (m) => m.replace(/[^\n]/g, " "));
}

function lineOf(src, index) {
  return src.slice(0, index).split("\n").length;
}

/** A written address as a route pattern: ${…} becomes *, the query and the hash go. */
function patternOf(raw) {
  let p = raw.replace(/\$\{[^}]*\}/g, "*").split("?")[0].split("#")[0];
  if (!p.startsWith("/")) return null;
  if (p.length > 1 && p.endsWith("/")) p = p.slice(0, -1);
  return p;
}

const LINK_RES = [
  { kind: "link", re: /\bhref=\{?\s*(["'`])((?:(?!\1)[\s\S])*?)\1/g },
  { kind: "redirect", re: /\bredirect\(\s*(["'`])((?:(?!\1)[\s\S])*?)\1/g },
  { kind: "push", re: /\brouter\.(?:push|replace)\(\s*(["'`])((?:(?!\1)[\s\S])*?)\1/g },
  { kind: "assign", re: /\blocation\.(?:assign|replace)\(\s*(["'`])((?:(?!\1)[\s\S])*?)\1/g },
];
const COMPUTED_RES = [
  { kind: "link", re: /\bhref=\{\s*([A-Za-z_$][\w$.]*)\s*\}/g },
  { kind: "redirect", re: /\bredirect\(\s*([A-Za-z_$][\w$.]*(?:\([^)]*\))?)\s*\)/g },
  { kind: "push", re: /\brouter\.(?:push|replace)\(\s*([A-Za-z_$][\w$.]*(?:\([^)]*\))?)\s*\)/g },
  { kind: "assign", re: /\blocation\.(?:assign|replace)\(\s*([A-Za-z_$][\w$.]*(?:\([^)]*\))?)\s*\)/g },
];

/** A file's own `const name = "…"` or `const name = \`…\``, so a link built from a base address can be followed. */
function constantsOf(src) {
  const out = new Map();
  for (const m of src.matchAll(/\bconst\s+([A-Za-z_$][\w$]*)\s*=\s*(["'`])((?:(?!\2)[^\n])*?)\2\s*;/g)) {
    if (!out.has(m[1])) out.set(m[1], m[3]);
  }
  return out;
}

/** "${base}/session" with base = "/${found.slug}/admin" becomes "/${found.slug}/admin/session". One level only. */
function expand(value, constants) {
  return value.replace(/^\$\{\s*([A-Za-z_$][\w$]*)\s*\}/, (whole, name) => (constants.has(name) ? constants.get(name) : whole));
}

/** An image, a document or another file served as it is, not a screen. */
const isAsset = (value) => /\.(webp|png|jpe?g|gif|svg|ico|pdf|txt|xml|json|webmanifest)(\?|#|$)/i.test(value);

function factsOfFile(file) {
  const raw = readFileSync(file, "utf8");
  const src = stripComments(raw);
  const constants = constantsOf(src);
  const where = (index) => `${rel(file)}:${lineOf(src, index)}`;
  const links = [];
  for (const { kind, re } of LINK_RES) {
    for (const m of src.matchAll(re)) {
      const value = expand(m[2].trim(), constants);
      if (!value || value.startsWith("#") || /^(mailto:|tel:)/.test(value) || isAsset(value)) continue;
      if (/^https?:/.test(value)) {
        links.push({ kind, to: value, external: true, at: where(m.index) });
        continue;
      }
      const pattern = patternOf(value);
      // An address built on a value passed in (a component's prop) cannot be read here.
      if (pattern === null) links.push({ kind, computed: value, at: where(m.index) });
      else links.push({ kind, written: value, pattern, at: where(m.index) });
    }
  }
  for (const { kind, re } of COMPUTED_RES) {
    for (const m of src.matchAll(re)) {
      const name = m[1];
      const known = constants.get(name);
      if (known !== undefined && !isAsset(known)) {
        const value = expand(known, constants);
        links.push({ kind, written: value, via: name, pattern: patternOf(value), at: where(m.index) });
      } else {
        links.push({ kind, computed: name, at: where(m.index) });
      }
    }
  }
  const gates = [];
  for (const name of GATES) {
    const re = new RegExp(`\\b${name}\\(`, "g");
    for (const m of src.matchAll(re)) {
      // The definition of a gate is not a use of it.
      const before = src.slice(Math.max(0, m.index - 40), m.index);
      if (/(function|const|export const)\s+$/.test(before) || /\bfunction\s*$/.test(before)) continue;
      gates.push({ gate: name, at: where(m.index) });
    }
  }
  const actions = [];
  for (const m of src.matchAll(/import\s*\{([^}]*)\}\s*from\s*["']@\/app\/actions\/([\w-]+)["']/g)) {
    for (const name of m[1].split(",").map((s) => s.replace(/\btype\b/, "").trim().split(/\s+as\s+/)[0]).filter(Boolean)) {
      actions.push({ action: `${m[2]}.${name}`, at: where(m.index) });
    }
  }
  const api = [];
  for (const m of src.matchAll(/\bfetch\(\s*(["'`])(\/api\/[^"'`]*)\1/g)) api.push({ route: patternOf(m[2]), at: where(m.index) });
  return { links, gates, actions, api };
}

/** Whether a written pattern can be this screen's address: a * stands for any one segment. */
function matches(pattern, route) {
  const a = pattern.split("/").filter(Boolean);
  const b = route.split("/").filter(Boolean);
  for (let i = 0; i < b.length; i++) {
    const seg = b[i];
    if (/^\[\.\.\..+\]$/.test(seg)) return a.length > i;
    if (i >= a.length) return false;
    if (/^\[.+\]$/.test(seg)) continue;
    if (a[i] === "*" || a[i] === seg) continue;
    return false;
  }
  return a.length === b.length;
}

/**
 * The screens a written pattern can reach. A * written where the routes have
 * both fixed and changing segments (the set-up areas, or a school's address
 * beside the website's pages) can reach several; all are listed, and the plain
 * words in screens.json say which one the code means. The catch-all
 * "this page doesn't exist" counts only when nothing else matches.
 */
function resolveTargets(pattern, routes) {
  if (!pattern) return [];
  let found = routes.filter((r) => matches(pattern, r) && !r.includes("[..."));
  if (!found.length) found = routes.filter((r) => matches(pattern, r));
  // A segment written out ("/our-journey", "/admin/classes") is that page,
  // not a changing segment that happens to accept it.
  const fixedAsChanging = (r) => {
    const a = pattern.split("/").filter(Boolean);
    return r.split("/").filter(Boolean).filter((seg, i) => /^\[/.test(seg) && a[i] !== undefined && a[i] !== "*").length;
  };
  const best = Math.min(...found.map(fixedAsChanging));
  return found.filter((r) => fixedAsChanging(r) === best).sort();
}

export function extract() {
  const pages = walk(path.join(ROOT, "app")).filter((f) => f.endsWith(`${path.sep}page.tsx`));
  const routes = pages.map(routeOf);
  const cache = new Map();
  const factsOf = (f) => {
    if (!cache.has(f)) cache.set(f, factsOfFile(f));
    return cache.get(f);
  };
  const screens = pages.map((file) => {
    const layouts = layoutsOf(file);
    const ownFiles = closure([file]);
    const layoutFiles = closure(layouts).filter((f) => !ownFiles.includes(f));
    const collect = (files, from) =>
      files.flatMap((f) => {
        const facts = factsOf(f);
        return [
          ...facts.links.map((l) => ({ ...l, from })),
          ...facts.gates.map((g) => ({ ...g, from })),
          ...facts.actions.map((a) => ({ ...a, from })),
          ...facts.api.map((a) => ({ ...a, from })),
        ];
      });
    const items = [...collect(ownFiles, "screen"), ...collect(layoutFiles, "layout")];
    const links = items
      .filter((i) => "kind" in i)
      .map((l) => (l.pattern ? { ...l, targets: resolveTargets(l.pattern, routes) } : l));
    return {
      route: routeOf(file),
      file: rel(file),
      layouts: layouts.map(rel),
      links,
      gates: items.filter((i) => "gate" in i),
      actions: items.filter((i) => "action" in i),
      api: items.filter((i) => "route" in i && !("kind" in i)),
    };
  });
  return { generatedBy: "scripts/product-map/extract.mjs", screens };
}

function serialize(facts) {
  return JSON.stringify(facts, null, 1) + "\n";
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const text = serialize(extract());
  if (process.argv.includes("--check")) {
    const current = existsSync(OUT) ? readFileSync(OUT, "utf8") : "";
    if (current !== text) {
      console.error("docs/product-map/code-facts.json is out of date. Run: node scripts/product-map/extract.mjs");
      process.exit(1);
    }
    console.log("docs/product-map/code-facts.json is up to date.");
  } else {
    writeFileSync(OUT, text);
    const facts = JSON.parse(text);
    console.log(`Wrote ${facts.screens.length} screens to ${rel(OUT)}.`);
  }
}

export { serialize };
