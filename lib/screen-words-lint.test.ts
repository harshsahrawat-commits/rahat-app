// The owner's two wording rules as checks: buttons and labels are one or two
// words, and a screen says substitution, never cover (lib/screen-words-lint.ts).
// The first part tests the reader on made-up screens; the last part reads
// every screen of Rahat and compares it with lib/screen-words-baseline.json,
// the old words the sweep has not reached yet. After fixing old words, or
// when a pull request keeps a three-word form with a marker, refresh the list:
//   UPDATE_WORDS_BASELINE=1 npx vitest run lib/screen-words-lint.test.ts

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  compareWithBaseline,
  countWords,
  findCoverWords,
  findLongControlWords,
  toWordList,
  type WordList,
} from "./screen-words-lint";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BASELINE = path.join(REPO_ROOT, "lib/screen-words-baseline.json");

const long = (src: string, files: Record<string, string> = {}) =>
  findLongControlWords("app/x/Screen.tsx", src, (p) => files[p]).map((h) => h.text);
const cover = (src: string) => findCoverWords("app/x/Screen.tsx", src).map((h) => h.text);

describe("Buttons and labels are one or two words", () => {
  it("a new 'Send to the principal' button fails, and 'Approve' passes", () => {
    expect(long(`<PrimaryButton onClick={go}>Send to the principal</PrimaryButton>`)).toEqual(["Send to the principal"]);
    expect(long(`<button type="submit">Approve</button>`)).toEqual([]);
  });

  it("'Decline & email' counts as two words, because & is not a word", () => {
    expect(countWords("Decline & email")).toBe(2);
    expect(long(`<SecondaryButton>Decline & email</SecondaryButton>`)).toEqual([]);
  });

  it("a field label 'Date of birth' fails, whether written on the field or in a label", () => {
    expect(long(`<TextField id="dob" label="Date of birth" />`)).toEqual(["Date of birth"]);
    expect(long(`<label htmlFor="dob">Date of birth</label>`)).toEqual(["Date of birth"]);
  });

  it("'(optional)', a count and a child's name in {…} are not words", () => {
    expect(long(`<TextField label="Phone (optional)" />`)).toEqual([]);
    expect(long(`<TextButton>Remove {child.name}</TextButton>`)).toEqual([]);
    expect(long(`<summary>Absent (3)</summary>`)).toEqual([]);
  });

  it("words kept in the screen's copy file are read from there", () => {
    const files = { "app/x/copy.ts": `export const WORDS = { send: "Send it to the office", save: "Save" } as const;` };
    const screen = `import { WORDS } from "./copy";\nconst w = WORDS;\nexport function S() { return <><PrimaryButton>{w.send}</PrimaryButton><button>{w.save}</button></>; }`;
    expect(long(screen, files)).toEqual(["Send it to the office"]);
  });

  it("a link, a fold-open line and a menu option follow the rule too", () => {
    expect(long(`<Link href="/x">See all the Sections</Link>`)).toEqual(["See all the Sections"]);
    expect(long(`<summary>Show the older ones</summary>`)).toEqual(["Show the older ones"]);
    expect(long(`<option value="a">Every Class this term</option>`)).toEqual(["Every Class this term"]);
  });

  it("a three-word form passes only with a marker that gives its reason", () => {
    expect(long(`{/* button-words-allow: the email is sent, so the word says so */}\n<PrimaryButton>Decline and email</PrimaryButton>`)).toEqual([]);
    expect(long(`{/* button-words-allow: */}\n<PrimaryButton>Decline and email</PrimaryButton>`)).toEqual(["Decline and email"]);
  });

  it("a marker's reason must be inside its comment, and a marker speaks only for its own button", () => {
    expect(long(`<PrimaryButton>{/* button-words-allow: */}Decline and email</PrimaryButton>`)).toEqual(["Decline and email"]);
    expect(long(`<PrimaryButton>Decline and email</PrimaryButton>{/* button-words-allow: the email is sent */}\n<SecondaryButton>Send to the principal</SecondaryButton>`)).toEqual(["Send to the principal"]);
  });

  it("a marker on the copy entry lets a three-word button through, in the same file too", () => {
    const screen = `const W = {\n  decline: "Decline and email", // button-words-allow: the email is sent, so it says so\n};\nexport const B = () => <PrimaryButton>{W.decline}</PrimaryButton>;`;
    expect(long(screen)).toEqual([]);
  });

  it("both words of a 'Saving…' choice and the words inside a <span> are read", () => {
    expect(long(`<PrimaryButton>{pending ? "Saving…" : "Send to the principal"}</PrimaryButton>`)).toEqual(["Send to the principal"]);
    expect(long(`<PrimaryButton><span>Send to the principal</span></PrimaryButton>`)).toEqual(["Send to the principal"]);
    expect(long(`<ConfirmButton confirmLabel="Yes, remove them all">Remove</ConfirmButton>`)).toEqual(["Yes, remove them all"]);
  });

  it("two functions that each have their own 'const t' are not mixed up", () => {
    expect(long(`function B() { const t = "Save"; return <button>{t}</button>; }\nfunction A() { const t = "Send to the principal"; return null; }`)).toEqual([]);
  });

  it("an arrow written as &larr; is not a word", () => {
    expect(long(`<Link href="/x">&larr; Back home</Link>`)).toEqual([]);
  });

  it("a sentence in a paragraph is not a button and is left alone", () => {
    expect(long(`<p>Choose a Section to see its attendance register.</p>`)).toEqual([]);
  });
});

describe("A screen says substitution, never cover", () => {
  it("a new 'Arrange cover' button fails, and 'Substitution' passes", () => {
    expect(cover(`<PrimaryButton>Arrange cover</PrimaryButton>`)).toEqual(["Arrange cover"]);
    expect(cover(`<PrimaryButton>Substitution</PrimaryButton>`)).toEqual([]);
  });

  it("a message that says 'Mrs Rao will cover 8-B' fails", () => {
    expect(cover("const m = `Mrs Rao will cover ${section}`;")).toEqual(["Mrs Rao will cover"]);
  });

  it("the old code names stay: the /cover address, arrange_cover, object-cover and 'discover' pass", () => {
    expect(cover(`<Link href="/x/cover">Substitution</Link>`)).toEqual([]);
    expect(cover(`const r = await supabase.rpc("arrange_cover");`)).toEqual([]);
    expect(cover(`<img className="object-cover w-full" alt="" />`)).toEqual([]);
    expect(cover(`const kind = "cover";`)).toEqual([]);
    expect(cover(`<p>Discover what Rahat does.</p>`)).toEqual([]);
    expect(cover(`import { coverSlots } from "./cover/slots";`)).toEqual([]);
  });

  it("log lines and database queries are never shown, so they are not read; a submit button's words are", () => {
    expect(cover(`console.error("[cover] arrange failed:", e);`)).toEqual([]);
    expect(cover(`await supabase.from("x").select("id, cover:cover_slots(id)");`)).toEqual([]);
    expect(cover(`<input type="submit" value="Arrange cover" />`)).toEqual(["Arrange cover"]);
  });

  it("'covers' in its everyday sense passes with a marker that gives its reason", () => {
    expect(cover(`// cover-word-allow: means "includes", not a substitution\nconst n = "This term covers Classes 1 to 5";`)).toEqual([]);
  });
});

describe("The baseline only shrinks", () => {
  it("an old long word on the list passes, a new one fails, and a fixed one must leave the list", () => {
    const baseline: WordList = { "a.tsx": ["Send to the principal"] };
    expect(compareWithBaseline({ "a.tsx": ["Send to the principal"] }, baseline)).toEqual({ added: [], fixed: [] });
    expect(compareWithBaseline({ "a.tsx": ["Send to the principal", "Mark all present now"] }, baseline).added).toEqual(['a.tsx: "Mark all present now"']);
    expect(compareWithBaseline({}, baseline).fixed).toEqual(['a.tsx: "Send to the principal"']);
  });
});

/** Tracked screen code: the school app and its shared parts, not the public website, which keeps its own rule. */
function screenFiles(exts: RegExp): string[] {
  const out = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "--", "app", "components", "lib"], { cwd: REPO_ROOT, encoding: "utf8" });
  return out
    .split("\n")
    .filter((f) => exts.test(f))
    .filter((f) => !/\.test\.tsx?$|\.live\.test\.ts$|\.d\.ts$/.test(f))
    .filter((f) => !f.startsWith("app/(marketing)/") && !f.startsWith("app/(website-phone)/") && !f.startsWith("components/marketing/"));
}

const read = (p: string) => {
  const full = path.join(REPO_ROOT, p);
  return existsSync(full) ? readFileSync(full, "utf8") : undefined;
};

describe("Rahat's screens hold no new long button words and no new 'cover'", () => {
  const longNow = toWordList(screenFiles(/\.tsx$/).flatMap((f) => findLongControlWords(f, read(f) ?? "", read)));
  const coverNow = toWordList(screenFiles(/\.tsx?$/).flatMap((f) => findCoverWords(f, read(f) ?? "")));

  if (process.env.UPDATE_WORDS_BASELINE === "1") {
    writeFileSync(BASELINE, `${JSON.stringify({ longControlWords: longNow, cover: coverNow }, null, 2)}\n`);
  }
  const baseline = JSON.parse(readFileSync(BASELINE, "utf8")) as { longControlWords: WordList; cover: WordList };

  it("the scan reads the screens (so it cannot pass by reading nothing)", () => {
    expect(screenFiles(/\.tsx$/).length).toBeGreaterThan(200);
  });

  it("no button, link or label added since the baseline runs past two words", () => {
    const { added, fixed } = compareWithBaseline(longNow, baseline.longControlWords);
    expect(added, "Shorten these to one or two words, or add `button-words-allow: <reason>` beside one that needs three (CLAUDE.md)").toEqual([]);
    expect(fixed, "These old words are fixed: refresh the baseline (command at the top of this file)").toEqual([]);
  });

  it("no text added since the baseline says cover where substitution is meant", () => {
    const { added, fixed } = compareWithBaseline(coverNow, baseline.cover);
    expect(added, "Say substitution, never cover (CLAUDE.md); for 'cover' in another sense add `cover-word-allow: <reason>`").toEqual([]);
    expect(fixed, "These old words are fixed: refresh the baseline (command at the top of this file)").toEqual([]);
  });
});
