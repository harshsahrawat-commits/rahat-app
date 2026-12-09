// User journeys of a teacher's absence (docs/user-journeys.md, journeys 2 and
// 3): leave and its substitution, and naming a teacher to take a Section's
// attendance register for a day. What each expects comes from decisions
// already recorded, never from what the code happens to do.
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
    await apply.getByLabel("Kind of leave").selectOption({ label: "Casual leave" });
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
