// User journeys of teachers (docs/user-journeys.md, journeys 1, 4, 15, 16, 24, 32, 36 and 37). Each
// test is one scene of a school's day with the made-up people of Dev School;
// what it expects comes from decisions already recorded, never from what the
// code happens to do.
import { readFile } from "node:fs/promises";
import { colour, sportsDayCircular } from "../lib/test-utils/pdf-file";
import { PEOPLE, SCHOOL, expect, step, test, today, walks } from "./kit";

test("1. A child's sick day reaches the attendance register: Pooja tells the school Aarav is unwell, and Tarun saves 4-A's attendance register", async ({ cast }) => {
  walks("/parent", "/parent/children/[studentId]", "/[school]", "/[school]/sections/[sectionId]/attendance", "/[school]/classes", "/[school]/classes/[classId]");

  // Pooja (parent; mother of Aarav in 4-A) tells the school; nobody has to approve it (docs/children-leave.md).
  const pooja = await cast.as("pooja");
  await step("Step 1: Pooja tells the school that Aarav is unwell today", async () => {
    await pooja.goto("/parent");
    const leave = pooja.getByRole("region", { name: "Leave" });
    await leave.getByRole("button", { name: "Tell school: Aarav will be away" }).click();
    await leave.getByRole("radio", { name: "Unwell" }).check();
    await leave.getByRole("button", { name: "Tell school", exact: true }).click();
    await expect(leave.getByText("No leave told for Aarav.")).toHaveCount(0);
  });

  // Tarun (teacher; Class teacher of 4-A) takes the attendance register from his home page.
  const tarun = await cast.as("tarun");
  await step("Step 2: Tarun opens 4-A's class attendance page from his home page", async () => {
    await tarun.goto(SCHOOL);
    await tarun.getByRole("link", { name: "Take attendance: Your class: 4-A" }).click();
    await expect(tarun.getByRole("heading", { level: 1, name: "Attendance, 4-A" })).toBeVisible();
  });
  await step("Step 3: the page already offers Approved leave for Aarav, as the school was told", async () => {
    await expect(tarun.getByRole("listitem").filter({ hasText: "Aarav Test" }).getByText("On leave: the school was told")).toBeVisible();
  });
  await step("Step 4: Tarun marks Aarav on approved leave, Kabir absent and Diya present", async () => {
    await tarun.getByRole("group", { name: "Attendance for Aarav Test" }).getByRole("button", { name: "Approved leave" }).click();
    await tarun.getByRole("group", { name: "Attendance for Kabir Test" }).getByRole("button", { name: "Absent" }).click();
    await tarun.getByRole("group", { name: "Attendance for Diya Test" }).getByRole("button", { name: "Present" }).click();
    await expect(tarun.getByRole("status").filter({ hasText: "1 present · 1 absent · 1 on leave" })).toBeVisible();
    // A row's buttons stay greyed while its mark is saving; Tarun waits until none is.
    await expect(tarun.getByRole("group", { name: /^Attendance for / }).locator('[aria-disabled="true"]')).toHaveCount(0);
  });
  await step("Step 5: the attendance register is saved: it reads the same after opening it again", async () => {
    await tarun.reload();
    await expect(tarun.getByRole("status").filter({ hasText: "1 present · 1 absent · 1 on leave" })).toBeVisible();
  });

  // Priya (principal) sees the school as summary tiles, never item by item.
  const priya = await cast.as("priya");
  await step("Step 6: Priya sees 4-A's attendance taken today under Classes", async () => {
    await priya.goto(`${SCHOOL}/classes`);
    await priya.getByRole("link", { name: /^Class IV / }).click();
    await expect(priya.getByRole("link", { name: /^4-A / })).toContainText("1 present, 1 absent, 1 on leave.");
  });

  await step("Finish: Pooja sees Aarav on approved leave today on his page", async () => {
    await pooja.goto("/parent");
    await expect(pooja.getByRole("main").getByText(/On approved leave/).first()).toBeVisible();
  });
});

test("4. A test's marks reach families only when shared: Tarun adds Unit test 3 for 4-A Maths, and Pooja sees Aarav's mark only after Share", async ({ cast }) => {
  walks("/[school]/marks", "/[school]/marks/groups/[groupId]", "/[school]/marks/tests/[testId]", "/parent", "/parent/children/[studentId]", "/[school]/classes", "/[school]/classes/[classId]", "/[school]/classes/sections/[sectionId]");

  // Tarun (teacher; teaches Mathematics in 4-A) adds the test, held today.
  const tarun = await cast.as("tarun");
  await step("Step 1: Tarun adds Unit test 3, out of 25, for 4-A Mathematics, held today", async () => {
    await tarun.goto(`${SCHOOL}/marks`);
    await expect(tarun.getByRole("heading", { level: 1, name: "Mathematics, 4-A" })).toBeVisible();
    await tarun.getByRole("textbox", { name: "Name" }).fill("Unit test 3");
    await tarun.getByRole("textbox", { name: "Out of" }).fill("25");
    await tarun.getByRole("button", { name: "Add test" }).click();
    await expect(tarun.getByRole("heading", { level: 1, name: "Unit test 3" })).toBeVisible();
  });
  await step("Step 2: Tarun enters the marks of all three children of 4-A", async () => {
    await tarun.getByRole("textbox", { name: "Mark for Aarav Test, out of 25" }).fill("21");
    await tarun.getByRole("textbox", { name: "Mark for Diya Test, out of 25" }).fill("18");
    await tarun.getByRole("textbox", { name: "Mark for Kabir Test, out of 25" }).fill("12");
    await tarun.getByRole("textbox", { name: "Mark for Kabir Test, out of 25" }).blur();
    await expect(tarun.getByRole("status").filter({ hasText: "everyone done" })).toBeVisible();
  });

  // Pooja (parent of Aarav in 4-A) sees nothing of the test before it is shared.
  const pooja = await cast.as("pooja");
  await step("Step 3: before Tarun shares, Pooja sees no mark for Unit test 3", async () => {
    await pooja.goto("/parent");
    // Aarav's page loads in the browser: wait for his results (the shared Sample test 1) before checking what is missing.
    await expect(pooja.getByRole("main").getByText(/Sample test 1/).first()).toBeVisible();
    await expect(pooja.getByRole("main").getByText("Unit test 3")).toHaveCount(0);
  });

  await step("Step 4: Tarun publishes the test and shares it with parents", async () => {
    await tarun.getByRole("button", { name: "Publish" }).click();
    await tarun.getByRole("button", { name: /^Share/ }).first().click();
    await expect(tarun.getByText(/Shared with parents/).first()).toBeVisible();
  });

  await step("Step 5: Pooja reads that Unit test 3 is shared, presses See results on a slow connection, and is brought to Aarav's results, with his mark", async () => {
    // She presses before any section of his page has come, and the attendance, above the results, comes last and pushes
    // them down the page.
    const sections = /\/api\/parent\/children\/[^/]+\/.+/;
    await pooja.route(sections, async (route) => {
      const wait = route.request().url().includes("/attendance") ? 5000 : 3000;
      await new Promise((resolve) => setTimeout(resolve, wait));
      await route.continue();
    });
    await pooja.goto("/parent");
    await pooja
      .getByRole("region", { name: "For your information" })
      .getByRole("listitem")
      .filter({ hasText: "Unit test 3" })
      .getByRole("link", { name: /^See results/ })
      .click();
    const results = pooja.getByRole("region", { name: "Results" });
    await expect(results.getByText(/Unit test 3/).first()).toBeVisible();
    await expect(results.getByText(/21 out of 25/).first()).toBeVisible();
    await expect(pooja.getByRole("region", { name: "Attendance" }).getByRole("status")).toHaveCount(0);
    await expect(results.getByRole("heading", { name: "Results" })).toBeInViewport();
    await pooja.unroute(sections);
  });

  // Priya (principal) reads how 4-A is doing on its Section page.
  const priya = await cast.as("priya");
  await step("Finish: Priya sees Unit test 3 under How 4-A is doing", async () => {
    await priya.goto(`${SCHOOL}/classes`);
    await priya.getByRole("link", { name: /^Class IV / }).click();
    await priya.getByRole("link", { name: /^4-A / }).click();
    await expect(priya.getByRole("main").getByText(/Unit test 3/).first()).toBeVisible();
  });
});

test("15. A staff member's page: Tarun opens his page, asks the admin to change it, and Sunita reads his work and what Rahat has learned but never his pay", async ({ cast }) => {
  walks("/[school]/me", "/[school]/staff", "/[school]/staff/[staffId]", "/[school]/messages/new", "/[school]/messages/[requestId]", "/[school]/messages");
  const ask = "I also teach Science to 4-A from Monday.";

  // Tarun (teacher; Class teacher of 4-A) opens his own page from My details (the memory page plan, P2).
  const tarun = await cast.as("tarun");
  await step("Step 1: Tarun opens his page from Your page on My details", async () => {
    await tarun.goto(`${SCHOOL}/me`);
    await tarun.getByRole("region", { name: "Your page" }).getByRole("link", { name: "Open page" }).click();
    await expect(tarun.getByRole("heading", { level: 1, name: PEOPLE.tarun.name })).toBeVisible();
  });
  await step("Step 2: his page shows his Class in the school's records, his substitutions and his leave, beside what Rahat has learned", async () => {
    const records = tarun.getByRole("region", { name: "In the school's records" });
    await expect(records.getByText("Class teacher of 4-A")).toBeVisible();
    await expect(records.getByRole("heading", { name: "Substitutions" })).toBeVisible();
    await expect(records.getByRole("heading", { name: "Leave" })).toBeVisible();
    await expect(tarun.getByRole("region", { name: "What Rahat has learned" })).toBeVisible();
  });
  await step("Step 3: no work records of his show a pattern yet, so what Rahat has learned is empty and says when lines arrive", async () => {
    // A line comes only from his own work records, never a guess (the memory page plan, check 6; P5).
    const learned = tarun.getByRole("region", { name: "What Rahat has learned" });
    await expect(learned.getByText(/Rahat adds lines here as your work records show a clear pattern/)).toBeVisible();
    await expect(learned.getByRole("button", { name: "Delete" })).toHaveCount(0);
  });
  const page = tarun.url();
  await step("Step 4: Tarun asks the admin to change his page with Request change (P6)", async () => {
    await tarun.getByRole("link", { name: "Request change" }).click();
    await expect(tarun.getByRole("heading", { level: 1, name: "Ask the admin to change your page" })).toBeVisible();
    await tarun.getByRole("textbox", { name: "Message" }).fill(ask);
    await tarun.getByRole("button", { name: "Send", exact: true }).click();
    await expect(tarun.getByRole("heading", { level: 1, name: "My page" })).toBeVisible();
  });

  // Anita (admin) changes the records in School set-up, so the request reaches her.
  const anita = await cast.as("anita");
  await step("Step 5: Anita finds Tarun's request under Messages", async () => {
    await anita.goto(`${SCHOOL}/messages`);
    await expect(anita.getByRole("link", { name: /^My page/ }).first()).toBeVisible();
  });

  // Sunita (teacher; Class teacher of 8-A): every employee reads his page (Harsh, 14 December 2026).
  const sunita = await cast.as("sunita");
  await step("Step 6: Sunita finds Tarun under People in her side menu and opens his page", async () => {
    // Every employee reaches a colleague's page from People (Harsh's answer (a), 14 December 2026).
    await sunita.goto(`${SCHOOL}`);
    await sunita.getByRole("navigation", { name: "Main menu" }).getByRole("link", { name: "People", exact: true }).click();
    await expect(sunita.getByRole("heading", { level: 1, name: "People" })).toBeVisible();
    await sunita.getByRole("list", { name: "People" }).getByRole("link", { name: new RegExp(`^${PEOPLE.tarun.name}`) }).click();
    await expect(sunita).toHaveURL(page);
  });
  await step("Finish: Sunita reads Tarun's Class and what Rahat has learned on his page, and nothing of his pay, with no Request change", async () => {
    await expect(sunita.getByRole("heading", { level: 1, name: PEOPLE.tarun.name })).toBeVisible();
    await expect(sunita.getByRole("region", { name: "In the school's records" }).getByText("Class teacher of 4-A")).toBeVisible();
    await expect(sunita.getByRole("main").getByText(/salary|payslip|₹/i)).toHaveCount(0);
    // Every employee reads Part B too (check 5), and only Tarun could delete a line of it.
    const learned = sunita.getByRole("region", { name: "What Rahat has learned" });
    await expect(learned).toBeVisible();
    await expect(learned.getByRole("button", { name: "Delete" })).toHaveCount(0);
    // Only Tarun asks for changes to his page (decision 4).
    await expect(sunita.getByRole("link", { name: "Request change" })).toHaveCount(0);
  });
});

test("16. A child's page: every member of staff reads Aarav's In an emergency box, only those who look after him read his health notes, what Rahat has learned and his attendance, and the office types his APAAR ID, which his mother reads, and corrects his first admission from the admission register", async ({ cast }) => {
  walks("/[school]/students", "/[school]/students/[studentId]", "/[school]/students/[studentId]/attendance", "/parent");
  const child = "Aarav Test";
  // Aarav's emergency facts in the sample school (supabase/seed.sql): what every member of staff reads.
  const box = ["B+", "Mild asthma", "Peanuts", `${PEOPLE.pooja.name} (Mother), 9800000001`];
  // His health notes, which stay with those who look after him (the memory page plan, check 4).
  const notes = "Inhaler in the school bag.";

  // Sunita (teacher; Class teacher of 8-A) is given none of 4-A's subjects (teaching_assignments in supabase/seed.sql), so she does not look after Aarav.
  // The sample timetable does give her 4-A's Hindi in period 5, but who reads a child's details follows teaching assignments, not the timetable (codes_for_child).
  const sunita = await cast.as("sunita");
  await step("Step 1: Sunita finds Aarav under Students and opens his page", async () => {
    await sunita.goto(`${SCHOOL}/students`);
    const find = sunita.getByRole("search").filter({ has: sunita.getByRole("searchbox", { name: "Find child" }) });
    await find.getByRole("searchbox", { name: "Find child" }).fill("Aarav");
    await find.getByRole("button", { name: "Find", exact: true }).click();
    await sunita.getByRole("link", { name: `Open ${child}'s record` }).click();
    await expect(sunita.getByRole("heading", { level: 1, name: child })).toBeVisible();
  });
  const page = sunita.url();
  await step("Step 2: Sunita reads his In an emergency box: blood group, conditions, allergies and his mother as main contact", async () => {
    // Every member of staff sees the box, so whoever reaches a hurt child can help (Harsh, 14 December 2026; replaces audit F-003's readers for these facts).
    const emergency = sunita.getByRole("region", { name: "In an emergency" });
    for (const fact of box) await expect(emergency.getByText(fact, { exact: true })).toBeVisible();
  });
  await step("Step 3: Sunita reads neither his health notes nor what Rahat has learned about him, as she does not look after him", async () => {
    await expect(sunita.getByRole("main")).not.toContainText(notes);
    await expect(sunita.getByRole("region", { name: "Health" })).toHaveCount(0);
    await expect(sunita.getByRole("heading", { name: "What colleagues know" })).toHaveCount(0);
    await expect(sunita.getByRole("heading", { name: "What the numbers show" })).toHaveCount(0);
  });

  // Arun (Accounts; looks after salaries) teaches no child at all.
  const arun = await cast.as("arun");
  await step("Step 4: Arun opens Aarav's page and reads the same In an emergency box, and no health notes", async () => {
    await arun.goto(page);
    await expect(arun.getByRole("heading", { level: 1, name: child })).toBeVisible();
    const emergency = arun.getByRole("region", { name: "In an emergency" });
    for (const fact of box) await expect(emergency.getByText(fact, { exact: true })).toBeVisible();
    await expect(arun.getByRole("main")).not.toContainText(notes);
  });
  await step("Step 5: Arun opens Aarav's attendance and is told there are no days he can see, as the database gives Accounts none", async () => {
    // The page an attendance line on Aarav's page opens (Harsh, 16 December 2026); attendance_read decides who reads which days.
    await arun.goto(`${page}/attendance`);
    await expect(arun.getByRole("heading", { level: 1, name: "Aarav's attendance" })).toBeVisible();
    await expect(arun.getByText("No days of Aarav's attendance that you can see.")).toBeVisible();
  });

  // Tarun (teacher; Class teacher of 4-A) looks after Aarav.
  const tarun = await cast.as("tarun");
  await step("Step 6: Tarun, Aarav's Class teacher, reads the box, his health notes, and what colleagues know and what the numbers show", async () => {
    await tarun.goto(page);
    const emergency = tarun.getByRole("region", { name: "In an emergency" });
    for (const fact of box) await expect(emergency.getByText(fact, { exact: true })).toBeVisible();
    await expect(tarun.getByRole("region", { name: "Health" }).getByText(notes, { exact: true })).toBeVisible();
    // Both parts are empty on the test stack: no note lines are written (MEMORY_NOTE_LINES is off) and no nightly checks run.
    await expect(tarun.getByRole("region", { name: "What colleagues know" }).getByText("Nothing yet.")).toBeVisible();
    await expect(tarun.getByRole("region", { name: "What the numbers show" }).getByText("Nothing yet.")).toBeVisible();
  });
  await step("Step 7: Tarun opens Aarav's attendance and reads his marked days month by month, his absences among them", async () => {
    // No line is open on the test stack (no nightly checks run), so no day is marked Counted; lib/memory/child-attendance.test.ts covers that.
    await tarun.goto(`${page}/attendance`);
    await expect(tarun.getByRole("heading", { level: 1, name: "Aarav's attendance" })).toBeVisible();
    await expect(tarun.getByText(/^Absent: \d+$/)).toBeVisible();
    await expect(tarun.getByRole("main").getByText("Absent", { exact: true }).first()).toBeVisible();
  });

  // Check 8 of the families-own-details plan (P6): the office types a child's APAAR ID once, after admission;
  // his family reads it and cannot change it, and a teacher does not read it (the coordinator's reading, 21 December 2026).
  const apaar = "400016000016";
  // Omkar (office; admits children).
  const omkar = await cast.as("omkar");
  await step("Step 8: Omkar, who admits children, types Aarav's APAAR ID on his page and it stands there", async () => {
    await omkar.goto(page);
    await expect(omkar.getByRole("heading", { level: 1, name: child })).toBeVisible();
    // A second run finds the number already typed, so Omkar opens the box with Change and the page says it is already Aarav's.
    const add = omkar.getByRole("button", { name: "Add APAAR ID", exact: true });
    await (await add.isVisible() ? add : omkar.getByRole("button", { name: "Change APAAR ID", exact: true })).click();
    await omkar.getByRole("textbox", { name: "APAAR ID", exact: true }).fill(apaar);
    await omkar.getByRole("button", { name: "Save", exact: true }).click();
    await expect(omkar.getByText(/^(APAAR ID saved\.|APAAR ID corrected\.|That is already Aarav's APAAR ID\.)$/)).toBeVisible();
    await expect(omkar.getByRole("main").getByText(apaar, { exact: true })).toBeVisible();
  });
  await step("Step 9: Omkar corrects Aarav's first admission from the admission register to 4 April 2022, Class I, and his page shows it with who corrected it, what stood before and why", async () => {
    // #1895, option B: whoever admits a child corrects the day and the Class he first joined; both values stay in the
    // history and certificates already printed keep what they show (the coordinator's brief of 26 December 2026).
    const why = "Admission register, page 12";
    const first = omkar.getByRole("main");
    await first.getByRole("button", { name: "Correct First admission", exact: true }).click();
    await first.getByLabel("Admitted on", { exact: true }).fill("2022-04-04");
    await first.getByLabel("Class joined", { exact: true }).selectOption({ label: "Class I" });
    await first.getByLabel("Why", { exact: true }).fill(why);
    await first.getByRole("button", { name: "Save", exact: true }).click();
    // A second run finds it already corrected to the same day and Class, which the database refuses in words of its own.
    await expect(omkar.getByText(/^(Saved\. Certificates made from now on print the corrected day and Class\.|That is already .*)$/)).toBeVisible();
    await expect(first.getByText("4 April 2022, Class I", { exact: true })).toBeVisible();
    await expect(first.getByText(new RegExp(`^Corrected by ${PEOPLE.omkar.name} on .+, from .+: ${why}$`)).first()).toBeVisible();
  });
  await step("Step 10: Tarun, a teacher, does not read Aarav's APAAR ID or his first admission on his page", async () => {
    await tarun.goto(page);
    await expect(tarun.getByRole("heading", { level: 1, name: child })).toBeVisible();
    await expect(tarun.getByRole("main")).not.toContainText(apaar);
    await expect(tarun.getByRole("main").getByText("APAAR ID", { exact: true })).toHaveCount(0);
    await expect(tarun.getByRole("main").getByText("First admission", { exact: true })).toHaveCount(0);
  });
  // Pooja (parent; mother of Aarav in 4-A).
  const pooja = await cast.as("pooja");
  await step("Finish: Pooja reads Aarav's APAAR ID under Details on her page, with no box or button to change it", async () => {
    await pooja.goto("/parent");
    // Since P2 (#1511) Details also holds the family's own details, each with its Change, so the check is on the
    // APAAR ID's row, as journey 19 checks the admission number: the number is there, with no box or button.
    const row = pooja.getByRole("region", { name: "Details" }).getByRole("group", { name: "APAAR ID" });
    await expect(row.getByText(apaar, { exact: true })).toBeVisible();
    await expect(row.getByRole("textbox")).toHaveCount(0);
    await expect(row.getByRole("button")).toHaveCount(0);
  });
});

test("24. A lesson plan reaches a colleague only when its owner shares it: Tarun types @Sun in his plan and picks Sunita, who can open it only once he presses Share", async ({ cast }) => {
  walks("/[school]/workspace", "/[school]/workspace/[documentId]");
  const words = "Fractions with 4-A on Monday. Please check the worksheets, ";

  // Tarun (teacher; Class teacher of 4-A) writes a plan in his Workspace and names Sunita in it with "@" (audit F-272, Harsh, 5 December 2026).
  const tarun = await cast.as("tarun");
  await step("Step 1: Tarun starts a new document in his Workspace and writes his plan", async () => {
    await tarun.goto(`${SCHOOL}/workspace`);
    await tarun.getByRole("button", { name: "New document" }).click();
    const page = tarun.getByRole("textbox", { name: "Untitled document" });
    // The page becomes editable once Rahat hands Tarun the editing (as in journey 9).
    await expect(page).toHaveAttribute("contenteditable", "true");
    await page.click();
    await page.pressSequentially(words);
  });

  await step("Step 2: Tarun types @Sun and Rahat offers Sunita from the school's staff; he picks her and her name goes on the page", async () => {
    const page = tarun.getByRole("textbox", { name: "Untitled document" });
    await page.pressSequentially("@Sun");
    const offered = tarun.getByRole("listbox", { name: "Colleagues" });
    await expect(offered.getByRole("option", { name: PEOPLE.sunita.name })).toBeVisible();
    await page.press("Enter");
    await expect(page).toContainText(`${words}@${PEOPLE.sunita.name}`);
  });

  await step("Step 3: Rahat asks Tarun first, and shares nothing by itself; he keeps typing and his words go on the page, a Space included, and the question waits", async () => {
    const ask = tarun.getByRole("region", { name: `Share with ${PEOPLE.sunita.name}?` });
    await expect(ask).toBeVisible();
    // The question never takes the keyboard: what he types after the pick, a Space included, is his, never a
    // press of Share (#1537 review). Typed into whatever has the keyboard, as his fingers do, without clicking first.
    const page = tarun.getByRole("textbox", { name: "Untitled document" });
    await tarun.keyboard.type("is checking them");
    await expect(page).toContainText(`@${PEOPLE.sunita.name} is checking them`);
    await expect(ask).toBeVisible();
    await expect(tarun.getByRole("status").filter({ hasText: `Shared with ${PEOPLE.sunita.name}.` })).toHaveCount(0);
    // Tab from the page reaches the question, starting at its choice.
    await tarun.keyboard.press("Tab");
    await expect(ask.getByRole("radio", { name: "Can view" })).toBeFocused();
  });

  await step("Step 3b: Tarun chooses Can edit, then names Priya before answering; Rahat asks about Priya afresh, at Can view, and he leaves her for now", async () => {
    // Priya (principal). A question about a second colleague never carries the first one's choice.
    await tarun.getByRole("region", { name: `Share with ${PEOPLE.sunita.name}?` }).getByRole("radio", { name: "Can edit" }).click();
    const page = tarun.getByRole("textbox", { name: "Untitled document" });
    await page.click();
    await page.press("Control+End");
    await page.pressSequentially(" and @Pri");
    await expect(tarun.getByRole("listbox", { name: "Colleagues" }).getByRole("option", { name: PEOPLE.priya.name })).toBeVisible();
    await page.press("Enter");
    const ask = tarun.getByRole("region", { name: `Share with ${PEOPLE.priya.name}?` });
    await expect(ask.getByRole("radio", { name: "Can view" })).toHaveAttribute("aria-checked", "true");
    await ask.getByRole("button", { name: "Not now" }).click();
    await expect(ask).toHaveCount(0);
    // Back on the page, he names Sunita again, and Rahat asks about her again.
    await page.press("Control+End");
    await page.pressSequentially("@Sun");
    await page.press("Enter");
    await expect(tarun.getByRole("region", { name: `Share with ${PEOPLE.sunita.name}?` })).toBeVisible();
  });

  // Sunita (teacher; Class teacher of 8-A) cannot open the plan until Tarun confirms.
  const sunita = await cast.as("sunita");
  const address = new URL(tarun.url()).pathname;
  await step("Step 4: before Tarun presses Share, Sunita cannot open his plan", async () => {
    await sunita.goto(address);
    await expect(sunita.getByRole("heading", { level: 1, name: "This page doesn\u2019t exist." })).toBeVisible();
  });

  await step("Step 5: Tarun presses Share, to view, and Rahat says it is shared", async () => {
    const ask = tarun.getByRole("region", { name: `Share with ${PEOPLE.sunita.name}?` });
    await expect(ask.getByRole("radio", { name: "Can view" })).toHaveAttribute("aria-checked", "true");
    await ask.getByRole("button", { name: "Share", exact: true }).click();
    await expect(tarun.getByRole("status").filter({ hasText: `Shared with ${PEOPLE.sunita.name}.` })).toBeVisible();
    // His words are saved before Sunita reads them.
    await expect(tarun.getByRole("status").filter({ hasText: /^(Not saved yet|Saving…)$/ })).toHaveCount(0);
    await expect(tarun.getByRole("status").filter({ hasText: /^Saved at / })).toBeVisible();
  });

  await step("Step 6: Tarun types one more line, presses Calendar at once, comes back, and the line is there", async () => {
    // Pressed before the page has saved, well within its three seconds (#1633).
    const page = tarun.getByRole("textbox", { name: "Untitled document" });
    await page.click();
    await page.press("Control+End");
    await page.pressSequentially(" Bring the chart paper.");
    await tarun.getByRole("navigation").getByRole("link", { name: "Calendar", exact: true }).first().click();
    await expect(tarun).toHaveURL(/\/calendar$/);
    // Back to the plan by the Workspace; the browser's Back button is the next step's.
    await tarun.getByRole("navigation").getByRole("link", { name: "Workspace", exact: true }).first().click();
    await tarun.locator(`a[href="${address}"]`).first().click();
    await expect(tarun.getByRole("textbox", { name: "Untitled document" })).toContainText("Bring the chart paper.");
  });

  await step("Step 7: Tarun presses Messages and then Back before it has loaded, and the plan stays", async () => {
    // Messages, not yet opened in this journey, is made slow, so that Back is pressed while it is still on its way (#1657).
    const messages = new RegExp(`${SCHOOL}/messages`);
    // Settles once the slow answer has been handed to the page, all of it. Waiting on the request to "finish" never
    // settles when the page stops reading an answer it has left.
    let handedOver!: () => void;
    const answered = new Promise<void>((done) => (handedOver = done));
    await tarun.route(messages, async (route) => {
      const asked = route.request().headers();
      if (!asked["rsc"] || asked["next-router-prefetch"]) return route.continue();
      const response = await route.fetch();
      await new Promise((done) => setTimeout(done, 2000));
      await route.fulfill({ response }).catch(() => undefined);
      handedOver();
    });
    await tarun.getByRole("navigation").getByRole("link", { name: /^Messages/ }).first().click();
    await expect(tarun).toHaveURL(/\/messages$/);
    await tarun.goBack();
    // Given a moment to be drawn, before what is on screen says anything.
    await answered;
    await tarun.waitForTimeout(1500);
    await expect(tarun.getByRole("textbox", { name: "Untitled document" })).toContainText("Bring the chart paper.");
    await expect(tarun.getByRole("heading", { level: 1, name: "Messages" })).toHaveCount(0);
    await tarun.unroute(messages);
  });

  await step("Finish: Sunita finds Tarun's plan under Shared with me, opens it and reads her name in it", async () => {
    await sunita.goto(`${SCHOOL}/workspace`);
    await sunita.getByRole("link", { name: /^Shared with me/ }).click();
    await sunita.getByRole("row").filter({ hasText: PEOPLE.tarun.name }).getByRole("link", { name: "Untitled document" }).first().click();
    await expect(sunita.getByRole("main")).toContainText(`@${PEOPLE.sunita.name}`);
  });
});

test("32. A PDF becomes a document: Tarun makes the Sports Day circular a document he can edit, its scanned page stays a picture, and Sunita, only shared the PDF, cannot", async ({ cast }) => {
  walks("/[school]/workspace", "/[school]/workspace/[documentId]");
  const name = `Sports Day circular ${Date.now()}`;
  // The circular's second page is a photo of a signed slip, as a scanner makes it: no words, only a picture.
  const scan = { picture: colour(30, 42, [214, 208, 196]), pixels: [30, 42] as [number, number], x: 0, y: 0, w: 595, h: 842 };
  const circular = Buffer.from(sportsDayCircular([[scan]]));

  // Tarun (teacher; Class teacher of 4-A). Harsh's decision of 5 December 2026 (audit F-271): Rahat lets people edit a PDF.
  const tarun = await cast.as("tarun");
  let pdfPage = "";
  await step("Step 1: Tarun uploads the circular's PDF to his Workspace and opens it", async () => {
    await tarun.goto(`${SCHOOL}/workspace`);
    await tarun.locator('input[type="file"]').setInputFiles({ name: `${name}.pdf`, mimeType: "application/pdf", buffer: circular });
    await tarun.getByRole("link", { name, exact: true }).click();
    await expect(tarun.getByRole("heading", { level: 1, name: new RegExp(name) })).toBeVisible();
    pdfPage = tarun.url();
  });
  await step("Step 2: before he makes a document, Rahat says that fonts, colours and drawn shapes don't come across", async () => {
    await expect(tarun.getByText("Fonts, colours and drawn shapes don't come across.")).toBeVisible();
  });
  await step("Step 3: he presses Make document, and Rahat names page 2 as a picture before the document opens", async () => {
    await tarun.getByRole("button", { name: "Make document", exact: true }).click();
    await expect(tarun.getByText("Page 2 is a photo or a scan, so its words can't be edited. It is in the document as a picture.")).toBeVisible();
    expect(tarun.url()).toBe(pdfPage);
  });
  const paper = tarun.getByRole("textbox", { name: new RegExp(name) });
  await step("Step 4: the document has the circular's heading, whole paragraph, bold words, numbered list, table and logo", async () => {
    await tarun.getByRole("link", { name: "Open document", exact: true }).click();
    await expect(tarun.getByText(`Made from the PDF file "${name}.pdf", kept beside it.`)).toBeVisible();
    await expect(paper.getByRole("heading", { name: "Annual Sports Day" })).toBeVisible();
    await expect(paper.getByRole("paragraph").filter({ hasText: /^The school will hold its Annual Sports Day on Saturday, .* from the parents' stand\.$/ })).toBeVisible();
    await expect(paper.locator("p strong", { hasText: "Annual Sports Day" })).toBeVisible();
    await expect(paper.locator("ol > li")).toHaveCount(3);
    await expect(paper.locator("table tr")).toHaveCount(3);
    // The logo, and page 2 as a picture.
    await expect(paper.locator("img")).toHaveCount(2);
  });
  await step("Step 5: Tarun changes the document and it is saved", async () => {
    await expect(paper).toHaveAttribute("contenteditable", "true");
    await paper.getByText("Dear Parents,").click();
    await tarun.keyboard.press("End");
    await tarun.keyboard.type(" and Guardians,");
    await expect(tarun.getByRole("status").filter({ hasText: /^(Not saved yet|Saving…)$/ })).toHaveCount(0);
    await tarun.reload();
    await expect(paper).toContainText("Dear Parents, and Guardians,");
  });
  await step("Step 6: Open original goes to the PDF, which is still the file he uploaded", async () => {
    await tarun.getByRole("link", { name: "Open original" }).click();
    await expect(tarun).toHaveURL(pdfPage);
    const saved = tarun.waitForEvent("download");
    await tarun.getByRole("button", { name: "Save copy" }).click();
    expect((await readFile(await (await saved).path())).equals(circular)).toBe(true);
  });

  // Sunita (teacher; Class teacher of 8-A) may read the PDF, but only the person who uploaded a file makes a document from it.
  await step("Step 7: Tarun shares the PDF with Sunita", async () => {
    await tarun.getByRole("button", { name: "Share", exact: true }).click();
    const share = tarun.getByRole("dialog");
    await share.getByRole("combobox", { name: "Add colleague" }).fill("Sunita");
    await share.getByRole("option", { name: /Sunita/ }).click();
    await share.getByRole("button", { name: "Share", exact: true }).click();
    await expect(share.getByRole("listitem").filter({ hasText: "Sunita" })).toBeVisible();
  });
  const sunita = await cast.as("sunita");
  await step("Finish: Sunita reads the PDF and has no Make document", async () => {
    await sunita.goto(pdfPage);
    await expect(sunita.getByRole("button", { name: "Save copy" })).toBeVisible();
    await expect(sunita.getByText("Page 1 of 2")).toBeAttached();
    await expect(sunita.getByRole("button", { name: "Make document" })).toHaveCount(0);
  });
});

test("36. Several dated remarks through the term: Tarun writes two remarks about Aarav's Mathematics, both stay, and Pooja reads both with their day once he shares them", async ({ cast }) => {
  walks("/[school]/remarks", "/[school]/remarks/groups/[groupId]", "/[school]/remarks/children/[studentId]", "/[school]/remarks/sections/[sectionId]", "/parent", "/parent/children/[studentId]");
  // Harsh, 5 December 2026 (audit F-267, pick b): "Allow several remarks per subject: Mrs Rao can add dated remarks through the term."
  // Both are written today, so both carry today's day, as Rahat writes a day ("22 Dec 2026").
  const day = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${today()}T00:00:00Z`));
  const first = "Aarav lines up the digits carefully when he adds.";
  const second = "Aarav now checks his working before he hands it in.";
  const unsaved = "Aarav explains his steps aloud to his partner.";
  const edit = "Aarav now checks his working and puts it right himself.";
  const laterEdit = "Aarav explains each step aloud, clearly and calmly.";
  const later = "Aarav is ready for carrying in two-digit sums.";
  const waitingAboutAarav = "Aarav helps his partner when she gets stuck.";
  const aboutDiya = "Diya draws neat diagrams for her word problems.";
  const lostOnce = "Aarav adds tens and ones without counters now.";
  const lostAgain = "Aarav reads word problems twice before he starts.";
  const improved = "Aarav reads each word problem twice and underlines the question.";
  // What Rahat says over unsaved words their remark no longer takes (#1647).
  const notKept = /so they are not in it\. Copy them if you still need them\./;

  // Tarun (teacher; Class teacher of 4-A) teaches 4-A Mathematics.
  const tarun = await cast.as("tarun");
  const aaravRow = () => tarun.getByRole("row").filter({ hasText: "Aarav Test" });
  await step("Step 1: Tarun opens his 4-A Mathematics remarks and writes a remark about Aarav", async () => {
    await tarun.goto(`${SCHOOL}/remarks`);
    await tarun.getByRole("link", { name: /^Mathematics, 4-A/ }).click();
    await expect(aaravRow()).toContainText("Not written yet");
    await aaravRow().getByRole("link", { name: "Write: Aarav Test" }).click();
    await tarun.getByLabel("Your Mathematics remark about Aarav").fill(first);
    await tarun.getByRole("button", { name: "Save" }).click();
    await expect(aaravRow()).toContainText("1 written");
  });
  await step("Step 2: Tarun adds a second remark about Aarav's Mathematics; the first is still there, with its day", async () => {
    await aaravRow().getByRole("link", { name: "Add: Aarav Test" }).click();
    const mine = tarun.getByRole("region", { name: "Not shared yet", exact: true });
    await expect(mine.getByRole("listitem").filter({ hasText: first })).toContainText(`Written ${day}`);
    await tarun.getByLabel("Your Mathematics remark about Aarav").fill(second);
    await tarun.getByRole("button", { name: "Save" }).click();
    await expect(aaravRow()).toContainText("2 written");
  });
  await step("Step 3: both remarks stay, each with its day, and Change opens the first in the box", async () => {
    await aaravRow().getByRole("link", { name: "Add: Aarav Test" }).click();
    const mine = tarun.getByRole("region", { name: "Not shared yet", exact: true });
    await expect(mine.getByRole("listitem")).toHaveCount(2);
    for (const words of [first, second]) await expect(mine.getByRole("listitem").filter({ hasText: words })).toContainText(`Written ${day}`);
    await mine.getByRole("listitem").filter({ hasText: first }).getByRole("link", { name: "Change" }).click();
    await expect(tarun.getByLabel("Your Mathematics remark about Aarav")).toHaveValue(first);
  });
  // The review of #1614 (22 December 2026): Change and New remark had thrown away words not saved yet.
  await step("Step 4: words Tarun has not saved wait with their box while he looks at another remark, and are back when he returns", async () => {
    const mine = tarun.getByRole("region", { name: "Not shared yet", exact: true });
    await mine.getByRole("link", { name: "New remark" }).click();
    await expect(tarun.getByLabel("Your Mathematics remark about Aarav")).toHaveValue("");
    await tarun.getByLabel("Your Mathematics remark about Aarav").fill(unsaved);
    await mine.getByRole("listitem").filter({ hasText: second }).getByRole("link", { name: "Change" }).click();
    await expect(tarun.getByLabel("Your Mathematics remark about Aarav")).toHaveValue(second);
    await expect(mine).toContainText("New remark · holds your unsaved words");
    await mine.getByRole("link", { name: "New remark" }).click();
    await expect(tarun.getByLabel("Your Mathematics remark about Aarav")).toHaveValue(unsaved);
    await expect(tarun.getByText("Your unsaved words are back in the box. Save to keep them.")).toBeVisible();
  });
  await step("Step 5: Tarun starts changing his second remark and leaves it unsaved, then, after the parent-teacher meeting, goes back through Remarks to 4-A and shares its remarks (neither of the unsaved words is among them)", async () => {
    const mine = tarun.getByRole("region", { name: "Not shared yet", exact: true });
    await mine.getByRole("listitem").filter({ hasText: second }).getByRole("link", { name: "Change" }).click();
    await expect(tarun.getByLabel("Your Mathematics remark about Aarav")).toHaveValue(second);
    await tarun.getByLabel("Your Mathematics remark about Aarav").fill(edit);
    // Links all the way, so the unsaved words stay in the page's memory.
    await tarun.getByRole("main").getByRole("link", { name: "List", exact: true }).click();
    await tarun.getByRole("main").getByRole("link", { name: "Remarks", exact: true }).click();
    await tarun.getByRole("link", { name: /^4-A \(your Class\)/ }).click();
    await tarun.getByRole("button", { name: /^Share remarks( & cards)?$/ }).click();
    await tarun.getByRole("button", { name: "Share them" }).click();
    await expect(tarun.getByText(/remarks? (and .+ )?(for .+ )?shared\./)).toBeVisible();
  });
  // The review of #1614 (22 December 2026, second reading): Save had led to the box of the remark shared since, and the next edit there was lost.
  // Issue #1647 (its third reading): the change that could not go in had gone without a word; now it is shown above the box.
  await step("Step 6: back on Aarav's page the unsaved new remark is still there, the change to the shared remark is not in a box but shown above it with a line saying why, and Save goes back to the list", async () => {
    await tarun.getByRole("main").getByRole("link", { name: "Remarks", exact: true }).click();
    await tarun.getByRole("link", { name: /^Mathematics, 4-A/ }).click();
    await aaravRow().getByRole("link", { name: "Write: Aarav Test" }).click();
    await expect(tarun.getByLabel("Your Mathematics remark about Aarav")).toHaveValue(unsaved);
    await expect(tarun.getByText(notKept)).toBeVisible();
    await expect(tarun.getByText(edit, { exact: true })).toBeVisible();
    await expect(tarun.getByRole("region", { name: "Not shared yet", exact: true })).toHaveCount(0);
    await tarun.getByRole("button", { name: "Save" }).click();
    await expect(aaravRow()).toContainText("1 written");
  });
  await step("Step 7: on Aarav's page, What you wrote before shows both shared remarks, each with the day written, in the order he wrote them", async () => {
    await tarun.goto(`${SCHOOL}/remarks`);
    await tarun.getByRole("link", { name: /^Mathematics, 4-A/ }).click();
    await aaravRow().getByRole("link", { name: "Add: Aarav Test" }).click();
    const before = tarun.getByRole("region", { name: "What you wrote before", exact: true });
    for (const words of [first, second]) await expect(before.getByRole("listitem").filter({ hasText: words })).toContainText(`Written ${day}, Mathematics · Shared ${day}`);
    const texts = await before.getByRole("listitem").allInnerTexts();
    expect(texts.findIndex((t) => t.includes(first))).toBeLessThan(texts.findIndex((t) => t.includes(second)));
    await expect(before).not.toContainText(unsaved);
    await expect(before).not.toContainText(edit);
  });

  // Pooja (parent; mother of Aarav in 4-A) reads what was shared.
  const pooja = await cast.as("pooja");
  await step("Step 8: Pooja reads both remarks about Aarav's Mathematics on his page, each with its day, in the order Tarun wrote them", async () => {
    await pooja.goto("/parent");
    const remarks = pooja.getByRole("region", { name: "Remarks", exact: true });
    for (const words of [first, second]) {
      await expect(remarks.getByRole("article").filter({ hasText: words })).toContainText(`Written by ${PEOPLE.tarun.name} on ${day}`);
    }
    const texts = await remarks.getByRole("article").allInnerTexts();
    expect(texts.findIndex((t) => t.includes(first))).toBeLessThan(texts.findIndex((t) => t.includes(second)));
    await expect(remarks).not.toContainText(unsaved);
    await expect(remarks).not.toContainText(edit);
  });

  // Issue #1637: Save on Diya's page went back to the list by a full page load, which let go of his unsaved words about Aarav.
  await step("Step 9: Tarun leaves unsaved words about Aarav, writes and saves a remark about Diya, and his words about Aarav are still there when he opens Aarav again", async () => {
    const box = tarun.getByLabel("Your Mathematics remark about Aarav");
    const diyaRow = () => tarun.getByRole("row").filter({ hasText: "Diya Test" });
    await expect(box).toHaveValue("");
    await box.fill(waitingAboutAarav);
    await tarun.getByRole("main").getByRole("link", { name: "List", exact: true }).click();
    await diyaRow().getByRole("link", { name: /^(Write|Add): Diya Test$/ }).click();
    await tarun.getByLabel("Your Mathematics remark about Diya").fill(aboutDiya);
    await tarun.getByRole("button", { name: "Save" }).click();
    await expect(diyaRow()).toContainText(/\d+ written/);
    await aaravRow().getByRole("link", { name: "Add: Aarav Test" }).click();
    await expect(box).toHaveValue(waitingAboutAarav);
    await expect(tarun.getByText("Your unsaved words are back in the box. Save to keep them.")).toBeVisible();
    // Emptied again, so the new box the next step opens starts empty.
    await box.fill("");
  });

  // Issue #1647: Save had kept no note of a change whose remark was shared from another computer meanwhile.
  await step("Step 10: while Tarun changes a remark and writes another, 4-A's remarks are shared from another tab; Save keeps the new one and stays on Aarav's page to show him the change that could not go in, until he presses Done", async () => {
    const box = tarun.getByLabel("Your Mathematics remark about Aarav");
    const mine = tarun.getByRole("region", { name: "Not shared yet", exact: true });
    await mine.getByRole("listitem").filter({ hasText: unsaved }).getByRole("link", { name: "Change" }).click();
    await expect(box).toHaveValue(unsaved);
    await box.fill(laterEdit);
    await mine.getByRole("link", { name: "New remark" }).click();
    await expect(box).toHaveValue("");
    await box.fill(later);
    // Another tab of the same browser: the same sign-in, a page memory of its own, as on another computer.
    const other = await tarun.context().newPage();
    await other.goto(`${SCHOOL}/remarks`);
    await other.getByRole("link", { name: /^4-A \(your Class\)/ }).click();
    await other.getByRole("button", { name: /^Share remarks( & cards)?$/ }).click();
    await other.getByRole("button", { name: "Share them" }).click();
    await expect(other.getByText(/remarks? (and .+ )?(for .+ )?shared\./)).toBeVisible();
    await other.close();
    await tarun.getByRole("button", { name: "Save" }).click();
    await expect(tarun.getByText("Your remark is saved. It's under Not shared yet.")).toBeVisible();
    await expect(tarun.getByText(notKept)).toBeVisible();
    await expect(tarun.getByText(laterEdit, { exact: true })).toBeVisible();
    await expect(box).toHaveValue("");
    await expect(mine.getByRole("listitem")).toHaveCount(1);
    await expect(mine.getByRole("listitem")).toContainText(later);
    await tarun.getByRole("button", { name: "Done" }).click();
    await expect(tarun.getByText(notKept)).toHaveCount(0);
    await expect(tarun.getByText(laterEdit, { exact: true })).toHaveCount(0);
  });

  // Issue #1638: the answer to a Save can be lost on the way back after Rahat has written the remark. The next Save,
  // reaching Rahat and written but its answer dropped before the page hears it, as on a connection that breaks.
  const remarkPage = /\/remarks\/children\//;
  async function loseNextSaveAnswer() {
    let lost = false;
    await tarun.route(remarkPage, async (route) => {
      const request = route.request();
      if (!lost && request.method() === "POST" && request.headers()["next-action"]) {
        lost = true;
        await route.fetch();
        await route.abort("connectionreset");
        return;
      }
      await route.continue();
    });
  }
  const box = tarun.getByLabel("Your Mathematics remark about Aarav");
  const mine = tarun.getByRole("region", { name: "Not shared yet", exact: true });
  const openAarav = () => aaravRow().getByRole("link", { name: /^(Write|Add): Aarav Test$/ }).click();
  // Part 56's review of #1763: an emptied box had taken a key of its own, so words cut and pasted back were written twice.
  await step("Step 11: Tarun saves a new remark and the answer is lost on the way back; Try again brings his words back, he cuts them and pastes them back, saves, and the remark is written once", async () => {
    await box.fill(lostOnce);
    await loseNextSaveAnswer();
    await tarun.getByRole("button", { name: "Save" }).click();
    await tarun.getByRole("button", { name: "Try again" }).click();
    await tarun.unroute(remarkPage);
    await expect(box).toHaveValue(lostOnce);
    await expect(mine.getByRole("listitem").filter({ hasText: lostOnce })).toHaveCount(1);
    await box.fill("");
    await box.fill(lostOnce);
    await tarun.getByRole("button", { name: "Save" }).click();
    await openAarav();
    await expect(box).toHaveValue("");
    await expect(mine.getByRole("listitem").filter({ hasText: lostOnce })).toHaveCount(1);
  });
  // Part 56's review of #1763: Save carried words it found changed into the remark's box, so they could go over his improvements.
  await step("Finish: the answer to his next Save is lost too, and he improves that remark with Change; back in the new box his first words still wait, and Save leaves the improved remark as it is: Rahat says the earlier Save wrote it, and Save again keeps the words as a new remark", async () => {
    await box.fill(lostAgain);
    await loseNextSaveAnswer();
    await tarun.getByRole("button", { name: "Save" }).click();
    await tarun.getByRole("button", { name: "Try again" }).click();
    await tarun.unroute(remarkPage);
    await expect(box).toHaveValue(lostAgain);
    await mine.getByRole("listitem").filter({ hasText: lostAgain }).getByRole("link", { name: "Change" }).click();
    // The remark's own box is open once New remark shows; the new box holds the same words, so they alone don't say so.
    await expect(mine.getByRole("link", { name: "New remark" })).toBeVisible();
    await expect(box).toHaveValue(lostAgain);
    await box.fill(improved);
    await tarun.getByRole("button", { name: "Save" }).click();
    // Save leads to the box where his words still wait: the new box, with the words of the Save whose answer was lost.
    await expect(mine.getByRole("link", { name: "New remark" })).toHaveCount(0);
    await expect(mine.getByRole("listitem").filter({ hasText: improved })).toHaveCount(1);
    await expect(tarun.getByText("Your unsaved words are back in the box. Save to keep them.")).toBeVisible();
    await expect(box).toHaveValue(lostAgain);
    await tarun.getByRole("button", { name: "Save" }).click();
    await expect(tarun.getByText(/^Your earlier Save already wrote this remark, so these words weren't saved\./)).toBeVisible();
    await expect(box).toHaveValue(lostAgain);
    await expect(mine.getByRole("listitem").filter({ hasText: improved })).toHaveCount(1);
    await expect(mine.getByRole("listitem").filter({ hasText: lostAgain })).toHaveCount(0);
    await tarun.getByRole("button", { name: "Save" }).click();
    await openAarav();
    await expect(mine.getByRole("listitem").filter({ hasText: improved })).toHaveCount(1);
    await expect(mine.getByRole("listitem").filter({ hasText: lostAgain })).toHaveCount(1);
  });
});

test("37. A test before and after Publish: Tarun deletes Unit test 6, never published, with its mark, then publishes Unit test 7 after Rahat asks, Diya marked while it asks and Kabir left to read No mark yet", async ({ cast }) => {
  walks("/[school]/marks", "/[school]/marks/groups/[groupId]", "/[school]/marks/tests/[testId]");
  // Harsh, 22 December 2026 (audit F-268): a test is deleted "any time before it's published", its marks with it (pick c);
  // Publish with gaps "with the warning", those children left blank (pick b).
  const tarun = await cast.as("tarun");
  const addTest = async (name: string) => {
    await tarun.goto(`${SCHOOL}/marks`);
    await expect(tarun.getByRole("heading", { level: 1, name: "Mathematics, 4-A" })).toBeVisible();
    await tarun.getByRole("textbox", { name: "Name" }).fill(name);
    await tarun.getByRole("textbox", { name: "Out of" }).fill("20");
    await tarun.getByRole("button", { name: "Add test" }).click();
    await expect(tarun.getByRole("heading", { level: 1, name })).toBeVisible();
    await tarun.getByRole("textbox", { name: "Mark for Aarav Test, out of 20" }).fill("15");
    await tarun.getByRole("textbox", { name: "Mark for Aarav Test, out of 20" }).blur();
    await expect(tarun.getByRole("status").filter({ hasText: "2 still to do" })).toBeVisible();
  };

  await step("Step 1: Tarun adds Unit test 6 and gives Aarav 15, then deletes it: Rahat says its 1 mark goes with it", async () => {
    await addTest("Unit test 6");
    await tarun.getByRole("button", { name: "Delete Unit test 6" }).click();
    // Every delete in Rahat opens the one box that asks first (Harsh, 22 December 2026).
    const asking = tarun.getByRole("dialog", { name: "You are about to delete Unit test 6." });
    await expect(asking).toBeVisible();
    await expect(asking).toContainText("Its 1 mark goes with it, for good.");
    await expect(asking).toContainText("Do you still want to delete it?");
    await asking.getByRole("button", { name: "Delete forever" }).click();
  });

  await step("Step 2: Tarun is back on 4-A Mathematics's tests, and Unit test 6 is gone", async () => {
    await expect(tarun).toHaveURL(/\/marks\/groups\//);
    await expect(tarun.getByRole("heading", { level: 1, name: "Mathematics, 4-A" })).toBeVisible();
    await expect(tarun.getByRole("link", { name: "Unit test 6" })).toHaveCount(0);
  });

  await step("Step 3: Tarun adds Unit test 7, gives only Aarav a mark, and presses Publish: Rahat asks first", async () => {
    await addTest("Unit test 7");
    await tarun.getByRole("button", { name: "Publish", exact: true }).click();
    await expect(tarun.getByText("2 children have no mark. Publish anyway?")).toBeVisible();
  });

  // The question's number follows the sheet, so it never names a child who now has a mark (part 55's review of #1740).
  await step("Step 4: While Rahat asks, Tarun gives Diya 14: the question now says 1 child, and he publishes anyway", async () => {
    await tarun.getByRole("textbox", { name: "Mark for Diya Test, out of 20" }).fill("14");
    await tarun.getByRole("textbox", { name: "Mark for Diya Test, out of 20" }).blur();
    await expect(tarun.getByText("1 child has no mark. Publish anyway?")).toBeVisible();
    await tarun.getByRole("button", { name: "Publish anyway" }).click();
  });

  await step("Finish: Unit test 7 is published, Kabir reads No mark yet, never 0, Diya has her 14, and it can no longer be deleted", async () => {
    await expect(tarun.getByRole("button", { name: "Unpublish" })).toBeVisible();
    await expect(tarun.getByRole("listitem").filter({ hasText: "Kabir Test" })).toContainText("No mark yet");
    await expect(tarun.getByRole("listitem").filter({ hasText: "Diya Test" })).toContainText("14 / 20");
    await expect(tarun.getByRole("listitem").filter({ hasText: "Aarav Test" })).toContainText("15 / 20");
    await expect(tarun.getByRole("button", { name: "Delete Unit test 7" })).toHaveCount(0);
  });

  // Leaving Kabir's box saves his mark, so the button pressed from inside the box must stay under the mouse (#1757).
  await step("Again: Tarun unpublishes, presses Publish, types Kabir's 9 and presses the button without leaving the box: one press publishes", async () => {
    await tarun.getByRole("button", { name: "Unpublish" }).click();
    await tarun.getByRole("button", { name: "Publish", exact: true }).click();
    const anyway = tarun.getByRole("button", { name: "Publish anyway" });
    await expect(anyway).toBeVisible();
    // 25 is more than the test's 20: the same press must not publish without it (#1782).
    await tarun.getByRole("textbox", { name: "Mark for Kabir Test, out of 20" }).fill("25");
    await anyway.click();
    await expect(tarun.getByText("Not published. Kabir Test's mark was not taken: correct it first.")).toBeVisible();
    await expect(tarun.getByRole("button", { name: "Unpublish" })).toHaveCount(0);
    await tarun.getByRole("textbox", { name: "Mark for Kabir Test, out of 20" }).fill("9");
    await anyway.click();
    await expect(tarun.getByRole("button", { name: "Unpublish" })).toBeVisible();
    await expect(tarun.getByRole("listitem").filter({ hasText: "Kabir Test" })).toContainText("9 / 20");
  });
});
