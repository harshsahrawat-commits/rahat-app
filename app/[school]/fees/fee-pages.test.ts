import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// The fee pages (docs/fees.md, part 2) open only for whoever keeps fees at
// the school and the admin, through feesForPage() (lib/fees/reads.ts, tested
// in lib/fees/reads.test.ts), and a child's page lists only this session's
// choices and concessions, through onlyThisPlan() (lib/fees/this-plan.ts).
// vitest here cannot render a page, so this reads the code, as
// app/[school]/pay/pay-pages.test.ts does (#1505's review).

const here = path.dirname(fileURLToPath(import.meta.url));

function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\/[^\n]*/g, "");
}

const pages = {
  "Fees by Class": "page.tsx",
  "the Fee plan": path.join("plan", "page.tsx"),
  "a Section's fees": path.join("sections", "[sectionId]", "page.tsx"),
  "a child's fees": path.join("children", "[studentId]", "page.tsx"),
};
const src = (file: string) => stripComments(readFileSync(path.join(here, file), "utf8"));

describe("the fee pages", () => {
  for (const [name, file] of Object.entries(pages)) {
    it(`${name}: opens only through feesForPage(), and is not found for anyone else`, () => {
      expect(src(file), name).toMatch(/const actor = await feesForPage\(school\);\s*if \(!actor\) notFound\(\);/);
      expect(src(file), name).not.toMatch(/createAdminClient|service_role/);
    });
  }

  it("every save opens the saved page as a full page load, so it shows without a reload", () => {
    for (const file of ["fees-plan.ts", "fees-child.ts", "fees-tax.ts"]) {
      const action = stripComments(readFileSync(path.join(here, "..", "..", "actions", file), "utf8"));
      // No action sends the browser back itself (Next.js #252 leaves the page unredrawn);
      // each answers with an address that is new on every save.
      expect(action, file).not.toMatch(/\bredirect\(/);
      expect(action, file).toMatch(/&n=\$\{saveMark\(\)\}/);
    }
    for (const name of ["the Fee plan", "a child's fees"] as const) {
      const page = src(pages[name]);
      // Every form on the page is a SaveForm, which opens the address the save answers with.
      expect(page, name).not.toMatch(/<form\b/);
      expect(page, name).toMatch(/<SaveForm\b/);
    }
  });

  it("a child's fees: Kabir's page shows his choices and concessions of this session's plan only", () => {
    const page = src(pages["a child's fees"]);
    expect(page).toMatch(/const child = onlyThisPlan\(found, plan\);/);
    // Nothing on the page reads the unfiltered rows.
    expect(page).not.toMatch(/found\.(choices|concessions)/);
  });

  it("a child's fees: a leaving child's page reads the last day of this child and counts what is owed up to that same day (audit d55)", () => {
    const page = src(pages["a child's fees"]);
    // Who is leaving is read for the school, and the day taken for this page's child and no other.
    expect(page).toMatch(/readFeeLeavers\(actor\)/);
    expect(page).toMatch(/const lastDay = leavers\.get\(studentId\) \?\? null;/);
    // What is still owed is counted for the same child, up to that same day.
    expect(page).toMatch(/const leaverOwed = lastDay \? await readLeaverOwed\(actor, studentId, lastDay\) : null;/);
    // And the line drawn with that day and that sum (leaving-line.test.ts draws it).
    expect(page).toMatch(/<LeavingLine lastDay=\{lastDay\} owed=\{leaverOwed\} \/>/);
  });

  it("Fees not paid: every list, late, waiting and each earlier year's, draws each family's children with LateChildren, which puts a leaving child's last day beside the name (audit d55)", () => {
    const read = (file: string) => stripComments(readFileSync(path.join(here, "not-paid", file), "utf8"));
    const [page, table, earlier] = [read("page.tsx"), read("LateTable.tsx"), read("EarlierYearLists.tsx")];
    // The late table is its own part, drawn for this year and for each earlier year (#1606; #2010's first review moved
    // it and the earlier years' lists out of the page), and it draws each family with LateChildren.
    expect(table).toMatch(/<LateChildren family=\{f\} school=\{school\} year=\{year\} \/>/);
    expect(page).toMatch(/<LateTable late=\{late\} school=\{school\} today=\{today\} \/>/);
    // This year's waiting list, and each earlier year's lists, late and waiting.
    expect(page.match(/<LateChildren family=\{f\} school=\{school\} \/>/g)?.length).toBe(1);
    expect(page).toMatch(/<EarlierYearLists years=\{earlier\} school=\{school\} today=\{today\} \/>/);
    expect(earlier).toMatch(/<LateTable late=\{y\.late\} school=\{school\} today=\{today\} year=\{y\.id\} \/>/);
    expect(earlier).toMatch(/<LateChildren family=\{f\} school=\{school\} year=\{y\.id\} \/>/);
    expect(page + table + earlier).not.toMatch(/function Children\b/);
  });

  // Accounts' side of the yearly fee certificate for income tax (docs/fees.md, part 9).
  it("the Fee plan: in April, before the new session or its plan is set up, Mr Arun can still mark last session's heads for income tax", () => {
    const page = src(pages["the Fee plan"]);
    // Drawn after the parts that need a current session and its plan, not inside them.
    expect(page).toMatch(/<Concessions school=\{school\} plan=\{plan\} \/>\s*<\/>\s*\)\}\s*<IncomeTax school=\{school\} sessions=\{taxHeads\} [^\n]*\/>\s*<\/div>/);
  });

  it("the Fee plan: each fee sends what the page showed beside the answer, so Mr Arun's Save on an older page never undoes a colleague's Not counted (#1653)", () => {
    const page = src(pages["the Fee plan"]);
    // What was shown and the radio that shows it name the same head and say yes and no the same way round (markFeesForTax() compares them).
    expect(page).toMatch(/<input type="hidden" name=\{`was-\$\{h\.id\}`\} value=\{h\.counts === null \? "" : h\.counts \? "yes" : "no"\} \/>/);
    expect(page).toMatch(/<input type="radio" name=\{`head-\$\{h\.id\}`\} value=\{value\} defaultChecked=\{h\.counts === \(value === "yes"\)\}/);
  });

  it("the Fee plan: when an answer Mr Arun left alone was changed after he opened the page, Income tax says so, not only Saved (#1662)", () => {
    const page = src(pages["the Fee plan"]);
    expect(page).toMatch(/<IncomeTax [^\n]*saved=\{asked\.tax_saved === "moved" \? words\.taxMoved : asked\.tax_saved === "1" \? words\.saved : null\}/);
    expect(page).toMatch(/\) : saved \? \(\s*<p role="status"[^>]*>\s*\{saved\}\s*<\/p>/);
    // And beside "try again", when the same Save was refused.
    expect(page).toMatch(/error=\{feePlanError\(asked\.tax_error\)\} moved=\{asked\.tax_moved === "1"\}/);
    expect(page).toMatch(/\{error\}\s*\{moved \? ` \$\{words\.taxMovedToo\}` : null\}\s*<\/p>/);
  });

  it("a child who left the school two years ago: Mr Arun, who keeps fees, still reaches the child's fees page, from the child's record", () => {
    const record = src(path.join("..", "students", "[studentId]", "page.tsx"));
    expect(record).toMatch(/keepsFeesAt\(actor\)/);
    expect(record).toMatch(/\{keepsFees \? \((?:(?!\) : null\})[\s\S])*?href=\{`\/\$\{school\}\/fees\/children\/\$\{studentId\}`\}/);
  });

  it("Online payments: the account box takes an 18-digit number pasted in groups of four, spaces and all", () => {
    const form = src(path.join("ways", "PayWaysForm.tsx"));
    const box = /<TextField id="bank-account"(?:(?!\/>)[\s\S])*?\bmaxLength=\{(\d+)\}/.exec(form);
    expect(box, "the account box").not.toBeNull();
    // "5010 0123 4567 8901 23" is 22 characters; the database drops the spaces and checks 9 to 18 digits.
    expect(Number(box![1])).toBeGreaterThanOrEqual("5010 0123 4567 8901 23".length);
  });

  // ─── Last year's unpaid fees after Make current (#1606, docs/fees.md, part 10) ───

  it("a child's fees: Kabir's page opens an earlier year only when it is one of his earlier years, and is not found for any other", () => {
    const page = src(pages["a child's fees"]);
    expect(page).toMatch(/readChildEarlierYears\(actor, studentId\)/);
    expect(page).toMatch(/const year = pickYear\(current, earlier, asked\.year\);\s*if \(!year\) notFound\(\);/);
    // Every read of the page is for the year it shows, never for the current session behind its back.
    expect(page).toMatch(/readChildFees\(actor, year\.id, studentId\)/);
    expect(page).toMatch(/readFeePlan\(actor, year\.id\)/);
    expect(page).toMatch(/readChildPayments\(actor, year\.id, studentId\)/);
  });

  it("a child's fees: on 2025-26's page every payment form carries the year, so the save is for 2025-26 and opens it again", () => {
    const page = src(pages["a child's fees"]);
    const forms = page.match(/<SaveForm\b[^>]*?action=\{(?:printFeeReceiptAgain|showFeeIssueToFamily|cancelFeePayment)\.bind[\s\S]*?<\/SaveForm>/g) ?? [];
    expect(forms.length).toBeGreaterThanOrEqual(4);
    for (const f of forms) expect(f).toMatch(/<YearField year=\{year\} \/>/);
    expect(page).toMatch(/<RecordPayment[\s\S]*?year=\{year\.earlier \? year\.id : null\}/);
    const record = src(path.join("children", "[studentId]", "RecordPayment.tsx"));
    expect(record).toMatch(/\{year \? <input type="hidden" name="year" value=\{year\} \/> : null\}/);
  });

  it("a child's fees: an earlier year is marked with its year at the top, and its choices and concessions are not offered there", () => {
    const page = src(pages["a child's fees"]);
    // The marking and the Earlier years box are one part, drawn with the year the page shows (earlier-years.test.ts draws it).
    expect(page).toMatch(/<LeavingLine [^\n]*\/>\s*<EarlierYears school=\{school\} studentId=\{studentId\} year=\{year\} owed=\{earlierOwed\} \/>/);
    // What each earlier year owes is read for that year itself, never for the year the page shows.
    expect(page).toMatch(/await owedByYear\(earlier, async \(id\) => \(await readChildFees\(actor, id, studentId\)\)\?\.lines \?\? \[\]\)/);
    expect(page).toMatch(/\{!year\.earlier \? \(\s*<div className="mt-8 grid gap-6 xl:grid-cols-2">/);
  });

  it("Fees by Class, a Section's fees and Fees not paid keep earlier years apart from this year's figures", () => {
    const byClass = src(pages["Fees by Class"]);
    expect(byClass).toMatch(/readEarlierYearsOwed\(actor, today\)/);
    expect(byClass).toMatch(/readFeesByClass\(actor, session\.id, today\)/);
    const section = src(pages["a Section's fees"]);
    expect(section).toMatch(/readSectionFees\(actor, session\.id, sectionId, today\)/);
    expect(section).toMatch(/const earlier = await readEarlierOwedByChild\(actor, years\);/);
    const notPaid = src(path.join("not-paid", "page.tsx"));
    expect(notPaid).toMatch(/readNotPaid\(actor, session\.id, today\)/);
    expect(notPaid).toMatch(/readNotPaid\(actor, y\.id, today\)/);
  });

  // The second review of #2010 planted these and every test passed: the parts themselves are drawn and tested in
  // earlier-years-line.test.ts and earlier-year-lists.test.ts, and these hold that each page still uses them so.
  it("on 2 April 2027 Fees not paid says 'No family is late for 2027-28.' when only 2026-27 has late families: the none line is told how many earlier years are listed", () => {
    const notPaid = src(path.join("not-paid", "page.tsx"));
    expect(notPaid).toMatch(/\{noneLateLine\(session\.name, earlier\.length\)\}/);
    expect(notPaid).not.toMatch(/words\.none\b/);
  });

  it("the Fees page draws the line of what earlier years still owe, from the earlier years' own figures", () => {
    const fees = src("page.tsx");
    expect(fees).toMatch(/readEarlierYearsOwed\(actor, today\)/);
    expect(fees).toMatch(/const \[classes, earlier\] = await Promise\.all\(/);
    expect(fees).toMatch(/<EarlierYearsLine school=\{school\} years=\{earlier\} \/>/);
  });

  it("a Section's fees fills its Earlier years column with each child's sum across earlier years", () => {
    const section = src(pages["a Section's fees"]);
    expect(section).toMatch(/\{years\.length > 0 \? \(\s*<td [^>]*>\{earlier\.has\(c\.id\) \? formatRupees\(earlier\.get\(c\.id\)!\) : ""\}<\/td>/);
  });
});
