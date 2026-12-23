// User journeys of Accounts (docs/user-journeys.md, journeys 8 and 20):
// salaries the accounts office records reach each person's own My pay, and
// nobody else's, but whoever the admin gives "See salaries" (b22, audit
// F-017) reads every payslip and records none; a family's UPI payment becomes a receipt only once Accounts
// confirms it, the family then gets its certificate of tuition fees for income
// tax, Accounts sees the school's ways to pay but only the admin changes them,
// and the families still late are listed for Accounts while the principal
// sees only the numbers. What each expects comes from decisions already
// recorded (docs/pay.md, docs/fees.md, the fees plan's checks of 21 December
// 2026 and the fee certificate's of 22 December), never from what the code
// happens to do.
import { testLimit } from "../lib/test-time";
import { PEOPLE, SCHOOL, expect, pdfWords, setPrefix, step, test, today, walks } from "./kit";

/** Last month, as Rahat writes it in an address ("2026-11") and in words ("November 2026"). */
function lastMonth(): { slug: string; words: string } {
  const [year, month] = today().split("-").map(Number);
  const first = new Date(Date.UTC(year, month - 2, 1));
  return {
    slug: `${first.getUTCFullYear()}-${String(first.getUTCMonth() + 1).padStart(2, "0")}`,
    words: first.toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }),
  };
}

test("8. Salaries reach each person's own payslip: Arun ticks Sunita's salary for last month paid, Sunita sees it on My pay, Anita gives Priya See salaries and Priya reads Sunita's payslip with nothing to tick, and Tarun cannot open hers", async ({ cast }) => {
  walks(
    "/[school]/pay",
    "/[school]/pay/[month]",
    "/[school]/salaries",
    "/[school]/salaries/[month]",
    "/[school]/salaries/[month]/[staffId]",
    "/[school]/admin/staff/people",
    "/[school]/admin/staff/[staffId]",
  );
  const month = lastMonth();

  // Sunita (teacher; Class teacher of 8-A): the sample school recorded her salary for last month but has not paid it yet (supabase/seed.sql, step 10).
  const sunita = await cast.as("sunita");
  const card = sunita.getByRole("listitem").filter({ has: sunita.getByRole("heading", { level: 2, name: month.words }) });
  await step("Step 1: Sunita's My pay says last month's salary is not paid yet", async () => {
    await sunita.goto(`${SCHOOL}/pay`);
    await expect(sunita.getByRole("heading", { level: 1, name: "My pay" })).toBeVisible();
    await expect(card.getByText("Not paid yet")).toBeVisible();
  });

  // Arun (Accounts; looks after salaries) ticks her paid on the day the money goes.
  const arun = await cast.as("arun");
  let sunitasPayslip = "";
  await step("Step 2: Arun ticks Sunita paid on last month's salaries", async () => {
    await arun.goto(`${SCHOOL}/salaries/${month.slug}`);
    await expect(arun.getByRole("heading", { level: 1, name: `${month.words} salaries` })).toBeVisible();
    await arun.getByRole("checkbox", { name: `Choose ${PEOPLE.sunita.name}` }).check();
    await arun.getByRole("button", { name: "Tick paid" }).click();
    await expect(arun.getByRole("status").filter({ hasText: "1 change saved." })).toBeVisible();
    sunitasPayslip = (await arun.getByRole("link", { name: `See payslip, ${PEOPLE.sunita.name}` }).getAttribute("href")) ?? "";
    expect(sunitasPayslip).toContain(`/salaries/${month.slug}/`);
  });

  await step("Step 3: Sunita's My pay now says it was paid, and her payslip opens", async () => {
    await sunita.reload();
    await expect(card.getByText(/^Paid on /)).toBeVisible();
    await card.getByRole("link", { name: `See payslip, ${month.words}` }).click();
    await expect(sunita.getByRole("heading", { level: 1, name: `${month.words} payslip` })).toBeVisible();
  });

  // Anita (admin) lets Priya (principal) see the school's salaries, as a school whose owners want her to may
  // (audit F-017, Harsh, 5 December 2026: "it is their decision on whether they want the principal to be able
  // to view the payments, payslips, or whatever"; should-have b22). No kind holds the tick, so she gives it.
  const anita = await cast.as("anita");
  await step("Step 4: Anita gives Priya See salaries on Priya's page under Staff", async () => {
    await anita.goto(`${SCHOOL}/admin/staff/people`);
    await anita.getByRole("link", { name: PEOPLE.priya.name, exact: true }).click();
    await expect(anita.getByRole("heading", { level: 1, name: PEOPLE.priya.name })).toBeVisible();
    const abilities = anita.getByRole("region", { name: "Abilities for this person" });
    await abilities.getByRole("combobox", { name: "Ability" }).selectOption({ label: "See salaries: every employee's payslips, without recording them." });
    // Salaries are for the whole school only, so the form asks no "Where".
    await expect(abilities.getByRole("group", { name: "Where" })).toHaveCount(0);
    await abilities.getByRole("button", { name: "Record it" }).click();
    await expect(abilities.getByText(/^Given: See salaries: every employee's payslips, without recording them, across the school/)).toBeVisible();
  });

  // Priya opens Salaries from her side menu: she reads Sunita's month and payslip, and records nothing.
  const priya = await cast.as("priya");
  await step("Step 5: Priya reads last month's salaries and Sunita's payslip, with no box to tick and no Tick paid", async () => {
    await priya.goto(SCHOOL);
    await priya.getByRole("navigation", { name: "Main menu" }).getByRole("link", { name: "Salaries", exact: true }).click();
    await expect(priya.getByRole("heading", { level: 1, name: "Salaries" })).toBeVisible();
    await priya.goto(`${SCHOOL}/salaries/${month.slug}`);
    await expect(priya.getByRole("heading", { level: 1, name: `${month.words} salaries` })).toBeVisible();
    await expect(priya.getByText("You can see this month but not record it: whoever looks after salaries records each month.")).toBeVisible();
    await expect(priya.getByRole("checkbox", { name: `Choose ${PEOPLE.sunita.name}` })).toHaveCount(0);
    await expect(priya.getByRole("button", { name: "Tick paid" })).toHaveCount(0);
    await expect(priya.getByText("Upload sheet", { exact: true })).toHaveCount(0);
    await priya.getByRole("link", { name: `See payslip, ${PEOPLE.sunita.name}` }).click();
    await expect(priya.getByRole("heading", { level: 1, name: `${PEOPLE.sunita.name}, ${month.words} payslip` })).toBeVisible();
  });

  // Tarun (teacher; Class teacher of 4-A) types the address of Sunita's payslip, as Accounts sees it.
  const tarun = await cast.as("tarun");
  await step("Finish: Tarun cannot open Sunita's payslip", async () => {
    await tarun.goto(sunitasPayslip);
    await expect(tarun.getByRole("heading", { level: 1, name: /^This page doesn.t exist\.$/ })).toBeVisible();
    await expect(tarun.getByRole("main")).not.toContainText(PEOPLE.sunita.name);
  });
});

test("20. A family pays its fees by UPI: Pooja pays Aarav's fees due so far and says I've paid, Arun confirms it and Rahat makes the receipt, Pooja gets her fee certificate for income tax once Arun has marked Tuition as counting, Fees not paid lists Kabir but not Aarav, Arun sees the school's UPI ID but only Anita may change it, Priya sees only the numbers on her Fees tile, and Tarun cannot open the list", async ({ cast }) => {
  walks("/parent/fees", "/[school]/fees/to-confirm", "/[school]/fees/plan", "/parent", "/[school]/fees/not-paid", "/[school]/fees/ways", "/[school]");
  // Each run pays with a reference of its own, so the To confirm row is this run's.
  const reference = `J20${Date.now()}`;

  // Anita (admin) gives the school's numbers their prefix: Rahat makes no receipt until it is set, and the sample school has none.
  const anita = await cast.as("anita");
  await step("Step 1: Anita sets the prefix of the school's document numbers to DEV", () => setPrefix(anita));

  // Pooja (parent; mother of Aarav in 4-A): Dev School keeps fees and takes UPI (supabase/seed.sql, step 11).
  const pooja = await cast.as("pooja");
  await step("Step 2: Pooja pays Aarav's fees by the school's UPI QR and says I've paid", async () => {
    await pooja.goto("/parent/fees");
    await pooja.getByRole("button", { name: /^Pay/ }).first().click();
    // Before paying she sees what the months come to, head by head (Harsh, 22 December 2026).
    const breakdown = pooja.getByRole("table", { name: "What you pay" });
    await expect(breakdown.getByRole("rowheader", { name: "Tuition" })).toBeVisible();
    // The QR carries the school's UPI ID, the amount and the note (check 6).
    await expect(pooja.getByRole("img", { name: /^To / })).toBeVisible();
    await pooja.getByRole("textbox", { name: /^Bank reference/ }).fill(reference);
    await pooja.getByRole("button", { name: "I've paid" }).click();
    await expect(pooja.getByText(/^Thank you/)).toBeVisible();
  });

  // Arun (Accounts; keeps fees) finds the payment by its reference and confirms it (check 6: no receipt until Accounts confirms).
  const arun = await cast.as("arun");
  await step("Step 3: Arun confirms Pooja's payment under To confirm, and Rahat makes the receipt", async () => {
    await arun.goto(`${SCHOOL}/fees/to-confirm`);
    const claim = arun.getByRole("listitem").filter({ hasText: reference });
    await expect(claim).toBeVisible();
    await claim.getByRole("button", { name: "Confirm" }).click();
    await expect(arun.getByRole("status").filter({ hasText: /^Confirmed\. Receipt DEV\/FR\// })).toBeVisible();
  });

  // The fee certificate's check 4: while a fee the family paid is not marked, there is no certificate, and the family is told to ask the office.
  await step("Step 4: Arun marks Tuition as counting for income tax on the Fee plan page", async () => {
    await pooja.goto("/parent/fees");
    await expect(pooja.getByText(/^The school hasn't marked these fees for income tax yet: Tuition\./)).toBeVisible();
    await expect(pooja.getByRole("button", { name: /^Get certificate/ })).toHaveCount(0);
    await arun.goto(`${SCHOOL}/fees/plan`);
    const tax = arun.getByRole("region", { name: "Income tax" });
    await tax.getByRole("group", { name: /^Tuition/ }).getByRole("radio", { name: "Counts" }).check();
    await tax.getByRole("button", { name: "Save" }).click();
    // Said where he is looking: the page opens at Income tax, not at its top.
    await expect(arun.getByRole("status").filter({ hasText: "Saved." })).toBeInViewport();
  });

  // Its check 1: the certificate is made with a number, downloads as a PDF with its check code, and is in the child's Documents.
  await step("Step 5: Pooja gets the certificate on Fees, downloads it and finds it in Aarav's Documents", async () => {
    await pooja.goto("/parent/fees");
    await pooja.getByRole("button", { name: /^Get certificate/ }).click();
    const ready = pooja.getByRole("status").filter({ hasText: /^DEV\/FT\/\S+ is ready\./ });
    // Printing takes a few seconds, more on a fresh machine.
    await expect(ready).toBeVisible({ timeout: testLimit(60_000) });
    const number = (await ready.innerText()).match(/^(\S+) is ready\./)?.[1] ?? "";
    const download = await pooja.getByRole("link", { name: `Download ${number}` }).getAttribute("href");
    const pdf = await pooja.request.get(download ?? "");
    expect(pdf.ok()).toBe(true);
    const printed = await pdfWords(await pdf.body());
    expect(printed).toContain(number);
    expect(printed).toContain("Aarav Test");
    await pooja.goto("/parent");
    await expect(pooja.getByRole("region", { name: "Documents" }).getByText(`${number} · Issued`, { exact: false })).toBeVisible();
  });

  // Check 9: Fees not paid lists every family late, longest first. Aarav's months are paid; Kabir (4-A, no family linked) has paid nothing.
  await step("Step 6: Arun's Fees not paid lists Kabir but not Aarav", async () => {
    await arun.goto(`${SCHOOL}/fees/not-paid`);
    await expect(arun.getByRole("heading", { level: 1, name: "Fees not paid" })).toBeVisible();
    await expect(arun.getByRole("link", { name: "Open Aarav Test's fees" })).toHaveCount(0);
    // On 1 April the session's first month falls due that day, so nothing is late yet.
    if (today().endsWith("-04-01")) await expect(arun.getByText(/^No family is late\./)).toBeVisible();
    else await expect(arun.getByRole("link", { name: "Open Kabir Test's fees" })).toBeVisible();
  });

  // Only the admin sets or changes the school's UPI and bank details; Accounts sees them (Harsh, 22 December 2026).
  await step("Step 7: Arun sees the school's UPI ID on Online payments, with no Save, because only the admin changes it", async () => {
    await arun.goto(`${SCHOOL}/fees/ways`);
    await expect(arun.getByRole("heading", { level: 1, name: "Online payments" })).toBeVisible();
    await expect(arun.getByText("devschool@okaxis")).toBeVisible();
    await expect(arun.getByText(/Only the admin sets or changes them\.$/)).toBeVisible();
    await expect(arun.getByRole("button", { name: "Save" })).toHaveCount(0);
  });

  // Priya (principal) sees the whole school as a tile, never the list (check 9).
  const priya = await cast.as("priya");
  await step("Step 8: Priya's home shows the Fees tile with what is paid and how many families are late", async () => {
    await priya.goto(SCHOOL);
    await expect(priya.getByText("paid of what has fallen due")).toBeVisible();
    await expect(priya.getByText(/^(No family late|1 family late|\d+ families late)\.$/)).toBeVisible();
  });

  // Tarun (teacher; Class teacher of 4-A) types the address of the list.
  const tarun = await cast.as("tarun");
  await step("Finish: Tarun cannot open Fees not paid", async () => {
    await tarun.goto(`${SCHOOL}/fees/not-paid`);
    await expect(tarun.getByRole("heading", { level: 1, name: /^This page doesn.t exist\.$/ })).toBeVisible();
    await expect(tarun.getByRole("main")).not.toContainText("Kabir Test");
  });
});
