import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// The Library page (docs/library.md, part 2). vitest here cannot render a
// page, so this reads the code, as app/[school]/fees/fee-pages.test.ts does.

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (...at: string[]) =>
  readFileSync(path.join(here, ...at), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/[^\n]*/g, "");
const page = read("page.tsx");
const action = read("..", "..", "actions", "library.ts");

describe("the Library page", () => {
  it("opens only for whoever keeps the library, as the database answers it, and is not found for anyone else", () => {
    expect(page).toMatch(/const actor = await libraryForPage\(school\);\s*if \(!actor\) notFound\(\);/);
    expect(read("..", "..", "..", "lib", "library", "reads.ts")).toMatch(/rpc\("schools_i_keep_library"\)/);
    expect(page + action).not.toMatch(/createAdminClient|service_role/);
  });

  it("every save opens the saved page as a full page load, so it shows without a reload", () => {
    expect(action).not.toMatch(/\bredirect\(/);
    expect(action).toMatch(/&n=\$\{saveMark\(\)\}/);
    // The page's own forms only search; every save is a SaveForm.
    for (const form of page.match(/<form\b[^>]*>/g) ?? []) expect(form).toMatch(/method="get"/);
  });

  it("check 1: the person comes first: Give stands only on the page of the child or member of staff whose books and late books it shows", () => {
    const card = page.slice(page.indexOf("function personCard"), page.indexOf("function copyCard"));
    expect(page.match(/action=\{giveBook/g)).toHaveLength(1);
    expect(card).toMatch(/action=\{giveBook/);
    expect(card.indexOf("W.has(")).toBeLessThan(card.indexOf("action={giveBook"));
    expect(card.indexOf("W.lateBooks(")).toBeLessThan(card.indexOf("action={giveBook"));
    expect(card.indexOf("<PersonBook")).toBeLessThan(card.indexOf("action={giveBook"));
  });

  it("the child's card says what they owe in late fees before Give, and a book is never refused for it", () => {
    const card = page.slice(page.indexOf("function personCard"), page.indexOf("function copyCard"));
    expect(card.indexOf("W.owes(")).toBeGreaterThan(-1);
    expect(card.indexOf("<OwedLateFee")).toBeLessThan(card.indexOf("action={giveBook"));
    expect(card).toMatch(/\{!person\.atSchool \|\| full \? \(/);
  });

  it("Owes adds up what is left of each late fee, and what a late book comes to so far stands on that very book", () => {
    expect(page).toMatch(/person\.lateFees\.reduce\(\(paise, f\) => paise \+ Math\.round\(f\.owed \* 100\), 0\) \/ 100/);
    expect(page).toMatch(/<PersonBook key=\{l\.id\} [^\n]*feeSoFar=\{person\.feeSoFar\.get\(l\.id\)\}/);
  });

  it("says what the family pays for a late book only before a child is given one: a member of staff pays none", () => {
    expect(page.match(/W\.feeIfLate/g)).toHaveLength(1);
    expect(page).toMatch(/\{lateFee && person\.who\.kind === "child" \? <p[^>]*>\{W\.feeIfLate\(lateFee\)\}/);
  });

  it("the Loan rules page is not found for anyone who does not keep the library", () => {
    expect(read("rules", "page.tsx")).toMatch(/const actor = await libraryForPage\(school\);\s*if \(!actor\) notFound\(\);/);
  });

  it("Paid is offered only where the library itself takes the money and the family has not said it is paid in Fees, and Waive only for a late fee nothing is paid of", () => {
    expect(page).toMatch(/fee\.inFees \|\| fee\.waiting \? \[\] : \[paid\]/);
    expect(page).toMatch(/!fee\.waiting && fee\.owed === fee\.amount \? \[waive\] : \[\]/);
  });

  it("Enter after a scanned number presses Give itself, never a copy in the list below it", () => {
    const give = page.match(/<SaveForm action=\{giveBook[\s\S]*?<\/SaveForm>/)![0];
    expect(give.match(/<Button type="submit"[^>]*>/)![0]).not.toMatch(/name=/);
    expect(give).toMatch(/<GiveDays /);
  });

  it("Late and All keep the person, the book or the words looked for", () => {
    expect(page).toMatch(/href=\{at\(\{ \.\.\.open, \.\.\.\(v === "all" \? \{ list: "all" \} : \{\}\) \}\)\}/);
  });

  it("shows the day a book is due and how late it is as the database gives them: the page only proposes a return date", () => {
    expect(page).not.toMatch(/Date\.parse|new Date/);
    expect(page.match(/addDays\([^)]*\)/g)).toEqual(["addDays(today, days)"]);
    expect(page).toMatch(/formatDate\(loan\.dueOn\)/);
    expect(page).toMatch(/W\.late\(loan\.daysLate\)/);
  });

  it("names the book of the last save from the loan itself, never from the address", () => {
    expect(page).not.toMatch(/W\.done\.\w+\([^)]*(ask|query|typed)/);
  });

  it("Mark lost sends the loan it stands beside, on a person's card and on a book's, and nothing else of the page marks a copy lost", () => {
    const lost = page.match(/<SaveForm action=\{markBookLost[\s\S]*?<\/SaveForm>/g) ?? [];
    expect(lost).toHaveLength(1);
    expect(lost[0]).toMatch(/name="copy" value=\{loan\.copyId\}/);
    expect(lost[0]).toMatch(/name="loan" value=\{loan\.id\}/);
  });

  it("a person the rules give no books reads that, never that one has to come back first", () => {
    expect(page).toMatch(/person\.limit === 0 \? W\.noneAllowed : W\.full/);
  });

  it("Which copy is it? says when the library has more copies than it shows", () => {
    expect(page).toMatch(/\{sameTitle\.more \? <li[^>]*>\{W\.whichMore\(which\.length\)\}<\/li> : null\}/);
  });
});
