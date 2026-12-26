// User journeys of a teacher's absence (docs/user-journeys.md, journeys 2,
// 3, 22 and 49): leave and its substitution, naming a teacher to take a Section's
// attendance register for a day, a Leave approver for a department, and the
// plan for a long leave. What each expects comes from decisions
// already recorded, never from what the code happens to do.
import { addDays } from "../lib/calendar/days";
import { PEOPLE, SCHOOL, expect, nextSchoolDay, spoken, step, test, today, walks } from "./kit";

/** 8-A, Sunita's Section in the seed (supabase/seed.sql). */
const SECTION_8A = "de000000-0000-4000-8000-000000000a81";

/** The days left of one kind of leave on the Leave page: "12 of 12 days left" gives 12. */
async function daysLeft(page: import("@playwright/test").Page, kind: string): Promise<number> {
  const item = page.getByRole("region", { name: "Your days" }).getByRole("listitem").filter({ has: page.getByText(kind, { exact: true }) });
  const words = await item.getByText(/ of \d+ days left$/).textContent();
  const left = Number(words?.match(/^(\d+) of/)?.[1]);
  expect(Number.isInteger(left), `the Leave page shows how many days of ${kind} are left`).toBe(true);
  return left;
}

test("2. Leave and its substitution: Tarun applies for a day of Casual leave, Priya approves it and confirms Sunita for the period she is free", async ({ cast }) => {
  walks("/[school]/leave", "/[school]", "/[school]/cover", "/[school]/calendar");
  const day = nextSchoolDay();
  const said = spoken(day);

  // Tarun (teacher; Class teacher of 4-A) applies a day ahead, so it is leave, not an emergency (docs/leave.md).
  const tarun = await cast.as("tarun");
  let before = 0;
  await step(`Step 1: Tarun applies for one day of Casual leave on ${said}`, async () => {
    await tarun.goto(`${SCHOOL}/leave`);
    before = await daysLeft(tarun, "Casual leave");
    const apply = tarun.getByRole("region", { name: "Apply for leave" });
    await apply.getByLabel("Leave kind").selectOption({ label: "Casual leave" });
    await apply.getByLabel("From", { exact: true }).fill(day);
    await apply.getByLabel("To", { exact: true }).fill(day);
    await apply.getByRole("button", { name: "Apply" }).click();
    await expect(apply.getByRole("status").filter({ hasText: "Sent." })).toBeVisible();
    await expect(tarun.getByRole("region", { name: "Your leave" }).getByText(`Casual leave · ${said}`)).toBeVisible();
  });

  // Priya (principal) approves leave while the school has named nobody Leave approver.
  const priya = await cast.as("priya");
  await step("Step 2: Priya finds Tarun's request under Waiting for you and approves it", async () => {
    await priya.goto(SCHOOL);
    await priya.getByRole("region", { name: "Waiting for you" }).getByRole("link", { name: `Decide: ${PEOPLE.tarun.name} asks for leave` }).click();
    await priya.getByRole("button", { name: `Approve ${PEOPLE.tarun.name}'s leave for ${said}` }).click();
    await expect(priya.getByRole("status").filter({ hasText: "Approved." })).toBeVisible();
  });

  // In the seed's week Tarun teaches 8-A's Mathematics in period 4, when Sunita is free (supabase/seed.sql, 5b).
  await step(`Step 3: on the Substitution page for ${said}, Rahat suggests Sunita for Tarun's period 4, and Priya confirms her`, async () => {
    await priya.goto(`${SCHOOL}/cover?on=${day}`);
    const away = priya.getByRole("region", { name: PEOPLE.tarun.name });
    await expect(away.getByRole("combobox", { name: "Who takes Period 4, Mathematics, 8-A", exact: true }).locator("option:checked")).toHaveText(PEOPLE.sunita.name);
    await priya.getByRole("button", { name: "Confirm 1 substitution" }).click();
    await expect(priya.getByRole("status").filter({ hasText: "1 substitution confirmed." })).toBeVisible();
  });

  await step("Step 4: Tarun's Casual leave days left go down by one", async () => {
    await tarun.goto(`${SCHOOL}/leave`);
    await expect.poll(() => daysLeft(tarun, "Casual leave")).toBe(before - 1);
  });

  // Sunita (teacher; Class teacher of 8-A) finds her substitution on her own calendar.
  const sunita = await cast.as("sunita");
  await step(`Finish: Sunita sees the substitution for Tarun on ${said} on her calendar`, async () => {
    await sunita.goto(`${SCHOOL}/calendar?on=${day}`);
    const when = new Date(`${day}T00:00:00Z`);
    const weekday = when.toLocaleDateString("en-GB", { weekday: "long", timeZone: "UTC" });
    const rest = when.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
    const hour = sunita.getByRole("list", { name: `10 am, ${weekday}, ${rest}` });
    await expect(hour.getByRole("button", { name: /Period 4, substitution Mathematics, 8-A For Tarun Teacher Test/ })).toBeVisible();
  });

  await step("After: on a zoomed laptop page Sunita's week cuts no word, and today's day stands on one line", async () => {
    // A 1440 laptop zoomed to 130% is about 1095 wide: the week scrolls sideways there rather than squeeze its days.
    await sunita.setViewportSize({ width: 1095, height: 900 });
    await sunita.goto(`${SCHOOL}/calendar`);
    const chip = sunita.getByRole("main").getByText("today", { exact: true }).locator("xpath=preceding-sibling::span");
    expect(await chip.evaluate((el) => el.getClientRects().length)).toBe(1);
    // The substitution's week, which holds "Mathematics,", the word that was cut.
    await sunita.goto(`${SCHOOL}/calendar?on=${day}`);
    await expect(sunita.getByRole("button", { name: /Period 4, substitution Mathematics, 8-A/ })).toBeVisible();
    const cut = await sunita.getByRole("main").getByRole("listitem").locator("span").evaluateAll((all) => all.filter((el) => el.clientWidth > 0 && el.scrollWidth > el.clientWidth).map((el) => el.textContent));
    expect(cut).toEqual([]);
    await sunita.setViewportSize({ width: 1440, height: 900 });
  });
});

test("3. Naming a teacher for a day: Sunita names Tarun to take 8-A's attendance register today, and only teachers can be named", async ({ cast }) => {
  walks("/[school]", "/[school]/sections/[sectionId]/attendance");

  // Sunita (teacher; Class teacher of 8-A) is out today. Only teachers may be named (the owner, 8 December 2026).
  const sunita = await cast.as("sunita");
  await step("Step 1: on 8-A's class attendance page Sunita can name Tarun, and Arun from Accounts is not offered", async () => {
    await sunita.goto(SCHOOL);
    await sunita.getByRole("link", { name: "Take attendance: Your class: 8-A" }).click();
    await expect(sunita.getByRole("heading", { level: 1, name: "Attendance, 8-A" })).toBeVisible();
    const naming = sunita.getByRole("region", { name: "Name a teacher for a day" });
    const teacher = naming.getByRole("combobox", { name: "Teacher" });
    await expect(teacher.getByRole("option", { name: PEOPLE.tarun.name })).toHaveCount(1);
    await expect(teacher.getByRole("option", { name: PEOPLE.arun.name })).toHaveCount(0);
  });
  await step("Step 2: Sunita names Tarun for today", async () => {
    const naming = sunita.getByRole("region", { name: "Name a teacher for a day" });
    await naming.getByRole("combobox", { name: "Teacher" }).selectOption({ label: PEOPLE.tarun.name });
    await naming.getByRole("textbox", { name: "Day" }).fill(today());
    await naming.getByRole("button", { name: "Name", exact: true }).click();
    await expect(naming.getByText("Nobody is named for a day yet.")).toHaveCount(0);
    await expect(naming.getByRole("listitem").filter({ hasText: PEOPLE.tarun.name })).toBeVisible();
  });

  // Tarun (teacher; Class teacher of 4-A) finds 8-A's attendance register on his home page today.
  const tarun = await cast.as("tarun");
  await step("Step 3: Tarun finds 8-A's attendance register under Waiting for you and opens it", async () => {
    await tarun.goto(SCHOOL);
    await tarun.getByRole("region", { name: "Waiting for you" }).getByRole("link", { name: /^Take attendance: .*8-A/ }).click();
    await expect(tarun.getByRole("heading", { level: 1, name: "Attendance, 8-A" })).toBeVisible();
  });
  await step("Step 4: Tarun marks Meera present and Rohan absent, and the attendance register saves", async () => {
    await tarun.getByRole("group", { name: "Attendance for Meera Test" }).getByRole("button", { name: "Present" }).click();
    await tarun.getByRole("group", { name: "Attendance for Rohan Test" }).getByRole("button", { name: "Absent" }).click();
    await expect(tarun.getByRole("status").filter({ hasText: "1 present · 1 absent" })).toBeVisible();
    await expect(tarun.getByRole("group", { name: /^Attendance for / }).locator('[aria-disabled="true"]')).toHaveCount(0);
    await tarun.reload();
    await expect(tarun.getByRole("status").filter({ hasText: "1 present · 1 absent" })).toBeVisible();
  });

  // Anita (admin) can view and do anything inside her school (the owner, 21 November 2026).
  const anita = await cast.as("anita");
  await step("Finish: Anita opens 8-A's attendance register and sees what Tarun saved", async () => {
    await anita.goto(`${SCHOOL}/sections/${SECTION_8A}/attendance`);
    await expect(anita.getByRole("heading", { level: 1, name: "Attendance, 8-A" })).toBeVisible();
    await expect(anita.getByRole("status").filter({ hasText: "1 present · 1 absent" })).toBeVisible();
  });
});

// Harsh, 5 December 2026 (audit F-059): approving leave is an add-on
// responsibility any employee can hold, and a school may name one approver for
// the teachers and another for a department. It runs after journey 2, which
// needs nobody to be Leave approver.
test("22. A Leave approver for the Office: Anita gives Arun Leave approver for the Office, Omkar applies for a day of Casual leave, and Arun, not Priya, decides it", async ({ cast }) => {
  walks("/[school]/admin/staff/people", "/[school]/admin/staff/[staffId]", "/[school]/leave", "/[school]");
  const day = nextSchoolDay();
  const said = spoken(day);

  // Anita (admin) gives the responsibility on the person's page, ticking the department.
  const anita = await cast.as("anita");
  await step("Step 1: on Arun's page Anita gives him Leave approver for the Office", async () => {
    await anita.goto(`${SCHOOL}/admin/staff/people`);
    await anita.getByRole("link", { name: PEOPLE.arun.name, exact: true }).click();
    await expect(anita.getByRole("heading", { level: 1, name: PEOPLE.arun.name })).toBeVisible();
    const duties = anita.getByRole("region", { name: "Responsibilities", exact: true });
    await duties.getByRole("combobox", { name: "Responsibility" }).selectOption({ label: "Leave approver" });
    await duties.getByRole("group", { name: "Choose the departments." }).getByRole("checkbox", { name: "Office" }).check();
    await duties.getByRole("button", { name: "Assign" }).click();
    await expect(anita.getByText(`${PEOPLE.arun.name} holds Leave approver.`)).toBeVisible();
    await expect(duties.getByText("Leave approver: Office")).toBeVisible();
  });

  // Omkar (office; admits children) is in the Office (supabase/seed.sql) and applies a day ahead.
  const omkar = await cast.as("omkar");
  await step(`Step 2: Omkar applies for one day of Casual leave on ${said}`, async () => {
    await omkar.goto(`${SCHOOL}/leave`);
    const apply = omkar.getByRole("region", { name: "Apply for leave" });
    await apply.getByLabel("Leave kind").selectOption({ label: "Casual leave" });
    await apply.getByLabel("From", { exact: true }).fill(day);
    await apply.getByLabel("To", { exact: true }).fill(day);
    await apply.getByRole("button", { name: "Apply" }).click();
    await expect(apply.getByRole("status").filter({ hasText: "Sent." })).toBeVisible();
  });

  // Someone an approver holds no longer goes to the principal (docs/leave.md, "Who approves").
  const priya = await cast.as("priya");
  await step("Step 3: Priya's Waiting for you does not ask her to decide Omkar's leave", async () => {
    await priya.goto(SCHOOL);
    const waiting = priya.getByRole("region", { name: "Waiting for you" });
    await expect(waiting).toBeVisible();
    await expect(waiting.getByRole("link", { name: `Decide: ${PEOPLE.omkar.name} asks for leave` })).toHaveCount(0);
  });

  const arun = await cast.as("arun");
  await step("Finish: Arun finds Omkar's request under Waiting for you and approves it", async () => {
    await arun.goto(SCHOOL);
    await arun.getByRole("region", { name: "Waiting for you" }).getByRole("link", { name: `Decide: ${PEOPLE.omkar.name} asks for leave` }).click();
    await arun.getByRole("button", { name: `Approve ${PEOPLE.omkar.name}'s leave for ${said}` }).click();
    await expect(arun.getByRole("status").filter({ hasText: "Approved." })).toBeVisible();
  });
});

// What Rahat's own plan may suggest is tested with the model itself (lib/leave/rahat-plan.live.test.ts). The test stack has
// no model key, so this walks what a school sees whenever the model can't answer.
test("49. A long leave's plan when Rahat can't write its own: Tarun applies for a long leave, and Priya sees the plan by the school's rules and may ask Rahat to write again", async ({ cast }) => {
  walks("/[school]/leave", "/[school]/leave/plan");
  // Three weeks, over the 15 days that make a leave long, from after journey 2's day.
  const from = addDays(nextSchoolDay(), 1);
  const to = addDays(from, 20);

  const tarun = await cast.as("tarun");
  const apply = tarun.getByRole("region", { name: "Apply for leave" });
  await step(`Step 1: Tarun applies for three weeks of Leave without pay, from ${spoken(from)}`, async () => {
    await tarun.goto(`${SCHOOL}/leave`);
    await apply.getByLabel("Leave kind").selectOption({ label: "Leave without pay" });
    await apply.getByLabel("From", { exact: true }).fill(from);
    await apply.getByLabel("To", { exact: true }).fill(to);
    await apply.getByRole("button", { name: "Apply" }).click();
    await expect(apply.getByRole("status").filter({ hasText: "Sent." })).toBeVisible();
  });

  const priya = await cast.as("priya");
  const rahat = priya.getByRole("region", { name: "Rahat's plan" });
  const couldNot = "Rahat couldn't write its plan just now, so this is the plan by the school's rules.";
  await step("Step 2: Priya opens the plan for Tarun's leave before deciding it; her connection drops, she asks again, and the page says Rahat couldn't write its own", async () => {
    // Her connection drops as the page first asks Rahat for the plan: she can ask again from the page.
    await priya.route("**/api/leave/plan", (route) => route.abort());
    await priya.goto(`${SCHOOL}/leave`);
    await priya.getByRole("region", { name: "Plans for long leave" }).getByRole("link", { name: `See Rahat's plan for ${PEOPLE.tarun.name}'s leave` }).click();
    await expect(priya.getByRole("heading", { level: 1, name: `Plan for ${PEOPLE.tarun.name}'s leave` })).toBeVisible();
    await expect(priya.getByText("Waiting for a decision. The plan is for if it is approved.")).toBeVisible();
    await expect(rahat.getByRole("button", { name: "Write again" })).toBeVisible();
    await expect(rahat.getByText(couldNot)).toHaveCount(0);
    await priya.unroute("**/api/leave/plan");
    await rahat.getByRole("button", { name: "Write again" }).click();
    await expect(rahat.getByText(couldNot)).toBeVisible();
  });

  // In the seed's week Sunita teaches 8-A and is free in period 4, and nobody else teaches Tarun's subjects in 4-A
  // (supabase/seed.sql, 5b). Where nobody is free the school decides (the owner, 22 December 2026).
  await step("Step 3: the plan by the school's rules gives 8-A's Mathematics to Sunita, and leaves 4-A's to the school", async () => {
    const classes = priya.getByRole("region", { name: "Their classes" });
    const eight = classes.getByRole("row").filter({ has: priya.getByRole("rowheader", { name: /Mathematics.*8-A|8-A.*Mathematics/ }) });
    await expect(eight.getByText(PEOPLE.sunita.name, { exact: true })).toBeVisible();
    const four = classes.getByRole("row").filter({ has: priya.getByRole("rowheader", { name: /Mathematics.*4-A|4-A.*Mathematics/ }) });
    await expect(four.getByText("Nobody", { exact: true })).toBeVisible();
    await expect(four.getByText("The school decides who takes it.")).toBeVisible();
    // It is only a suggestion until the leave is approved: nothing to apply yet.
    await expect(priya.getByRole("heading", { name: "Apply the plan" })).toHaveCount(0);
  });

  await step("Step 4: Priya presses Write again; Rahat tries once more and says again that it couldn't", async () => {
    const asked = priya.waitForResponse((r) => r.url().endsWith("/api/leave/plan") && r.request().method() === "POST");
    await rahat.getByRole("button", { name: "Write again" }).click();
    expect((await asked).status()).toBe(502);
    await expect(rahat.getByText(couldNot)).toBeVisible();
    await expect(rahat.getByRole("button", { name: "Write again" })).toBeVisible();
  });

  await step("Finish: Tarun takes his application back, and the plan is gone from Priya's Leave page", async () => {
    await tarun.getByRole("region", { name: "Your leave" }).getByRole("listitem").filter({ hasText: "Leave without pay" }).getByRole("button", { name: /^Take back your application for / }).click();
    await expect(tarun.getByRole("status").filter({ hasText: "Taken back." })).toBeVisible();
    await priya.goto(`${SCHOOL}/leave`);
    await expect(priya.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(priya.getByRole("region", { name: "Plans for long leave" })).toHaveCount(0);
  });
});
