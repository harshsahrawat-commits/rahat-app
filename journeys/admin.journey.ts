// User journeys the school's admin starts (docs/user-journeys.md, journey 12):
// a rule Anita sets in School set-up reaches the principal's list and the
// Class teacher's letter to a family. What each expects comes from decisions
// already recorded, never from what the code happens to do.
import { SCHOOL, expect, step, test, today, walks } from "./kit";

// The seed marks 4-A's attendance register from 1 April (or twelve weeks back) to today, and Rahat
// gives no verdict until 10 days are marked (lib/attendance-rules/count.ts, EARLY_DAYS). Before
// 14 April the school year holds fewer than that, so the journey has nothing to find.
// The Substitution page's strip of days (app/[school]/cover/copy.ts, days.label).
const COVER_DAYS = "Choose a day";

const tooEarlyInTheYear = /^\d{4}-04-(0\d|1[0-3])$/.test(today());

test("12. An attendance rule finds a child below it: Anita sets Class IV's least attendance at 98%, Priya sees Aarav below it, and Tarun can write to Aarav's family", async ({ cast }) => {
  test.skip(tooEarlyInTheYear, "Before 14 April the school year has fewer than 10 marked days, so Rahat gives no verdict yet.");
  walks("/[school]/admin", "/[school]/admin/attendance", "/[school]/cover", "/[school]", "/[school]/cover/month", "/[school]/fit", "/[school]/students", "/[school]/students/[studentId]", "/[school]/classes/attendance-rules", "/[school]/your-class", "/[school]/students/[studentId]/attendance-letter");

  // Anita (admin) sets the school's own rule for Class IV (docs/attendance-rules.md).
  const anita = await cast.as("anita");
  await step("Step 1: Anita sets the school's own rule for Class IV at 98% in School set-up", async () => {
    await anita.goto(`${SCHOOL}/admin/attendance`);
    await expect(anita.getByRole("heading", { level: 1, name: "Attendance rules" })).toBeVisible();
    // On a 1440 x 900 laptop the admin's menu is taller than the window; the chosen row is scrolled into view (#1383).
    await expect(anita.getByRole("navigation", { name: "Main menu" }).getByRole("link", { name: "School set-up" })).toBeInViewport({ ratio: 1 });
    await anita.getByRole("button", { name: "Add rule for Class IV: school's own rule" }).click();
    await anita.getByRole("textbox", { name: /^Least attendance/ }).fill("98");
    await anita.getByRole("button", { name: "Save rule" }).click();
    await expect(anita.getByRole("status").filter({ hasText: "Rule saved for Class IV." })).toBeVisible();
    await expect(anita.getByText("98%, counted up to the last day of the school year")).toBeVisible();
  });

  // Anita sees whether Rahat's clock is running on School set-up (should-have a13, docs/memory.md section 8): one
  // of four states, and "Tell Rahat" whenever it is not running well, since she cannot restart it herself. Its
  // areas sit under five headings, Leave beside Staff as step 7 (audit F-254, arranged 22 December 2026).
  await step("Step 1a: Anita's School set-up shows its areas under five headings and says how Rahat's clock is doing, with Tell Rahat unless it is running", async () => {
    await anita.goto(`${SCHOOL}/admin`);
    for (const group of ["School year", "Classes", "Your staff", "Teaching", "Your school"]) {
      await expect(anita.getByRole("region", { name: group, exact: true }), group).toBeVisible();
    }
    const leave = anita.getByRole("region", { name: "Your staff", exact: true }).getByRole("link", { name: /Leave/ });
    await expect(leave).toContainText("Step 7");
    await expect(leave).toHaveAttribute("href", `${SCHOOL}/admin/leave`);
    const clock = anita.getByRole("region", { name: "Rahat's clock" });
    await expect(clock.getByText(/^(Running|Behind|Stopped|Not started yet)\b/)).toBeVisible();
    if (!(await clock.getByText(/^Running\./).isVisible())) {
      await expect(clock.getByRole("link", { name: "Tell Rahat", exact: true })).toHaveAttribute("href", `${SCHOOL}/feedback`);
    }
  });

  // Anita arranges substitutions too (the owner, 13 December 2026): Substitution
  // is in her side menu and shows the days, not "arranged by others".
  await step("Step 1b: Anita opens Substitution from her side menu and sees the days to arrange", async () => {
    await anita.getByRole("navigation", { name: "Main menu" }).getByRole("link", { name: "Substitution", exact: true }).click();
    await expect(anita.getByRole("heading", { level: 1, name: "Substitution" })).toBeVisible();
    await expect(anita.getByRole("navigation", { name: COVER_DAYS })).toBeVisible();
    await expect(anita.getByText("Substitutions are arranged by others here")).toHaveCount(0);
  });

  // Anita sees the school as the principal does (the owner, 13 December 2026, answer a):
  // "Your school at a glance" on her Home with the principal's tiles, and By teacher opens
  // each teacher's substitutions this month.
  await step("Step 1c: Anita's Home shows the principal's tiles, and By teacher opens Substitutions this month", async () => {
    await anita.goto(SCHOOL);
    const glance = anita.getByRole("region", { name: "Your school at a glance" });
    for (const tile of ["Find child", "Attendance today", "Salaries", "Substitutions this month", "On leave today", "Departments", "Attendance rules"]) {
      await expect(glance.getByText(tile, { exact: true }), tile).toBeVisible();
    }
    await glance.getByRole("link", { name: "By teacher" }).click();
    await expect(anita.getByRole("heading", { level: 1, name: /^Substitutions in / })).toBeVisible();
  });

  // Priya (principal) reads every Class's rules under Classes. Aarav (child in
  // 4-A) is away on the seed's 7th, 23rd, 24th, 41st and 50th school days, so
  // once 10 days are marked he is at most 95.5% (21 of 22), always under 98%.
  const priya = await cast.as("priya");
  // Priya reaches any child from her Home (audit F-160, Harsh's choice (a) of 22 December 2026): "Find child" leads
  // the glance as a search, with no link to the Students page, and the answer opens the child's page.
  await step("Step 1d: Priya finds Aarav with Find child on her Home and opens his page", async () => {
    await priya.goto(SCHOOL);
    const glance = priya.getByRole("region", { name: "Your school at a glance" });
    // Nothing on it repeats a row of the side menu (Harsh, 22 December 2026): no Staff or Classes tile, and the box has no Students link.
    for (const row of ["People", "Classes", "Students"]) await expect(glance.getByRole("link", { name: row, exact: true }), row).toHaveCount(0);
    const find = glance.getByRole("search");
    await find.getByRole("searchbox", { name: "Find child" }).fill("Aarav");
    await find.getByRole("button", { name: "Find", exact: true }).click();
    await priya.getByRole("link", { name: "Open Aarav Test's record" }).click();
    await expect(priya.getByRole("heading", { level: 1, name: "Aarav Test" })).toBeVisible();
  });

  // Fit my school is the admin's own row, right after School set-up, where she
  // asks Rahat for a change in her own words (decision card D-0010; docs/fit-my-school.md).
  await step("Step 1e: Anita opens Fit my school from her side menu and finds the box to ask Rahat for a change in her own words", async () => {
    await anita.getByRole("navigation", { name: "Main menu" }).getByRole("link", { name: "Fit my school", exact: true }).click();
    await expect(anita.getByRole("heading", { level: 1, name: "Fit my school" })).toBeVisible();
    await expect(anita.getByRole("textbox", { name: "Your request" })).toBeVisible();
    await expect(anita.getByRole("button", { name: "Send", exact: true })).toBeVisible();
  });

  await step("Step 2a: Priya has no Fit my school row, and its address tells her it is for the school's admin (decision card D-0010)", async () => {
    await priya.goto(SCHOOL);
    await expect(priya.getByRole("navigation", { name: "Main menu" }).getByRole("link", { name: "Fit my school" })).toHaveCount(0);
    await priya.goto(`${SCHOOL}/fit`);
    await expect(priya.getByRole("heading", { level: 1, name: "This page is for the school's admin." })).toBeVisible();
  });

  await step("Step 2: Priya's Attendance rules list shows Aarav below the line in 4-A", async () => {
    await priya.goto(`${SCHOOL}/classes/attendance-rules`);
    const classIV = priya.getByRole("region", { name: "Class IV" });
    await expect(classIV.getByText("The school's own rule: at least 98%", { exact: false })).toBeVisible();
    // Aarav's own row: the innermost list item with his name (the Class's and the Section's items hold it too).
    const aarav = classIV.getByRole("listitem").filter({ has: priya.getByRole("link", { name: "Aarav Test", exact: true }), hasNot: priya.getByRole("listitem") });
    await expect(aarav.getByText("Below", { exact: true })).toBeVisible();
  });

  // Tarun (teacher; Class teacher of 4-A) writes to the family from Your Class, where a child below a rule has the letter.
  const tarun = await cast.as("tarun");
  await step("Finish: from Your Class, Tarun opens the letter to Aarav's family about the rule", async () => {
    await tarun.goto(`${SCHOOL}/your-class`);
    await tarun.getByRole("link", { name: "Message family: Aarav Test, about the school's own rule" }).click();
    await expect(tarun.getByRole("heading", { level: 1, name: "Write to Aarav's family" })).toBeVisible();
  });
});
