import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { drawnUnderLoadingScreen, redirectCalls } from "./page-redirect-lint";

// A page under a loading screen that sends a person on with redirect() is
// loaded a second time about a second later, which wipes what they typed
// (#1674; why in ./page-redirect-lint.ts).

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SCHOOL = new Set(["app/[school]", "app/[school]/admin"]);

describe("Which files are drawn under a loading screen", () => {
  it("a page of the school is, and so is one in a folder below it", () => {
    expect(drawnUnderLoadingScreen("app/[school]/marks/page.tsx", SCHOOL)).toBe(true);
    expect(drawnUnderLoadingScreen("app/[school]/timetable/sections/[sectionId]/page.tsx", SCHOOL)).toBe(true);
    expect(drawnUnderLoadingScreen("app/[school]/page.tsx", SCHOOL)).toBe(true);
  });

  it("the school's own layout is not: it sits outside its folder's loading screen", () => {
    expect(drawnUnderLoadingScreen("app/[school]/layout.tsx", SCHOOL)).toBe(false);
    expect(drawnUnderLoadingScreen("app/[school]/admin/layout.tsx", SCHOOL)).toBe(true);
  });

  it("a page with no loading screen above it, and a route handler, are not", () => {
    expect(drawnUnderLoadingScreen("app/app/page.tsx", SCHOOL)).toBe(false);
    expect(drawnUnderLoadingScreen("app/sign-in/team/code/page.tsx", SCHOOL)).toBe(false);
    expect(drawnUnderLoadingScreen("app/[school]/marks/export/route.ts", SCHOOL)).toBe(false);
  });

  it("shared code is, since any page can draw it", () => {
    expect(drawnUnderLoadingScreen("components/app/Anything.tsx", SCHOOL)).toBe(true);
    expect(drawnUnderLoadingScreen("lib/school/anything.ts", SCHOOL)).toBe(true);
  });
});

describe("Finding a redirect() in a file", () => {
  it("finds each call, under its own name or another", () => {
    const src = [
      'import { notFound, redirect as goTo } from "next/navigation";',
      "export default async function Page() {",
      "  if (one) goTo(`/a/${id}`);",
      "  notFound();",
      "}",
    ].join("\n");
    expect(redirectCalls(src)).toEqual([{ line: 3, text: "if (one) goTo(`/a/${id}`);" }]);
  });

  it("still finds a redirect() that follows a /* inside a string or a line comment", () => {
    const src = [
      'import { redirect } from "next/navigation";',
      '// see app/[school]/*',
      'const accept = "image/*";',
      'redirect("/x");',
      "/** a later comment */",
    ].join("\n");
    expect(redirectCalls(src).map((h) => h.line)).toEqual([4]);
  });

  it("finds permanentRedirect() too", () => {
    const src = 'import { permanentRedirect } from "next/navigation";\npermanentRedirect("/x");';
    expect(redirectCalls(src).map((h) => h.line)).toEqual([2]);
  });

  it("leaves alone a comment, another function called redirect, a server action and a marked line", () => {
    expect(redirectCalls('import { redirect } from "next/navigation";\n// redirect("/x") used to be here')).toEqual([]);
    expect(redirectCalls('import { redirect } from "./mine";\nredirect("/x");')).toEqual([]);
    expect(redirectCalls('"use server";\nimport { redirect } from "next/navigation";\nredirect("/x");')).toEqual([]);
    expect(
      redirectCalls('import { redirect } from "next/navigation";\nredirect("/x"); // page-redirect-allow: before any loading screen'),
    ).toEqual([]);
  });
});

describe("No page under a loading screen sends a person on with redirect() (#1674)", () => {
  // `git ls-files` lists only tracked source, never node_modules or a worktree.
  const tracked = execFileSync("git", ["ls-files", "app", "components", "lib"], { cwd: REPO_ROOT, encoding: "utf8" })
    .split("\n")
    .filter(Boolean);
  const loadingFolders = new Set(tracked.filter((f) => /\/loading\.(tsx|jsx|js)$/.test(f)).map((f) => path.posix.dirname(f)));
  const scanned = tracked.filter((f) => /\.(tsx?|jsx?)$/.test(f) && !/\.test\.tsx?$/.test(f) && drawnUnderLoadingScreen(f, loadingFolders));

  it("reads the school's loading screen and the files drawn under it", () => {
    expect(loadingFolders.has("app/[school]")).toBe(true);
    expect(scanned.length).toBeGreaterThan(500);
  });

  it("sends a person on in the browser instead (components/app/MoveOn.tsx), so nothing loads twice", () => {
    const hits = scanned.flatMap((file) =>
      redirectCalls(readFileSync(path.join(REPO_ROOT, file), "utf8")).map((h) => `${file}:${h.line}  ${h.text}`),
    );
    expect(hits).toEqual([]);
  });

  it("reaches the browser's part only through MoveOn, so a second press always sends the person again", () => {
    const direct = scanned.filter(
      (file) => file !== "components/app/MoveOn.tsx" && /from\s+["'][^"']*\/MoveOnNow["']/.test(readFileSync(path.join(REPO_ROOT, file), "utf8")),
    );
    expect(direct).toEqual([]);
  });
});
