// User journeys of Accounts (docs/user-journeys.md, journey 8): salaries the
// accounts office records reach each person's own My pay, and nobody else's.
// What each expects comes from decisions already recorded (docs/pay.md),
// never from what the code happens to do.
import { PEOPLE, SCHOOL, expect, step, test, today, walks } from "./kit";

/** Last month, as Rahat writes it in an address ("2026-11") and in words ("November 2026"). */
function lastMonth(): { slug: string; words: string } {
  const [year, month] = today().split("-").map(Number);
  const first = new Date(Date.UTC(year, month - 2, 1));
  return {
    slug: `${first.getUTCFullYear()}-${String(first.getUTCMonth() + 1).padStart(2, "0")}`,
    words: first.toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }),
  };
}

test("8. Salaries reach each person's own payslip: Arun ticks Sunita's salary for last month paid, Sunita sees it on My pay, and Tarun cannot open hers", async ({ cast }) => {
  walks("/[school]/pay", "/[school]/pay/[month]", "/[school]/salaries", "/[school]/salaries/[month]", "/[school]/salaries/[month]/[staffId]");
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

  // Tarun (teacher; Class teacher of 4-A) types the address of Sunita's payslip, as Accounts sees it.
  const tarun = await cast.as("tarun");
  await step("Finish: Tarun cannot open Sunita's payslip", async () => {
    await tarun.goto(sunitasPayslip);
    await expect(tarun.getByRole("heading", { level: 1, name: /^This page doesn.t exist\.$/ })).toBeVisible();
    await expect(tarun.getByRole("main")).not.toContainText(PEOPLE.sunita.name);
  });
});
