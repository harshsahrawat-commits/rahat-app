import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import {
  findAiCopy,
  normalizeAllowlistLine,
  type AiCopyHit,
} from "./brand-ai-lint";
import { ALLOWLIST } from "./brand-ai-allowlist";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/**
 * Customer-facing surfaces: the marketing site, the product UI with its shared
 * components, the parent surface, sign-in and sign-up, the legal pages, and the
 * root layout (its metadata is the browser-tab title and the link preview).
 * Everything else (server actions, lib internals, API/AI libs, docs, tests,
 * migrations) is out of scope — the rule governs claims a customer reads, so
 * internal code says "AI" freely and unmarked.
 *
 * Pathspecs are resolved with `git ls-files` so we only ever scan tracked
 * source, never node_modules or agent worktrees. NOTE: git pathspecs do NOT
 * support brace expansion (`*.{ts,tsx}`), so we use directory/file pathspecs
 * here and filter to .ts/.tsx in JS via SOURCE_EXT_RE below. (`git ls-files`
 * silently returns nothing for an unmatched brace glob — that bug once made
 * this scan vacuously pass, hence the explicit approach + the count assertion.)
 */
const CUSTOMER_FACING_PATHSPECS = [
  ":(literal)app/(marketing)",
  "components/marketing/**",
  // Product UI. The M1 re-pour moved it to app/[school]/; app/app/ now holds
  // only the redirector. Both are scanned so a teacher-facing "AI" in either is caught.
  "app/app/**",
  // `:(literal)` is load-bearing: in a git pathspec `[school]` is a character
  // class (one of s, c, h, o, l), so "app/[school]/**" matches NO file and the
  // whole product UI went unscanned while this test stayed green (issue #35).
  // A literal pathspec matches the folder by name, as a leading directory.
  ":(literal)app/[school]",
  // Shared product components: the app header, tour, tables — teacher-visible.
  "components/app/**",
  // The parent surface (slice 2b) — customer-facing in the most literal sense.
  "app/parent/**",
  // Server replies that screens show as they are: the class-list import and the
  // remark writer displayed the API's error text to the teacher (#184).
  "app/api/**",
  "app/sign-in/**",
  "app/sign-up/**",
  "app/not-found.tsx",
  "app/layout.tsx",
  "components/auth/**",
  "components/ui/**",
];

/** Only TypeScript/TSX sources carry displayed copy worth scanning. */
const SOURCE_EXT_RE = /\.tsx?$/;

/**
 * Excluded even inside the customer-facing dirs: test files (this file matches
 * "AI" all over the place on purpose) and any future internal-only helper that
 * earns a `*.internal.ts` name. Markdown docs and the AI libs (lib/draft-*,
 * lib/roster-*, lib/evals) are out of scope simply by not being listed in
 * CUSTOMER_FACING_PATHSPECS. app/api is listed: its error text reaches the
 * teacher's screen as it is (#184).
 */
const EXCLUDE_RE = /\.test\.tsx?$|\.internal\.tsx?$/;

/** The scannable tracked files one pathspec resolves to. */
function listScannableFiles(pathspec: string): string[] {
  // `git ls-files` honors .gitignore and pathspecs; it's the same file universe
  // CI checks out. The pathspecs use git's glob semantics (** included).
  const out = execFileSync("git", ["ls-files", "--", pathspec], {
    cwd: REPO_ROOT,
    encoding: "utf8",
  });
  return out
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean)
    .filter((f) => SOURCE_EXT_RE.test(f))
    .filter((f) => !EXCLUDE_RE.test(f));
}

/**
 * Pathspecs that resolve to no scannable file. Checked per entry because a
 * total-count floor cannot see one silent zero hiding behind the other entries.
 */
function unmatchedPathspecs(pathspecs: readonly string[]): string[] {
  return pathspecs.filter((spec) => listScannableFiles(spec).length === 0);
}

function listCustomerFacingFiles(): string[] {
  return [...new Set(CUSTOMER_FACING_PATHSPECS.flatMap(listScannableFiles))];
}

describe("findAiCopy — matcher correctness", () => {
  it("flags a standalone AI in JSX text", () => {
    const hits = findAiCopy(`<p>Powered by AI today.</p>`, "x.tsx");
    expect(hits.map((h) => h.match)).toEqual(["AI"]);
  });

  it("flags a standalone AI in a string literal", () => {
    const hits = findAiCopy(`const t = "Our AI does the rest";`, "x.tsx");
    expect(hits).toHaveLength(1);
  });

  it("flags lowercase and mixed case (case-insensitive)", () => {
    expect(findAiCopy(`<p>ai helps</p>`, "x.tsx")).toHaveLength(1);
    expect(findAiCopy(`<p>Ai helps</p>`, "x.tsx")).toHaveLength(1);
  });

  it("flags the spelled-with-periods A.I. form", () => {
    expect(findAiCopy(`<p>An A.I. assistant.</p>`, "x.tsx")).toHaveLength(1);
    expect(findAiCopy(`<p>a.i. assistant</p>`, "x.tsx")).toHaveLength(1);
  });

  // The whole point: never trip on a word that merely contains the letters.
  it("does NOT flag words containing the letters a-i", () => {
    const decoys = [
      "available",
      "email",
      "detail",
      "details",
      "maintain",
      "fail",
      "failed",
      "failing",
      "main",
      "chair",
      "captain",
      "again",
      "said",
      "training",
      "await",
      "obtained",
      "Mumbai",
      "straight",
      "waitlist",
      "paid",
    ];
    for (const word of decoys) {
      const src = `<p>The ${word} thing is the ${word}.</p>`;
      expect(findAiCopy(src, "x.tsx"), `false positive on "${word}"`).toEqual([]);
    }
  });

  it("does not flag AI inside comments", () => {
    expect(findAiCopy(`// uses the AI route here\nconst x = 1;`, "x.tsx")).toEqual([]);
    expect(findAiCopy(`/* AI note\n across lines */\nconst x = 1;`, "x.tsx")).toEqual([]);
  });

  it("does not flag AI in import specifiers / module paths", () => {
    expect(
      findAiCopy(`import { draftAiRemark } from "@/lib/ai/draft";`, "x.tsx"),
    ).toEqual([]);
    expect(
      findAiCopy(`export { runAi } from "./ai-feature";`, "x.tsx"),
    ).toEqual([]);
  });

  it("does not flag AI in structural attribute values (className/href/id)", () => {
    expect(findAiCopy(`<div className="ai-grid main" id="ai">`, "x.tsx")).toEqual([]);
    expect(findAiCopy(`<a href="/ai-import">link</a>`, "x.tsx")).toEqual([]);
  });

  it("DOES flag AI inside aria-label (read aloud to users)", () => {
    expect(
      findAiCopy(`<button aria-label="open AI panel">x</button>`, "x.tsx"),
    ).toHaveLength(1);
  });

  it("flags multiple hits on one line and records line numbers", () => {
    const src = `<p>fine</p>\n<p>AI then AI</p>`;
    const hits = findAiCopy(src, "x.tsx");
    expect(hits).toHaveLength(2);
    expect(hits.every((h) => h.line === 2)).toBe(true);
  });

  it("treats the inline brand-ai-allow marker as attestation", () => {
    const src = `const s = "AI export"; // brand-ai-allow: vendor product name`;
    expect(findAiCopy(src, "x.tsx")).toEqual([]);
  });

  it("treats an allowlist entry as attestation (normalized line)", () => {
    const line = `  const s = "the AI thing";`;
    const allow = new Set([normalizeAllowlistLine(line)]);
    expect(findAiCopy(line, "x.tsx", allow)).toEqual([]);
    // …but the same line is flagged when nothing attests to it.
    expect(findAiCopy(line, "x.tsx")).toHaveLength(1);
  });
});

/**
 * The build-failing scan. This is the gate: if any tracked customer-facing file
 * contains an UNMARKED standalone "AI" / "A.I." in displayed copy, the
 * assertion fails with a precise file:line list and CI ("Quality gates" → Test)
 * goes red. Marked mentions pass — the marker is what makes them deliberate.
 */
describe("brand guard — every customer-facing 'AI' carries the marker", () => {
  it("resolves every pathspec to at least one file", () => {
    expect(unmatchedPathspecs(CUSTOMER_FACING_PATHSPECS)).toEqual([]);
  });

  it("would have caught the unescaped [school] pathspec", () => {
    // The positive control for the guard above: the entry as it was written
    // before issue #35 matches nothing, and the guard names it.
    expect(unmatchedPathspecs(["app/layout.tsx", "app/[school]/**"])).toEqual([
      "app/[school]/**",
    ]);
  });

  it("scans the server replies a screen shows as they are (#184)", () => {
    const files = listCustomerFacingFiles();
    // Two routes whose error text the capture screen shows as it is. (The
    // roster parser and the remark writer left with the old class pages in
    // step 5a; step 5b brings the remark writer back on Sections.)
    expect(files).toContain("app/api/extract-document/route.ts");
    expect(files).toContain("app/api/ingest-resolve/route.ts");
    // An unmarked claim in a route's error reply is caught like one on a screen.
    expect(findAiCopy(`return err("Our AI is busy. Try again.", 503);`, "app/api/x/route.ts")).toHaveLength(1);
  });

  it("scans every customer-facing file and finds zero unmarked mentions", () => {
    const files = listCustomerFacingFiles();

    // Sanity floor: the pathspecs must resolve to a realistic set of files. A
    // near-empty list (e.g. a broken glob that silently matches nothing) would
    // make this test vacuously pass and stop guarding anything. The marketing
    // sections + layout alone are ~7 files; keep this floor well below today's
    // count but high enough to catch a glob regression.
    expect(files.length).toBeGreaterThanOrEqual(8);

    const allHits: AiCopyHit[] = [];
    for (const file of files) {
      const source = readFileSync(path.join(REPO_ROOT, file), "utf8");
      allHits.push(...findAiCopy(source, file, ALLOWLIST));
    }

    if (allHits.length > 0) {
      const report = allHits
        .map((h) => `  ${h.file}:${h.line}  "${h.match}"  ${h.text}`)
        .join("\n");
      throw new Error(
        `Unmarked "AI" in customer-facing copy (brand rule): every mention a ` +
          `customer reads must be a deliberate, founder-backed claim.\n` +
          `Found ${allHits.length} unmarked standalone "AI"/"A.I." ` +
          `occurrence(s):\n` +
          `${report}\n\n` +
          `Fix: if the claim is deliberate and the infrastructure genuinely ` +
          `backs it, add a "${"brand-ai-allow"}" marker in a comment on the ` +
          `line (or an entry in lib/brand-ai-allowlist.ts), stating the reason. ` +
          `If Rahat has not built what the copy claims, reword the copy instead.`,
      );
    }
  });
});
