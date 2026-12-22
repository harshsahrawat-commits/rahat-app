// User journeys of people joining and leaving the school (docs/user-journeys.md,
// journeys 7, 11, 17 and 38): a new family applies on the public admission form
// and the office admits the child, the admin adds a new teacher who signs in, an
// accountant the admin chose arranges next year's Sections, and a leaving
// teacher's handover notes reach the admin and wait for the new teacher who
// takes her work. What each expects comes from decisions already recorded
// (docs/admissions.md, docs/staff-kinds.md, docs/school-architecture.md, docs/leaving.md), never from what
// the code happens to do.
//
// This file runs last of all (Playwright takes the files in the order of
// their names, and "welcome" comes after every other): it adds a child to 4-A
// and teachers to the staff, and gives Sunita a last day, and the journeys
// before it count the children of 4-A, the teachers free for a substitution
// and Sunita's classes as the sample school has them. A new journey that adds
// people to the school, or gives one a last day, goes here, and journey 17,
// which ends Sunita's work, stays the last of all.
import type { Page } from "@playwright/test";
import { testLimit } from "../lib/test-time";
import { SCHOOL, expect, pdfWords, spoken, step, test, today, walks } from "./kit";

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
    await guptas.getByRole("checkbox", { name: "The information in this form is true to the best of my knowledge." }).check();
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

test("38. Next year's Sections: Anita gives Vikram, an accountant, Section allotment for Class V; he starts its list, marks Kabir as repeating and saves; Priya reads it; Class IV's list is not saved until Kabir is placed", async ({ cast }) => {
  walks(
    "/[school]/admin/session",
    "/[school]/admin/classes",
    "/[school]/admin/classes/[classId]",
    "/[school]/admin/staff/add",
    "/[school]",
    "/[school]/next-year",
    "/[school]/next-year/[classId]",
    "/[school]/students/[studentId]",
    "/[school]/classes",
    "/parent/children/[studentId]",
  );
  const vikram = { name: "Vikram Sen", email: "vikram.sen@dev-school.test" };
  // The sample school's session runs from 1 April to 31 March; next year's is the one after it.
  const starts = Number(today().slice(0, 4)) + (today().slice(5) >= "04-01" ? 1 : 0);
  const year = `${starts}-${String((starts + 1) % 100).padStart(2, "0")}`;
  const placed = (page: Page, child: string, section: string) => expect(page.getByRole("row", { name: new RegExp(child) }).getByRole("cell", { name: section, exact: true }).last()).toBeVisible();

  const anita = await cast.as("anita");
  await step(`Step 1: Anita adds next year's session, with 4-A and 5-A in it`, async () => {
    await anita.goto(`${SCHOOL}/admin/session`);
    await anita.getByRole("button", { name: "Add session", exact: true }).click();
    const another = anita.getByRole("region", { name: "Add another session." });
    await another.getByRole("textbox", { name: /^Name/ }).fill(year);
    await another.getByLabel(/^Starts on/).fill(`${starts}-04-01`);
    await another.getByLabel(/^Ends on/).fill(`${starts + 1}-03-31`);
    await another.getByRole("button", { name: "Add session", exact: true }).click();
    await expect(anita.getByRole("heading", { name: year, exact: true })).toBeVisible();
    for (const name of ["Class IV", "Class V"]) {
      await anita.goto(`${SCHOOL}/admin/classes`);
      await anita.getByRole("link", { name, exact: true }).click();
      await expect(anita.getByRole("heading", { level: 1, name, exact: true })).toBeVisible();
      await anita.getByRole("link", { name: year }).click();
      await expect(anita.getByRole("heading", { level: 2, name: `Sections in ${year}` })).toBeVisible();
      await anita.getByRole("textbox", { name: /^Name/ }).last().fill("A");
      await anita.getByRole("button", { name: "Add Section", exact: true }).click();
      await expect(anita.getByText(name === "Class IV" ? "4-A" : "5-A", { exact: true })).toBeVisible();
    }
  });

  await step("Step 2: Anita adds Vikram Sen, an accountant, with Section allotment for Class V", async () => {
    await anita.goto(`${SCHOOL}/admin/staff/add`);
    const add = anita.getByRole("region", { name: "Add person" });
    await add.getByRole("combobox", { name: /^Kind of account/ }).selectOption({ label: "Accounts" });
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

  await step("Step 4: Vikram opens Aarav's marks from his average", async () => {
    await holder.getByRole("row", { name: /Aarav Test/ }).getByRole("link", { name: /Aarav Test's marks/ }).click();
    await expect(holder.getByRole("heading", { level: 1, name: /Aarav Test/ })).toBeVisible();
    await expect(holder.locator("#child-marks")).toContainText("Mathematics");
    await holder.goBack();
  });

  await step("Step 5: Vikram marks Kabir as repeating Class IV and saves the list", async () => {
    await holder.getByRole("checkbox", { name: "Choose Kabir Test" }).check();
    await holder.getByRole("button", { name: "Repeat", exact: true }).click();
    await expect(holder.getByRole("heading", { level: 2, name: "Repeating this year's Class" })).toBeVisible();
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

test("17. A leaver's notes reach whoever takes her work: Anita saves today as Sunita's last day and gives her classes to Neha Kapoor, a new teacher; Sunita leaves a note for Hindi, 4-A; Anita reads it on Sunita's handover and in its PDF; Neha's part opens to her only from tomorrow", async ({ cast }) => {
  walks("/[school]/admin/staff", "/[school]/admin/staff/add", "/[school]/admin/staff/people", "/[school]/admin/staff/[staffId]", "/[school]", "/[school]/handover/[staffId]");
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

  await step("Step 2: Anita saves today as Sunita's last day, and her page lists what stands on Sunita after it", async () => {
    await anita.goto(`${SCHOOL}/admin/staff/people`);
    await anita.getByRole("link", { name: sunita, exact: true }).click();
    await expect(anita.getByRole("heading", { level: 1, name: sunita })).toBeVisible();
    const details = anita.getByRole("region", { name: "Details" });
    await details.getByRole("button", { name: `Edit ${sunita}` }).click();
    await details.getByRole("textbox", { name: /^Left on/ }).fill(today());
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
