// User journeys of people joining, moving within and leaving the school
// (docs/user-journeys.md, journeys 7, 11, 26, 41, 35, 47, 38 and 17): a new family
// applies on the public admission form and the office admits the child, the
// admin adds a new teacher who signs in, a new nurse writes a child's visit to
// the medical room, a new family checks their child's details before an official
// form, the admin adds a Section and plans a child's move into it from tomorrow,
// families come to a parent-teacher meeting at their child's time, an accountant
// the admin chose arranges next year's Sections, and a leaving teacher's handover
// notes reach the admin and wait for the new teacher who takes her work. What
// each expects comes from decisions already recorded
// (docs/admissions.md, docs/staff-kinds.md,
// docs/school-architecture.md, docs/leaving.md), never from what the code
// happens to do.
//
// This file runs last of all (Playwright takes the files in the order of
// their names, and "welcome" comes after every other): it adds a child to 4-A,
// a Section 9-B with a child, and teachers and a nurse to the staff, makes the
// school a CBSE school, and gives Sunita a last day, and the journeys
// before it count the children of 4-A, the teachers free for a substitution
// and Sunita's classes as the sample school has them; journey 35 adds 4-B and
// plans Diya's move there for tomorrow, so it comes after 7, which admits
// Vihaan to 4-A as the only Section of Class IV. A new journey that adds people to the
// school, or gives one a last day, goes here, and journey 17, which ends
// Sunita's work, stays the last of all.
import type { Page } from "@playwright/test";
// Journey 47 adds a parent-teacher meeting to the calendar, which the remarks
// and report cards of journey 10 would otherwise see, so it runs here too,
// before 17.
import { dayInWords } from "../lib/school/dates";
import { testLimit } from "../lib/test-time";
import { daysRahatAsksForCbse, rahatAsksFamiliesBeforeForms } from "./rahats-hour";
import { PEOPLE, SCHOOL, expect, nextSchoolDay, pdfWords, spoken, step, test, today, walks } from "./kit";
import { leavesWithinTwoWeeks } from "./school-day-rule";

test("7. A new family applies and the office admits the child: Omkar opens admissions, the Guptas apply for Class IV, and Vihaan joins 4-A's attendance register", async ({ cast }) => {
  walks(
    "/[school]/admissions/settings",
    "/apply/[school]",
    "/apply/[school]/status",
    "/[school]/admissions",
    "/[school]/admissions/[applicationId]",
    "/[school]/admissions/[applicationId]/accept",
    "/[school]/sections/[sectionId]/attendance",
  );
  const child = "Vihaan Gupta";

  // Omkar (office; admits children): the sample school takes no applications until the office opens them.
  const omkar = await cast.as("omkar");
  await step("Step 1: Omkar opens this session's admission form to parents", async () => {
    await omkar.goto(`${SCHOOL}/admissions/settings`);
    const session = omkar.getByRole("region", { name: /^Applications for / });
    await session.getByRole("radio", { name: "Yes: parents can apply" }).check();
    await session.getByRole("button", { name: "Save", exact: true }).click();
    await expect(session.getByText("Saved.")).toBeVisible();
  });

  // The Guptas, a new family, open the page the school's QR poster opens.
  const guptas = await cast.visitor();
  let reference = "";
  let code = "";
  await step("Step 2: the Guptas fill in the admission form for Vihaan, Class IV, and send it", async () => {
    await guptas.goto("/apply/dev-school");
    await guptas.getByRole("radio", { name: /^Class IV\b/ }).check();
    await guptas.getByRole("button", { name: "Next" }).click();

    await expect(guptas.getByRole("heading", { level: 2, name: "About your child" })).toBeVisible();
    await guptas.getByRole("textbox", { name: /^First name/ }).fill("Vihaan");
    await guptas.getByRole("textbox", { name: /^Last name/ }).fill("Gupta");
    await guptas.getByLabel(/^Date of birth/).fill("2017-05-14");
    await guptas.getByRole("radio", { name: "Boy", exact: true }).check();
    await guptas.getByRole("button", { name: "Next" }).click();

    await expect(guptas.getByRole("heading", { level: 2, name: "Parents or guardian" })).toBeVisible();
    const father = guptas.getByRole("group", { name: "Father" });
    await father.getByRole("textbox", { name: /^Full name/ }).fill("Rohit Gupta");
    await father.getByRole("textbox", { name: /^Mobile number/ }).fill("9876543210");
    await father.getByRole("textbox", { name: /^Email/ }).fill("rohit.gupta@guptas.test");
    await guptas.getByRole("group", { name: /^Who should the school call first\?/ }).getByRole("radio", { name: /^Rohit Gupta \(father\)/ }).check();
    await guptas.getByRole("group", { name: /^Whose email should the school use/ }).getByRole("radio", { name: /^Rohit Gupta \(father\)/ }).check();
    await guptas.getByRole("button", { name: "Next" }).click();

    await expect(guptas.getByRole("heading", { level: 2, name: "Where you live" })).toBeVisible();
    await guptas.getByRole("textbox", { name: /^Address/ }).fill("14 Rose Lane, Model Town");
    await guptas.getByRole("textbox", { name: /^Pincode/ }).fill("110009");
    await guptas.getByRole("button", { name: "Next" }).click();

    await expect(guptas.getByRole("heading", { level: 2, name: "Schooling so far" })).toBeVisible();
    await guptas.getByRole("radio", { name: /^No, my child goes to a school now/ }).check();
    await guptas.getByRole("textbox", { name: /^Last school/ }).fill("Little Stars School, Pitampura");
    await guptas.getByRole("radio", { name: "Will come later" }).check();
    await guptas.getByRole("button", { name: "Next" }).click();

    // Every document is optional; the family will bring them.
    await expect(guptas.getByRole("heading", { level: 2, name: "Documents" })).toBeVisible();
    await guptas.getByRole("button", { name: "Next" }).click();

    await expect(guptas.getByRole("heading", { level: 2, name: "Check and send" })).toBeVisible();
    await guptas.getByRole("checkbox", { name: "What I have written here is true." }).check();
    await guptas.getByRole("checkbox", { name: /^I am this child's parent or guardian/ }).check();
    await guptas.getByRole("button", { name: "Send", exact: true }).click();

    await expect(guptas.getByRole("heading", { level: 2, name: "Application sent." })).toBeVisible();
    reference = (await guptas.getByText("Your reference number").locator("xpath=following-sibling::p[1]").innerText()).trim();
    code = (await guptas.getByText("Your private code").locator("xpath=following-sibling::p[1]").innerText()).trim();
    expect(reference).not.toBe("");
    expect(code).not.toBe("");
  });

  await step("Step 3: Omkar finds Vihaan's application under Applications and admits him into 4-A", async () => {
    await omkar.goto(`${SCHOOL}/admissions`);
    await omkar.getByRole("link", { name: child, exact: true }).click();
    await expect(omkar.getByRole("heading", { level: 1, name: child })).toBeVisible();
    await omkar.getByRole("link", { name: "Admit…" }).click();
    await expect(omkar.getByRole("heading", { level: 1, name: `Accept ${child}` })).toBeVisible();
    const number = omkar.getByRole("textbox", { name: /^Admission number/ });
    if ((await number.inputValue()) === "") await number.fill("DS-2026-101");
    await omkar.getByRole("button", { name: "Admit", exact: true }).click();
    await expect(omkar.getByText("This child has been admitted.")).toBeVisible();
  });

  await step("Step 4: the Guptas open their application's own page with the reference and the private code, and it says Admitted", async () => {
    await guptas.goto(`/apply/dev-school/status?reference=${encodeURIComponent(reference)}`);
    const box = guptas.getByRole("textbox", { name: /^Reference number/ });
    if ((await box.inputValue()) === "") await box.fill(reference);
    await guptas.getByRole("textbox", { name: /^Private code/ }).fill(code);
    await guptas.getByRole("button", { name: "Show application" }).click();
    await expect(guptas.getByText("Admitted. The school has given your family a Rahat sign-in.")).toBeVisible();
  });

  // Tarun (teacher; Class teacher of 4-A) takes 4-A's attendance register.
  const tarun = await cast.as("tarun");
  await step("Finish: Vihaan is on 4-A's class attendance page for Tarun", async () => {
    await tarun.goto(SCHOOL);
    await tarun.getByRole("link", { name: "Take attendance: Your class: 4-A" }).click();
    await expect(tarun.getByRole("heading", { level: 1, name: "Attendance, 4-A" })).toBeVisible();
    await expect(tarun.getByRole("group", { name: `Attendance for ${child}` })).toBeVisible();
  });
});

test("11. A new teacher joins and signs in: Anita adds Ravi Kumar as a TGT who teaches Science in 8-A, and Ravi signs in with the code sent to his email", async ({ cast }) => {
  walks("/[school]/admin/staff", "/[school]/admin/staff/add", "/sign-in", "/[school]", "/[school]/marks", "/[school]/admin");
  const ravi = { name: "Ravi Kumar", email: "ravi.kumar@dev-school.test" };

  // Anita (admin) adds him in one go: kind (Teacher, chosen to begin with), post title, then what he teaches (#225).
  const anita = await cast.as("anita");
  await step("Step 1: Anita adds Ravi Kumar as a TGT teacher who teaches Science in 8-A", async () => {
    // Staff opens with a tile for each part, each opening its own page (Harsh, 13 December 2026, answer a).
    await anita.goto(`${SCHOOL}/admin/staff`);
    for (const part of ["Add person", "Your staff", "Kinds of account", "Post titles", "Class teachers", "Other responsibilities"]) {
      await expect(anita.getByRole("heading", { level: 2, name: part, exact: true }), part).toBeVisible();
    }
    await anita.getByRole("link", { name: "Open Add person" }).click();
    const add = anita.getByRole("region", { name: "Add person" });
    await add.getByRole("combobox", { name: /^Post title/ }).selectOption({ label: "TGT" });
    await add.getByRole("textbox", { name: /^Full name/ }).fill(ravi.name);
    await add.getByRole("textbox", { name: /^Email address/ }).fill(ravi.email);
    await add.getByRole("combobox", { name: "Class", exact: true }).selectOption({ label: "Class VIII" });
    await add.getByRole("combobox", { name: "Subject", exact: true }).selectOption({ label: "Science" });
    await add.getByRole("group", { name: "Sections, Science" }).getByRole("checkbox", { name: "8-A" }).check();
    await add.getByRole("button", { name: "Add person" }).click();
    await expect(add.getByText(new RegExp(`^Added ${ravi.name}\\. Their sign-in is ready.* Recorded 1 thing they do\\.`))).toBeVisible();
  });

  const teacher = await cast.asNewcomer(ravi.name, ravi.email);
  await step("Step 2: Ravi signs in with the six-digit code and lands on Dev School's home", async () => {
    await expect(teacher).toHaveURL(new RegExp(`${SCHOOL}/?$`));
  });

  await step("Step 3: under Marks, Ravi finds Science for 8-A, the subject he was added to teach", async () => {
    await teacher.goto(`${SCHOOL}/marks`);
    await expect(teacher.getByRole("heading", { level: 1, name: "Science, 8-A" })).toBeVisible();
  });

  await step("Finish: School set-up tells Ravi the page is for the school's admin", async () => {
    await teacher.goto(`${SCHOOL}/admin`);
    await expect(teacher.getByRole("heading", { level: 1, name: "This page is for the school's admin." })).toBeVisible();
  });
});

test("26. A child's visit to the medical room reaches his family: Ms Joseph, the new nurse, writes Aarav's headache and sends him home; Pooja, his mother, reads it each time it changes, and Tarun, his Class teacher, is told", async ({ cast }) => {
  walks("/[school]/admin/staff/add", "/[school]/medical-room", "/parent", "/parent/children/[studentId]", "/[school]", "/[school]/students/[studentId]");
  const nurse = { name: "Ms Joseph", email: "ms.joseph@dev-school.test" };
  const child = "Aarav Test";

  // The sample school has no nurse, so Anita (admin) adds one: people of the kind Medical look after the medical room (docs/staff-kinds.md).
  const anita = await cast.as("anita");
  await step("Step 1: Anita adds Ms Joseph, whose account kind is Medical", async () => {
    await anita.goto(`${SCHOOL}/admin/staff/add`);
    const add = anita.getByRole("region", { name: "Add person" });
    await add.getByRole("combobox", { name: /^Account kind/ }).selectOption({ label: "Medical" });
    await add.getByRole("textbox", { name: /^Full name/ }).fill(nurse.name);
    await add.getByRole("textbox", { name: /^Email address/ }).fill(nurse.email);
    await add.getByRole("button", { name: "Add person" }).click();
    await expect(add.getByText(new RegExp(`^Added ${nurse.name}\\. Their sign-in is ready`))).toBeVisible();
  });

  const joseph = await cast.asNewcomer(nurse.name, nurse.email);
  await step("Step 2: Ms Joseph opens Medical room from her side menu, finds Aarav and reads his allergies, his conditions and his mother's phone before writing anything", async () => {
    // The Medical room's plan (Harsh, 22 December 2026), check 2. The facts are the sample school's, as journey 16 reads them.
    await joseph.getByRole("navigation", { name: "Main menu" }).getByRole("link", { name: "Medical room", exact: true }).click();
    await expect(joseph.getByRole("heading", { level: 1, name: "Medical room" })).toBeVisible();
    await joseph.getByRole("searchbox", { name: "Child" }).fill("Aarav");
    await joseph.getByRole("button", { name: "Find", exact: true }).click();
    await joseph.getByRole("link", { name: `Write a visit for ${child}` }).click();
    await expect(joseph.getByRole("heading", { level: 2, name: child })).toBeVisible();
    for (const fact of ["Peanuts", "Mild asthma", `${PEOPLE.pooja.name} (Mother), 9800000001`]) {
      await expect(joseph.getByRole("main").getByText(fact, { exact: true })).toBeVisible();
    }
  });

  await step("Step 3: Ms Joseph writes his headache, water and rest; he is still in the medical room", async () => {
    await joseph.getByRole("radio", { name: "Headache", exact: true }).check();
    await joseph.getByRole("textbox", { name: "Given", exact: true }).fill("Water and rest");
    // The school has not allowed private visits, so there is nothing to untick (Harsh, 22 December 2026).
    await expect(joseph.getByText("This child's family is told of every visit.", { exact: true })).toBeVisible();
    await expect(joseph.getByRole("checkbox", { name: "Tell family" })).toHaveCount(0);
    await joseph.getByRole("button", { name: "Save visit" }).click();
    const here = joseph.getByRole("region", { name: "Not finished" }).getByRole("listitem").filter({ hasText: child });
    await expect(here.getByText("Headache", { exact: true })).toBeVisible();
    await expect(here.getByText(/^Since \d{1,2}:\d{2} [ap]m$/)).toBeVisible();
  });

  // Each visit is told to the family as it is written, and the sample school allows no private visits (the plan, checks 3 to 5).
  const pooja = await cast.as("pooja");
  const line = (words: string) => pooja.getByRole("region", { name: "For your information" }).getByRole("listitem").filter({ hasText: words });
  await step("Step 4: Pooja reads on her home page that Aarav went to the medical room, why, what he was given, and that he is not yet marked as back in class or sent home", async () => {
    await pooja.goto("/parent");
    await expect(
      line(`${child} went to the medical room`).getByText(/^Headache · Given: Water and rest · Came \d{1,2}:\d{2} [ap]m · Not yet marked as back in class or sent home$/),
    ).toBeVisible();
  });

  await step("Step 5: Ms Joseph finishes the visit, sent home, and nobody is left in the medical room", async () => {
    await joseph.getByRole("button", { name: `Finish: ${child}` }).click();
    await joseph.getByRole("radio", { name: "Sent home", exact: true }).check();
    await joseph.getByRole("button", { name: "Save visit" }).click();
    await expect(joseph.getByText("Nobody is in the medical room.")).toBeVisible();
    const row = joseph.getByRole("region", { name: "Visits today" }).getByRole("row").filter({ hasText: child });
    await expect(row.getByText(/^Sent home, \d{1,2}:\d{2} [ap]m$/)).toBeVisible();
    await expect(row.getByText(nurse.name, { exact: true })).toBeVisible();
  });

  await step("Step 6: Pooja's line now says Aarav was sent home, and Open visit brings her to the visit on his page, with Ms Joseph's name", async () => {
    // As on a slow phone: she presses before any section of his page has come, and the attendance, above the visit,
    // comes last and pushes it down.
    await pooja.route(/\/api\/parent\/children\/[^/]+\/.+/, async (route) => {
      const wait = route.request().url().includes("/attendance") ? 5000 : 3000;
      await new Promise((resolve) => setTimeout(resolve, wait));
      await route.continue();
    });
    await pooja.goto("/parent");
    await expect(line(`${child} went to the medical room`)).toHaveCount(0);
    await line(`${child} was sent home from the medical room`).getByRole("link", { name: /^Open visit/ }).click();
    const visit = pooja.getByRole("region", { name: "Medical room" }).getByRole("listitem").first();
    await expect(visit.getByText("Headache", { exact: true })).toBeVisible();
    await expect(visit.getByText("Given: Water and rest", { exact: true })).toBeVisible();
    await expect(visit.getByText(/^Sent home, \d{1,2}:\d{2} [ap]m$/)).toBeVisible();
    await expect(visit.getByText(`Written by ${nurse.name}`)).toBeVisible();
    await expect(pooja.getByRole("region", { name: "Attendance" }).getByRole("status")).toHaveCount(0);
    await expect(visit).toBeInViewport();
  });

  // Tarun (teacher; Class teacher of 4-A) hears of it as he hears of a health change (Harsh, 21 December 2026, the
  // families-own-details plan, Q1 a); only the medical room writes a visit (audit F-003).
  const tarun = await cast.as("tarun");
  await step("Finish: Tarun reads it under For your information and on Aarav's page, and has no Medical room in his side menu", async () => {
    await tarun.goto(SCHOOL);
    const told = tarun.getByRole("region", { name: "For your information" }).getByRole("listitem").filter({ hasText: `${child} was sent home from the medical room` });
    await expect(told.getByText(/^Headache · /)).toBeVisible();
    await expect(tarun.getByRole("navigation", { name: "Main menu" }).getByRole("link", { name: "Medical room", exact: true })).toHaveCount(0);
    await told.getByRole("link", { name: /^Open record/ }).click();
    await expect(tarun.getByRole("heading", { level: 1, name: child })).toBeVisible();
    await expect(tarun.getByRole("main").getByText(/Water and rest/)).toBeVisible();
  });
});

test("41. Parents check a child's details before an official form: Rahat asks Meera Nair by itself before Rohan's transfer certificate, Omkar asks her about his father's name on Board registration, and once she corrects it and confirms, Omkar reads who confirmed and when", async ({ cast }) => {
  walks(
    "/[school]/admin/settings",
    "/[school]/admin/classes",
    "/[school]/admin/classes/[classId]",
    "/[school]/students",
    "/[school]/students/admit",
    "/parent",
    "/parent/children/[studentId]",
    "/[school]/students/board-registration",
  );
  const child = "Rohan Nair";
  const meera = { name: "Meera Nair", email: "meera.nair@nairs.test" };

  // Only a CBSE school registers Classes 9 to 12 with CBSE, and the sample school has no board and nobody in Class IX.
  const anita = await cast.as("anita");
  await step("Step 1: Anita saves CBSE as the school's board and adds Section 9-B", async () => {
    await anita.goto(`${SCHOOL}/admin/settings`);
    const details = anita.getByRole("region", { name: "School details" });
    await details.getByRole("group", { name: "Suggestions for the board" }).getByRole("button", { name: "CBSE", exact: true }).click();
    await details.getByRole("button", { name: "Save", exact: true }).click();
    await expect(details.getByText("Saved.")).toBeVisible();
    await anita.goto(`${SCHOOL}/admin/classes`);
    await anita.getByRole("link", { name: "Class IX", exact: true }).click();
    const sections = anita.getByRole("region", { name: /^Sections/ });
    await sections.getByRole("textbox", { name: /^Name/ }).fill("B");
    await sections.getByRole("button", { name: "Add Section" }).click();
    await expect(sections.getByText("9-B added.")).toBeVisible();
  });

  // Omkar (office; admits children) writes the father's name as the family said it on the phone, with an initial.
  const omkar = await cast.as("omkar");
  await step("Step 2: Omkar admits Rohan Nair into 9-B and gives his mother, Meera Nair, the family's sign-in", async () => {
    await omkar.goto(`${SCHOOL}/students`);
    await omkar.getByRole("link", { name: "Admit child", exact: true }).click();
    await expect(omkar.getByRole("heading", { level: 1, name: "Admit a child" })).toBeVisible();
    await omkar.getByRole("textbox", { name: /^First name/ }).fill("Rohan");
    await omkar.getByRole("textbox", { name: /^Last name/ }).fill("Nair");
    await omkar.getByLabel(/^Birth date/).fill("2012-08-19");
    await omkar.getByRole("textbox", { name: /^Admission number/ }).fill("DS-2026-901");
    await omkar.getByRole("combobox", { name: "Class", exact: true }).selectOption({ label: "Class IX" });
    await expect(omkar.getByRole("combobox", { name: /^Section/ }).locator("option:checked")).toHaveText(/^9-B/);
    await omkar.getByRole("textbox", { name: /^Father's name/ }).fill("S. Nair");
    await omkar.getByRole("textbox", { name: /^Mother's name/ }).fill(meera.name);
    await omkar.getByRole("textbox", { name: /^Mother's email/ }).fill(meera.email);
    await omkar.getByRole("group", { name: /^Rahat sign-in/ }).getByRole("radio", { name: `Mother: ${meera.email}` }).check();
    await omkar.getByRole("button", { name: "Admit", exact: true }).click();
    await expect(omkar.getByRole("heading", { level: 1, name: child })).toBeVisible();
  });

  // Meera (parent; mother of Rohan in 9-B) thinks the family is moving. A transfer certificate is an official form, so
  // Rahat asks the family to check his details from 30 days before his last day (Harsh, 22 December 2026; the plan's check 6).
  const parent = await cast.asNewcomer(meera.name, meera.email);
  const waiting = parent.getByRole("region", { name: "Waiting for you" });
  const leaving = parent.getByRole("region", { name: "Leaving the school" });
  await step("Step 3: Meera signs in, says Rohan is her child, and informs the school that his last day is within two weeks", async () => {
    await parent.getByRole("button", { name: "Correct", exact: true }).click();
    await parent.getByRole("button", { name: "My child", exact: true }).click();
    await leaving.getByRole("button", { name: "Inform school that Rohan is leaving" }).click();
    await leaving.getByLabel("Last day").fill(leavesWithinTwoWeeks(today(), await daysRahatAsksForCbse(today())));
    await leaving.getByRole("textbox", { name: /^Reason/ }).fill("We are moving to Pune.");
    await leaving.getByRole("button", { name: "Inform school", exact: true }).click();
    await expect(leaving.getByText(/^You told the school Rohan is leaving\./)).toBeVisible();
  });

  const item = waiting.getByRole("listitem").filter({ hasText: "Check Rohan's details" });
  await step("Step 4: at Rahat's next hourly check Meera is asked, though nobody in the office pressed anything: Check Rohan's details, needed for his transfer certificate", async () => {
    await rahatAsksFamiliesBeforeForms();
    await parent.reload();
    await expect(item.getByText("Needed for: Transfer certificate")).toBeVisible();
  });

  await step("Step 5: the family stays after all: Meera takes the notice back, and nobody asks her about a transfer certificate any more (#1639)", async () => {
    await leaving.getByRole("button", { name: "Take back", exact: true }).click();
    await leaving.getByRole("button", { name: "Take back", exact: true }).click();
    await expect(leaving.getByRole("button", { name: "Inform school that Rohan is leaving" })).toBeVisible();
    await parent.reload();
    await expect(leaving.getByRole("button", { name: "Inform school that Rohan is leaving" })).toBeVisible();
    await expect(waiting.getByText("Transfer certificate")).toHaveCount(0);
  });

  // The office types the APAAR ID (audit F-006 a); a name is the family's to change, so Omkar can only ask (audit F-004).
  const nineB = omkar.getByRole("table", { name: "9-B" });
  const row = nineB.getByRole("row").filter({ hasText: child });
  await step("Step 6: Omkar opens Board registration; a note he has begun to the family stays when he presses Add for the APAAR ID; he adds that ID, and asks the family about Rohan's father's name, which has an initial", async () => {
    await omkar.goto(`${SCHOOL}/students`);
    await omkar.getByRole("link", { name: "Board registration", exact: true }).click();
    await expect(omkar.getByRole("heading", { level: 1, name: "Board registration" })).toBeVisible();
    await omkar.getByRole("link", { name: "Open 9-B" }).click();
    await expect(row.getByText("Unconfirmed")).toBeVisible();
    // A save loads the page again, so one box is open at a time, and one with his own words is never closed for another.
    await row.getByRole("button", { name: "Ask Rohan Nair's family: Father's name" }).click();
    const note = row.getByRole("textbox", { name: /^Note/ });
    await note.fill("Is it Suresh?");
    await row.getByRole("button", { name: "Add Rohan Nair's APAAR ID" }).click();
    await expect(row.getByText("Send or cancel this first.")).toBeVisible();
    await expect(note).toHaveValue("Is it Suresh?");
    await expect(note).toBeFocused();
    await expect(row.getByRole("textbox", { name: /^APAAR ID/ })).toHaveCount(0);
    await row.getByRole("button", { name: "Cancel", exact: true }).click();
    await row.getByRole("button", { name: "Add Rohan Nair's APAAR ID" }).click();
    // A box with only a dash in it is refused, never read as taking a number off; and once he has pressed Save it says why, not to save first.
    await row.getByRole("textbox", { name: /^APAAR ID/ }).fill("-");
    await row.getByRole("button", { name: "Ask Rohan Nair's family: Father's name" }).click();
    await expect(row.getByText("Save or cancel this first.")).toBeVisible();
    await row.getByRole("button", { name: "Save", exact: true }).click();
    await expect(row.getByText("An APAAR ID is 12 digits.")).toBeVisible();
    await expect(row.getByText("Save or cancel this first.")).toHaveCount(0);
    await row.getByRole("textbox", { name: /^APAAR ID/ }).fill("345678901234");
    await row.getByRole("button", { name: "Save", exact: true }).click();
    await expect(row.getByText("345678901234", { exact: true })).toBeVisible();
    await expect(row.getByRole("button", { name: "Change" })).toHaveCount(0);
    await row.getByRole("button", { name: "Ask Rohan Nair's family: Father's name" }).click();
    await row.getByRole("button", { name: "Send", exact: true }).click();
    await expect(row.getByText(/^Asked on /).last()).toBeVisible();
    await expect(row.getByRole("button", { name: "Ask Rohan Nair's family: Father's name" })).toHaveCount(0);
  });

  // Tarun (teacher; Class teacher of 4-A) admits nobody, so the page is not his (the plan's check 8).
  const tarun = await cast.as("tarun");
  await step("Step 7: Tarun has no Board registration on Students, and its address tells him whom it is for", async () => {
    await tarun.goto(`${SCHOOL}/students`);
    await expect(tarun.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(tarun.getByRole("link", { name: "Board registration" })).toHaveCount(0);
    await tarun.goto(`${SCHOOL}/students/board-registration`);
    await expect(tarun.getByRole("heading", { level: 1, name: "This page is for the staff who admit children." })).toBeVisible();
    await expect(tarun.getByText(child)).toHaveCount(0);
  });

  const details = parent.getByRole("region", { name: "Details" });
  const confirmation = details.getByRole("group", { name: "Confirmation" });
  const confirmed = /^Confirmed by Meera Nair \(mother\), \d{1,2} [A-Z][a-z]+ \d{4}$/;
  await step("Step 8: Meera finds what Omkar asked, corrects the father's name to Suresh Nair and confirms, and the item goes", async () => {
    await parent.reload();
    await expect(item.getByText("To check: Father's name")).toBeVisible();
    await item.getByRole("link", { name: /^Check/ }).click();
    const father = details.getByRole("group", { name: "Father's name" });
    await father.getByRole("button", { name: "Change" }).click();
    await details.getByRole("textbox", { name: "Father's name" }).fill("Suresh Nair");
    // The family's one sign-in serves both parents, so the visit's first change asks who is making it.
    await details.getByRole("radio", { name: "Meera Nair (mother)" }).check();
    await details.getByRole("button", { name: "Save", exact: true }).click();
    await expect(father.getByText("Suresh Nair")).toBeVisible();
    await confirmation.getByRole("button", { name: "Confirm", exact: true }).click();
    await confirmation.getByRole("button", { name: "Confirm", exact: true }).click();
    await expect(confirmation.getByText(confirmed)).toBeVisible();
    await parent.reload();
    await expect(confirmation.getByText(confirmed)).toBeVisible();
    await expect(item).toHaveCount(0);
  });

  await step("Finish: on Board registration Omkar reads Suresh Nair, that Meera confirmed, with the date, and nothing left to check", async () => {
    await omkar.reload();
    await expect(row.getByText("Suresh Nair", { exact: true })).toBeVisible();
    await expect(row.getByText(confirmed)).toBeVisible();
    await expect(row.getByText("Nothing", { exact: true })).toBeVisible();
    await expect(omkar.getByText("All confirmed", { exact: true })).toBeVisible();
    await expect(omkar.getByText("None to check", { exact: true })).toBeVisible();
  });
});

// Each school sets when families come to a parent-teacher meeting by their
// child's roll number, such as roll numbers 1 to 15 in the first hour (Harsh,
// 5 December 2026, audit F-286). Every Section counts its own roll numbers.
// The sample school's 4-A has Aarav (1), Diya (2) and Kabir (3), and Vihaan (4)
// once journey 7 has admitted him; two roll numbers a slot keeps the slots small.
test("47. Families come to the parent-teacher meeting at their child's time: Anita adds a PTM for Class IV and sets times by roll number, Tarun sees who comes when on Your Class, and Pooja sees Aarav's time on the School calendar", async ({ cast }) => {
  walks("/[school]/admin/calendar", "/[school]/admin/settings", "/[school]/your-class", "/parent/calendar");
  const day = nextSchoolDay();
  const first = "9 am to 9:30 am (roll numbers 1 to 2)";
  const second = "9:30 am to 10 am (roll numbers 3 to 4)";

  // Anita (admin) puts the meeting on the school calendar, for Class IV only.
  const anita = await cast.as("anita");
  await step(`Step 1: Anita adds a PTM for Class IV on ${spoken(day)} in School set-up's Calendar`, async () => {
    await anita.goto(`${SCHOOL}/admin/calendar`);
    await expect(anita.getByRole("heading", { level: 1, name: "Calendar" })).toBeVisible();
    // The sample school's session has no calendar until a run on a closed day starts one;
    // "Every Saturday" is the week journeys/school-day.ts would add.
    const start = anita.getByRole("button", { name: "Start calendar" });
    if ((await start.count()) > 0) {
      await anita.getByRole("radio", { name: "Every Saturday" }).check();
      await start.click();
    }
    await anita.getByRole("button", { name: "Add day", exact: true }).click();
    const add = anita.getByRole("region", { name: "Add day" });
    await add.getByRole("radio", { name: /^PTM\b/ }).check();
    await add.getByRole("textbox", { name: /^Name/ }).fill("PTM");
    await add.getByLabel(/^First day/).fill(day);
    await add.getByLabel(/^Last day/).fill(day);
    await add.getByRole("radio", { name: "Some Classes" }).check();
    await add.getByRole("checkbox", { name: "Class IV" }).check();
    await add.getByRole("button", { name: "Add day", exact: true }).click();
    await expect(add).toHaveCount(0);
    // A day in the next seven days asks whether to tell staff and families; the journey does not.
    const notNow = anita.getByRole("button", { name: "No, thanks" });
    if ((await notNow.count()) > 0) await notNow.click();
  });

  await step("Step 2: on Settings, Anita sets the first slot at 9 am, 2 roll numbers a slot, 30 minutes each", async () => {
    await anita.goto(`${SCHOOL}/admin/settings`);
    const card = anita.getByRole("region", { name: "Parent-teacher meetings" });
    await expect(card.getByText("No times by roll number: families aren't given a time.")).toBeVisible();
    await card.getByLabel(/^First slot/).fill("09:00");
    await card.getByRole("textbox", { name: /^Roll numbers/ }).fill("2");
    await card.getByRole("textbox", { name: /^Slot length/ }).fill("30");
    await card.getByRole("button", { name: "Save", exact: true }).click();
    await expect(card.getByText("Saved.")).toBeVisible();
    // Slots of 30 minutes for 2 roll numbers from 9 am: the 29th slot, 11 pm to 11:30 pm, is the last before midnight.
    await expect(card.getByText(`${first}, then ${second}, and so on. The times reach roll number 58 before midnight; a later roll number gets no time.`)).toBeVisible();
  });

  // Tarun (teacher; Class teacher of 4-A) sees which families come in each slot.
  const tarun = await cast.as("tarun");
  await step("Step 3: on Your Class, Tarun sees the meeting with Aarav and Diya at 9 am and Kabir at 9:30 am", async () => {
    await tarun.goto(`${SCHOOL}/your-class`);
    const meeting = tarun.getByRole("region", { name: "Parent-teacher meeting" });
    await expect(meeting.getByText(`Next meeting: ${dayInWords(day)}`)).toBeVisible();
    const slot1 = meeting.getByRole("listitem").filter({ hasText: first });
    await expect(slot1.getByRole("link", { name: "Aarav Test", exact: true })).toBeVisible();
    await expect(slot1.getByRole("link", { name: "Diya Test", exact: true })).toBeVisible();
    await expect(meeting.getByRole("listitem").filter({ hasText: second }).getByRole("link", { name: "Kabir Test", exact: true })).toBeVisible();
  });

  // Pooja (parent; mother of Aarav in 4-A) reads Aarav's time, the same as Tarun's list.
  const pooja = await cast.as("pooja");
  await step("Finish: Pooja's School calendar shows the PTM with Aarav's time, 9 am to 9:30 am", async () => {
    await pooja.goto("/parent/calendar?tab=school");
    // The day shows under "Coming up" and again in its month, like every day on this page.
    await expect(pooja.getByText(`Aarav Test: ${first}`).first()).toBeVisible();
  });
});

test("38. Next year's Sections: Anita gives Vikram, an accountant, Section allotment for Class V; he starts its list, marks Kabir as repeating and saves; Priya reads it; Class IV's list is not saved until Kabir is placed, and Nursery's empty list is saved as it is", async ({ cast }) => {
  walks(
    "/[school]/admin/session",
    "/[school]/admin/classes",
    "/[school]/admin/classes/[classId]",
    "/[school]/admin/staff/add",
    "/[school]",
    "/[school]/next-year",
    "/[school]/next-year/[classId]",
    "/[school]/classes",
    "/parent/children/[studentId]",
  );
  const vikram = { name: "Vikram Sen", email: "vikram.sen@dev-school.test" };
  // The sample school's session runs from 1 April to 31 March; next year's is the one after it.
  const starts = Number(today().slice(0, 4)) + (today().slice(5) >= "04-01" ? 1 : 0);
  const year = `${starts}-${String((starts + 1) % 100).padStart(2, "0")}`;
  const placed = (page: Page, child: string, section: string) => expect(page.getByRole("row", { name: new RegExp(child) }).getByRole("cell", { name: section, exact: true }).last()).toBeVisible();

  const anita = await cast.as("anita");
  await step(`Step 1: Anita adds next year's session, with Nursery-A, 4-A and 5-A in it`, async () => {
    await anita.goto(`${SCHOOL}/admin/session`);
    await anita.getByRole("button", { name: "Add session", exact: true }).click();
    const another = anita.getByRole("region", { name: "Add another session." });
    await another.getByRole("textbox", { name: /^Name/ }).fill(year);
    await another.getByLabel(/^Starts on/).fill(`${starts}-04-01`);
    await another.getByLabel(/^Ends on/).fill(`${starts + 1}-03-31`);
    await another.getByRole("button", { name: "Add session", exact: true }).click();
    await expect(anita.getByRole("heading", { name: year, exact: true })).toBeVisible();
    for (const [name, section] of [["Nursery", "Nursery-A"], ["Class IV", "4-A"], ["Class V", "5-A"]] as const) {
      await anita.goto(`${SCHOOL}/admin/classes`);
      await anita.getByRole("link", { name, exact: true }).click();
      await expect(anita.getByRole("heading", { level: 1, name, exact: true })).toBeVisible();
      await anita.getByRole("link", { name: year }).click();
      await expect(anita.getByRole("heading", { level: 2, name: `Sections in ${year}` })).toBeVisible();
      await anita.getByRole("textbox", { name: /^Name/ }).last().fill("A");
      await anita.getByRole("button", { name: "Add Section", exact: true }).click();
      await expect(anita.getByText(section, { exact: true })).toBeVisible();
    }
  });

  await step("Step 2: Anita adds Vikram Sen, an accountant, with Section allotment for Class V", async () => {
    await anita.goto(`${SCHOOL}/admin/staff/add`);
    const add = anita.getByRole("region", { name: "Add person" });
    await add.getByRole("combobox", { name: /^Account kind/ }).selectOption({ label: "Accounts" });
    await add.getByRole("combobox", { name: /^Post title/ }).selectOption({ label: "Accountant" });
    await add.getByRole("textbox", { name: /^Full name/ }).fill(vikram.name);
    await add.getByRole("textbox", { name: /^Email address/ }).fill(vikram.email);
    await add.getByRole("checkbox", { name: "Section allotment" }).check();
    await add.getByRole("checkbox", { name: "Class V", exact: true }).check();
    await add.getByRole("button", { name: "Add person" }).click();
    await expect(add.getByText(new RegExp(`^Added ${vikram.name}\\. Their sign-in is ready.* Recorded 1 thing they do\\.`))).toBeVisible();
  });

  const holder = await cast.asNewcomer(vikram.name, vikram.email);
  await step("Step 3: Vikram opens next year's Sections from his home page and starts Class V's list, which keeps 4-A together as 5-A", async () => {
    await holder.getByRole("link", { name: "next year's Sections" }).click();
    await expect(holder.getByRole("heading", { level: 1, name: "Next year's Sections" })).toBeVisible();
    // Only the Class he holds; Class IV's list is somebody else's.
    await expect(holder.getByRole("link", { name: /^Class IV\b/ })).toHaveCount(0);
    await holder.getByRole("link", { name: /^Class V\b/ }).click();
    await holder.getByRole("button", { name: "Start", exact: true }).click();
    await placed(holder, "Aarav Test", "5-A");
    await placed(holder, "Kabir Test", "5-A");
    await expect(holder.getByRole("row", { name: /Aarav Test/ })).toContainText("kept together");
  });

  await step("Step 4: Vikram opens Aarav's published marks beside the list, from his average", async () => {
    await holder.getByRole("row", { name: /Aarav Test/ }).getByRole("link", { name: /Aarav Test's marks/ }).click();
    // Beside the list: Aarav's own page keeps its marks shut to Vikram, who sees them only while Aarav is coming up to his list.
    const marks = holder.getByRole("region", { name: "Aarav Test's marks" });
    await expect(marks).toContainText("Mathematics");
    await marks.getByRole("link", { name: "Close", exact: true }).click();
    await expect(marks).toHaveCount(0);
  });

  await step("Step 5: Vikram marks Kabir as repeating Class IV and saves the list", async () => {
    await holder.getByRole("checkbox", { name: "Choose Kabir Test" }).check();
    await holder.getByRole("button", { name: "Repeat", exact: true }).click();
    await expect(holder.getByRole("heading", { level: 2, name: "Not coming up" })).toBeVisible();
    await expect(holder.getByRole("row", { name: /Kabir Test/ })).toHaveCount(0);
    await holder.getByRole("button", { name: "Save", exact: true }).click();
    await expect(holder.getByText(new RegExp(`^Saved by ${vikram.name} on `))).toBeVisible();
  });

  const priya = await cast.as("priya");
  await step("Step 6: Priya, the principal, opens the saved list from Classes and has nothing to press", async () => {
    await priya.goto(`${SCHOOL}/classes`);
    await priya.getByRole("link", { name: "Next year's Sections" }).click();
    await priya.getByRole("link", { name: /^Class V\b.*Saved/ }).click();
    await placed(priya, "Aarav Test", "5-A");
    await expect(priya.getByRole("button", { name: /^(Move|Repeat|Leaving|Save|Take back)$/ })).toHaveCount(0);
  });

  await step("Step 7: Anita cannot save Class IV's list while Kabir is not yet placed; she puts him in 4-A and saves", async () => {
    await anita.goto(`${SCHOOL}/next-year`);
    await anita.getByRole("link", { name: /^Class IV\b/ }).click();
    await anita.getByRole("button", { name: "Start", exact: true }).click();
    await expect(anita.getByRole("row", { name: /Kabir Test/ })).toContainText("Not yet placed");
    await anita.getByRole("button", { name: "Save", exact: true }).click();
    await expect(anita.getByText("Kabir Test isn't placed yet. Choose a Section, Repeat or Leaving, then save.")).toBeVisible();
    // The refusal has ticked him already.
    await expect(anita.getByRole("checkbox", { name: "Choose Kabir Test" })).toBeChecked();
    await anita.getByRole("combobox", { name: "Section", exact: true }).selectOption({ label: "4-A" });
    await anita.getByRole("button", { name: "Move", exact: true }).click();
    await expect(anita.getByRole("row", { name: /Kabir Test/ })).toContainText("By hand, Anita Admin Test");
    await anita.getByRole("button", { name: "Save", exact: true }).click();
    await expect(anita.getByText(/^Saved by Anita Admin Test on /)).toBeVisible();
  });

  await step("Step 8: nobody comes up to Nursery, the school's first Class: Anita starts its list, which is empty, and saves it", async () => {
    await anita.goto(`${SCHOOL}/next-year`);
    await anita.getByRole("link", { name: /^Nursery\b/ }).click();
    await anita.getByRole("button", { name: "Start", exact: true }).click();
    await expect(anita.getByText("No children are on this list now.")).toBeVisible();
    await anita.getByRole("button", { name: "Save", exact: true }).click();
    await expect(anita.getByText(/^Saved by Anita Admin Test on /)).toBeVisible();
    await expect(anita.getByRole("button", { name: "Save", exact: true })).toHaveCount(0);
  });

  await step("Finish: the page is not for Tarun or Omkar, and Pooja still sees Aarav in 4-A", async () => {
    for (const who of ["tarun", "omkar"] as const) {
      const other = await cast.as(who);
      await other.goto(`${SCHOOL}/next-year`);
      await expect(other.getByText("This page is for whoever arranges Sections for next year, the principal and the school's admin.")).toBeVisible();
    }
    const pooja = await cast.as("pooja");
    await pooja.getByRole("link", { name: /Aarav/ }).first().click();
    await expect(pooja.getByText(/\b4-A\b/).first()).toBeVisible();
    await expect(pooja.getByText(/\b5-A\b/)).toHaveCount(0);
  });
});

/** The day after `day` ("2026-12-22" gives "2026-12-23"). */
function dayAfter(day: string): string {
  const next = new Date(`${day}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return next.toISOString().slice(0, 10);
}

test("35. A child's move to another Section is planned: Anita adds 4-B to Class IV and plans Diya's move there for tomorrow, seeing before she confirms the groups Diya leaves and joins; Diya's record shows the move until its day, Tarun hears of it only on that day, and Diya stays on today's 4-A class attendance page", async ({ cast }) => {
  walks(
    "/[school]/admin/classes",
    "/[school]/admin/classes/[classId]",
    "/[school]/students",
    "/[school]/students/[studentId]",
    "/[school]",
    "/[school]/sections/[sectionId]/attendance",
  );
  const child = "Diya Test";
  // Tomorrow as the record says it ("Wednesday, 23 December 2026").
  const tomorrow = dayAfter(today());
  const from = `${spoken(tomorrow).replace(/^(\w+) /, "$1, ")} ${tomorrow.slice(0, 4)}`;
  // Class IV's four subjects are each taught to a whole Section (supabase/seed.sql), so a new Section gets its own group of each.
  const subjects = ["English", "EVS", "Hindi", "Mathematics"];

  // Anita (admin; may do anything in the school, placing children in any Section included).
  const anita = await cast.as("anita");
  await step("Step 1: under School set-up's Classes, Anita opens Class IV and adds Section B, with room for 40", async () => {
    await anita.goto(`${SCHOOL}/admin/classes`);
    await anita.getByRole("link", { name: "Class IV", exact: true }).click();
    await expect(anita.getByRole("heading", { level: 1, name: "Class IV" })).toBeVisible();
    await anita.getByRole("textbox", { name: /^Name/ }).fill("B");
    await anita.getByRole("textbox", { name: /^Capacity/ }).fill("40");
    await anita.getByRole("button", { name: "Add Section", exact: true }).click();
    await expect(anita.getByText("4-B added.")).toBeVisible();
  });

  await step("Step 2: on Diya's record, Anita presses Move, chooses 4-B, and keeps tomorrow, the first day the form offers, as Diya's first day there", async () => {
    await anita.goto(`${SCHOOL}/students`);
    const find = anita.getByRole("search").filter({ has: anita.getByRole("searchbox", { name: "Find child" }) });
    await find.getByRole("searchbox", { name: "Find child" }).fill("Diya");
    await find.getByRole("button", { name: "Find", exact: true }).click();
    await anita.getByRole("link", { name: `Open ${child}'s record` }).click();
    await expect(anita.getByRole("heading", { level: 1, name: child })).toBeVisible();
    const move = anita.getByRole("region", { name: "Move to another Section" });
    await move.getByRole("button", { name: "Move", exact: true }).click();
    await move.getByRole("combobox", { name: "Section" }).selectOption({ label: "4-B · 0 of 40" });
    await expect(move.getByLabel("First day")).toHaveValue(tomorrow);
  });

  await step("Step 3: before Plan move, the form lists the groups Diya leaves in 4-A and joins in 4-B from tomorrow", async () => {
    // The office release's A4 (Harsh, 2 December 2026): "Rahat shows which of Rohan's groups end and which begin";
    // a whole Section's subjects follow the child to the new Section's (#1001, Harsh, 18 December 2026).
    const move = anita.getByRole("region", { name: "Move to another Section" });
    const leaves = move.locator("div").filter({ has: anita.getByText(`From ${from}, Diya leaves these groups:`, { exact: true }) }).last();
    const joins = move.locator("div").filter({ has: anita.getByText(`From ${from}, Diya joins these groups:`, { exact: true }) }).last();
    await expect(leaves.getByRole("listitem")).toHaveText(subjects.map((s) => `${s}, 4-A`));
    await expect(joins.getByRole("listitem")).toHaveText(subjects.map((s) => `${s}, 4-B`));
  });

  await step("Step 4: Anita presses Plan move, and Diya's record says she moves to 4-B from tomorrow, with Call off beside it", async () => {
    // A move for a later day is a plan that Rahat makes at the start of that day (the coordinator's design, 22 December 2026).
    const move = anita.getByRole("region", { name: "Move to another Section" });
    await move.getByRole("button", { name: "Plan move", exact: true }).click();
    await expect(anita.getByText(`Moves to 4-B from ${from}`, { exact: true })).toBeVisible();
    await expect(anita.getByRole("button", { name: "Call off", exact: true })).toBeVisible();
  });

  // Tarun (teacher; Class teacher of 4-A), whose class Diya leaves.
  const tarun = await cast.as("tarun");
  await step("Step 5: Tarun's home says nothing of the move yet, since a Class teacher hears of a planned move on its day", async () => {
    // Class teachers are told on the move's day; the line on the child's record shows it until then (the coordinator, 22 December 2026).
    await tarun.goto(SCHOOL);
    await expect(tarun.getByRole("link", { name: "Take attendance: Your class: 4-A" })).toBeVisible();
    await expect(tarun.getByRole("listitem").filter({ hasText: `${child} moves to 4-B` })).toHaveCount(0);
  });

  await step("Finish: Diya is still on today's 4-A class attendance page, since nothing about her place changes before the day", async () => {
    await tarun.getByRole("link", { name: "Take attendance: Your class: 4-A" }).click();
    await expect(tarun.getByRole("heading", { level: 1, name: "Attendance, 4-A" })).toBeVisible();
    await expect(tarun.getByRole("group", { name: `Attendance for ${child}` })).toBeVisible();
  });
});

test("17. A leaver's notes reach whoever takes her work: Anita gives the Teacher kind 60 days' notice, saves today as Sunita's last day (less than the 60 days' notice), gives her classes to Neha Kapoor, a new teacher, and makes Sunita's relieving letter from her Workspace; Sunita leaves a note for Hindi, 4-A; Anita reads it on Sunita's handover and in its PDF; Neha's part opens to her only from tomorrow", async ({ cast }) => {
  walks(
    "/[school]/admin/staff",
    "/[school]/admin/staff/add",
    "/[school]/admin/staff/kinds",
    "/[school]/admin/staff/people",
    "/[school]/admin/staff/[staffId]",
    "/[school]/workspace",
    "/[school]/workspace/[documentId]",
    "/[school]",
    "/[school]/handover/[staffId]",
  );
  const sunita = "Sunita Teacher Test";
  const neha = { name: "Neha Kapoor", email: "neha.kapoor@dev-school.test" };
  const note = "Chapter 7 is half-done. The poem recitation marks are in the Hindi register in the staff room.";
  // The day after her last day, when each part of her work opens to whoever took it (docs/leaving.md, "The staff handover package").
  const from = `${spoken(dayAfter(today())).replace(/^(\w+) /, "$1, ")} ${dayAfter(today()).slice(0, 4)}`;

  // Anita (admin) has hired Neha to take over from Sunita (teacher; Class teacher of 8-A, teaches 8-A and 4-A's Hindi).
  const anita = await cast.as("anita");
  await step("Step 1: Anita adds Neha Kapoor as a TGT teacher", async () => {
    await anita.goto(`${SCHOOL}/admin/staff/add`);
    const add = anita.getByRole("region", { name: "Add person" });
    await add.getByRole("combobox", { name: /^Post title/ }).selectOption({ label: "TGT" });
    await add.getByRole("textbox", { name: /^Full name/ }).fill(neha.name);
    await add.getByRole("textbox", { name: /^Email address/ }).fill(neha.email);
    await add.getByRole("button", { name: "Add person" }).click();
    await expect(add.getByText(new RegExp(`^Added ${neha.name}\\. Their sign-in is ready`))).toBeVisible();
  });

  // Each kind of staff can have its own notice days, settled in the onboarding week (Harsh, 5 December 2026,
  // audit F-153: "This number can be the same for every employee of the school or even might vary").
  // This file runs last (above), so the Teacher kind's 60 days reach no other journey.
  await step("Step 1b: on Kinds of account, Anita gives the Teacher kind 60 days' notice, and its card says so", async () => {
    await anita.goto(`${SCHOOL}/admin/staff/kinds`);
    const card = anita.getByRole("listitem").filter({ has: anita.getByRole("heading", { level: 3, name: "Teacher", exact: true }) });
    await card.getByRole("button", { name: "Edit the kind Teacher" }).click();
    await card.getByRole("textbox", { name: /^Notice period/ }).fill("60");
    await card.getByRole("button", { name: "Save", exact: true }).click();
    await expect(anita.getByText("Saved Teacher.")).toBeVisible();
    await expect(card.getByText("60 days' notice")).toBeVisible();
  });

  await step("Step 2: Anita saves today as Sunita's last day, which Rahat says is less than the Teacher kind's 60 days' notice, and her page lists what stands on Sunita after it", async () => {
    await anita.goto(`${SCHOOL}/admin/staff/people`);
    await anita.getByRole("link", { name: sunita, exact: true }).click();
    await expect(anita.getByRole("heading", { level: 1, name: sunita })).toBeVisible();
    const details = anita.getByRole("region", { name: "Details" });
    await details.getByRole("button", { name: `Edit ${sunita}` }).click();
    await details.getByRole("textbox", { name: /^Left on/ }).fill(today());
    // Said beside the day, never a refusal (the owner's question 4, 29 November 2026).
    await expect(details.getByText("Less than the school's 60 days' notice")).toBeVisible();
    await details.getByRole("button", { name: "Save", exact: true }).click();
    await expect(details.getByText(new RegExp(`Last day ${Number(today().slice(8))} `))).toBeVisible();
    await expect(anita.getByRole("region", { name: /^\w+ things? stands? on Sunita Teacher Test after / })).toBeVisible();
  });

  await step("Step 3: under After Sunita leaves, Anita gives everything nobody has taken to Neha, from tomorrow", async () => {
    const plan = anita.getByRole("region", { name: `After ${sunita} leaves` });
    await plan.getByRole("combobox", { name: "New teacher" }).selectOption({ label: neha.name });
    await plan.getByRole("button", { name: "Give remaining" }).click();
    await anita.getByRole("button", { name: "Give", exact: true }).click();
    await expect(plan.getByText(`Given to ${neha.name}.`)).toBeVisible();
    await expect(plan.getByText(`Hindi, 4-A: ${neha.name} from ${from}`)).toBeVisible();
    await expect(plan.getByText(`Class teacher of 8-A: ${neha.name} from ${from}`)).toBeVisible();
  });

  // Whoever issues the school's relieving letters makes them, from the Workspace (audit F-062; Harsh, 5 December 2026);
  // Anita holds "Issue relieving letters" as the admin always does. That a holder from the office makes one too is
  // checked on a real database ("once the admin gives Mr Verma (office) 'Issue relieving letters', he makes ...").
  await step("Step 3b: in her Workspace, under Relieving letters, Anita finds Sunita with her last day and makes her letter, which opens titled with Sunita's name", async () => {
    // Step 5 picks up again on Sunita's page, so Anita returns to it at the end.
    const sunitaPage = anita.url();
    await anita.goto(`${SCHOOL}/workspace`);
    const letters = anita.getByRole("region", { name: "Relieving letters" });
    const row = letters.getByRole("listitem").filter({ hasText: sunita });
    await expect(row.getByText(new RegExp(`^Last day ${Number(today().slice(8))} `))).toBeVisible();
    await row.getByRole("button", { name: `Make letter, ${sunita}` }).click();
    await expect(anita.getByRole("heading", { level: 1, name: `Relieving letter: ${sunita}` })).toBeVisible({ timeout: testLimit(30_000) });
    await anita.goto(sunitaPage);
  });

  // Sunita, on her last day, finds what only she can finish on her home page.
  const leaver = await cast.as("sunita");
  await step("Step 4: Sunita finds Handover notes under Before your last day and saves a note for Hindi, 4-A", async () => {
    const before = leaver.getByRole("region", { name: "Before your last day" });
    await expect(before.getByRole("heading", { level: 3, name: "Handover notes" })).toBeVisible();
    await expect(before.getByText("0 of 5 parts have a note.", { exact: false })).toBeVisible();
    const part = before.getByRole("listitem").filter({ has: leaver.getByRole("textbox", { name: "Hindi, 4-A", exact: true }) });
    await part.getByRole("textbox", { name: "Hindi, 4-A", exact: true }).fill(note);
    await part.getByRole("button", { name: "Save", exact: true }).click();
    await expect(part.getByRole("status")).toHaveText("Saved.");
  });

  await step("Step 5: Anita opens Sunita's handover: Hindi, 4-A is taken by Neha from tomorrow, with Sunita's note", async () => {
    await anita.reload();
    await anita.getByRole("link", { name: "Open handover" }).click();
    await expect(anita.getByRole("heading", { level: 1, name: `${sunita}'s handover` })).toBeVisible();
    const card = anita.locator("section, article, li").filter({ has: anita.getByRole("heading", { name: "Hindi, 4-A", exact: true }) }).last();
    await expect(card.getByText(`Taken by ${neha.name} from ${from}`)).toBeVisible();
    await expect(card.getByText(note)).toBeVisible();
  });

  await step("Step 6: Anita downloads the handover as a PDF, which holds Sunita's note for Hindi, 4-A", async () => {
    // The PDF is printed with Chromium on the server, which starts for the first print (up to 25 seconds, lib/documents/print/pdf.ts).
    const download = anita.waitForEvent("download", { timeout: testLimit(60_000) });
    await anita.getByRole("button", { name: "Download PDF" }).click();
    const file = await (await download).createReadStream();
    const chunks: Buffer[] = [];
    for await (const chunk of file) chunks.push(chunk as Buffer);
    const words = await pdfWords(Buffer.concat(chunks));
    expect(words).toContain("Hindi, 4-A");
    expect(words).toContain(note);
  });

  // Neha signs in on her first day; Sunita's work is hers only from the day after Sunita's last day (Harsh, 3 December 2026).
  const teacher = await cast.asNewcomer(neha.name, neha.email);
  await step("Finish: today Neha has no Handed over to you on her home page, and Sunita's handover shows her nothing yet", async () => {
    await expect(teacher.getByRole("heading", { name: "Handed over to you" })).toHaveCount(0);
    await teacher.goto(anita.url().replace(/^https?:\/\/[^/]+/, ""));
    await expect(teacher.getByText("There is nothing here for you.")).toBeVisible();
  });
});
