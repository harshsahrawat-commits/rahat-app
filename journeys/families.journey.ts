// User journeys between a teacher and families (docs/user-journeys.md,
// journeys 5, 6, 19, 21, 23 and 39): a notice that reaches only the families
// it is for, a parent's message with the teacher's reply, a family keeping a
// child's details and health right, a family's own contact email, and a child
// collected early at reception reaching his Class teacher and his family. What
// each expects comes from decisions already recorded, never from what the
// code happens to do.
import { PEOPLE, SCHOOL, codeFor, expect, mailTo, nextSchoolDay, signIn, step, test, walks } from "./kit";

/** 8-A, the Section whose families must not get 4-A's notice (supabase/seed.sql). */
const SECTION_8A = "de000000-0000-4000-8000-000000000a81";

test("5. A notice reaches the right families: Tarun asks 4-A's families to send colours and adds the list he gave out on paper, Pooja finds it waiting for her and opens the list, 8-A's families never get it, and a notice that only gives news stays in Pooja's list until she clears it", async ({ cast }) => {
  walks("/[school]/notices/new", "/[school]/notices/[noticeId]", "/parent/children/[studentId]", "/parent/notices/[noticeId]", "/parent/notices", "/[school]/classes/sections/[sectionId]/notices");
  const title = "Please send colours on the next school day";
  const news = "Gate 2 is closed today";

  // The sheet also goes home on paper: "no matter if the student keeps … the physical piece of paper or not, the information is still
  // sent to the parent" (Harsh, 22 December 2026).
  const list = "Colours to bring.pdf";

  // Tarun (teacher; Class teacher of 4-A) writes once, for 4-A's families; a deadline puts it under Waiting for you.
  const tarun = await cast.as("tarun");
  await step("Step 1: Tarun writes a notice to the parents of 4-A, with a deadline, adds the list as a PDF, and sends it", async () => {
    await tarun.goto(`${SCHOOL}/notices/new`);
    await tarun.getByRole("radio", { name: "Parents of a Section" }).check();
    await tarun.getByRole("combobox", { name: "Which Section?" }).selectOption({ label: "4-A" });
    await tarun.getByRole("textbox", { name: "Title" }).fill(title);
    await tarun.getByRole("textbox", { name: /^The notice/ }).fill("Please send colours with your child for the art class.");
    await tarun.getByLabel("Add files").setInputFiles({ name: list, mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n% Colours to bring\n%%EOF\n") });
    await expect(tarun.getByRole("button", { name: `Remove ${list}` })).toBeVisible();
    await tarun.getByRole("textbox", { name: /^Deadline/ }).fill(nextSchoolDay());
    await tarun.getByRole("button", { name: "Send", exact: true }).click();
    await expect(tarun.getByText(`This file goes with it: ${list}.`)).toBeVisible();
    await tarun.getByRole("button", { name: "Send now" }).click();
    await expect(tarun.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(tarun.getByRole("status").filter({ hasText: /^Sent to \d+ families/ })).toBeVisible();
  });

  // A family's deadline item is closed by its sender only once its deadline has passed (decision 11; should-have a46).
  await step("Step 2: Tarun's notice offers no Close while its deadline is still ahead", async () => {
    await expect(tarun.getByRole("main").getByRole("button", { name: "Close", exact: true })).toHaveCount(0);
  });

  // Pooja (parent; mother of Aarav in 4-A).
  const pooja = await cast.as("pooja");
  await step("Step 3: Pooja finds the notice under Waiting for you on Aarav's page, opens it and opens the list", async () => {
    await pooja.goto("/parent");
    await pooja.getByRole("region", { name: "Waiting for you" }).getByRole("link", { name: `Read notice: ${title}` }).click();
    await expect(pooja.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(pooja.getByRole("main").getByText("Please send colours with your child for the art class.")).toBeVisible();
    const address = await pooja.getByRole("region", { name: "Files" }).getByRole("link", { name: list }).getAttribute("href");
    const opened = await pooja.request.get(address!);
    expect(opened.status()).toBe(200);
    expect(await opened.text()).toContain("% Colours to bring");
  });

  // Harsh, 22 December 2026: nobody presses "I know" on a notice that only gives news, and a parent can clear it. Opening it stores
  // nothing ("Rahat records nothing about when a parent looks at things", audit F-076), so it is still there until she clears it.
  await step("Step 4: Tarun sends 4-A's families an urgent notice with no deadline", async () => {
    await tarun.goto(`${SCHOOL}/notices/new`);
    await tarun.getByRole("radio", { name: "Parents of a Section" }).check();
    await tarun.getByRole("combobox", { name: "Which Section?" }).selectOption({ label: "4-A" });
    await tarun.getByRole("textbox", { name: "Title" }).fill(news);
    await tarun.getByRole("textbox", { name: /^The notice/ }).fill("Please drop your child at Gate 1 this morning.");
    await tarun.getByRole("checkbox", { name: "Urgent" }).check();
    await tarun.getByRole("button", { name: "Send", exact: true }).click();
    await tarun.getByRole("button", { name: "Send now" }).click();
    await expect(tarun.getByRole("heading", { level: 1, name: news })).toBeVisible();
  });
  await step("Step 5: Pooja opens it from Waiting for you, and its page has nothing to press", async () => {
    await pooja.goto("/parent");
    await pooja.getByRole("region", { name: "Waiting for you" }).getByRole("link", { name: `Read notice: ${news}` }).click();
    await expect(pooja.getByRole("heading", { level: 1, name: news })).toBeVisible();
    const asks = pooja.getByRole("complementary", { name: "What it asks of you" });
    await expect(asks.getByText("Urgent", { exact: true })).toBeVisible();
    await expect(asks.getByRole("button")).toHaveCount(0);
  });
  await step("Step 6: Back on her home it is still there; she clears it, the colours notice still waits for Done, and both stay under Notices", async () => {
    await pooja.goto("/parent");
    const waiting = pooja.getByRole("region", { name: "Waiting for you" });
    await waiting.getByRole("button", { name: `Clear: ${news}` }).click();
    await expect(waiting.getByRole("link", { name: `Read notice: ${news}` })).toHaveCount(0);
    await expect(waiting.getByRole("link", { name: `Read notice: ${title}` })).toBeVisible();
    await expect(waiting.getByRole("button", { name: `Clear: ${title}` })).toHaveCount(0);
    await pooja.goto("/parent/notices");
    const notices = pooja.getByRole("main").getByRole("listitem");
    await expect(notices.filter({ hasText: news })).toBeVisible();
    await expect(notices.filter({ hasText: news }).getByText("Urgent", { exact: true })).toHaveCount(0);
    await expect(notices.filter({ hasText: title }).getByText("Needs you", { exact: true })).toBeVisible();
  });

  // Priya (principal) reads each Section's notices under Classes.
  const priya = await cast.as("priya");
  await step("Finish: 8-A's notices under Classes do not show it", async () => {
    await priya.goto(`${SCHOOL}/classes/sections/${SECTION_8A}/notices`);
    await expect(priya.getByRole("heading", { level: 1, name: "Notices to 8-A's families" })).toBeVisible();
    await expect(priya.getByRole("main").getByText(title)).toHaveCount(0);
  });
});

test("6. A parent's message and the teacher's reply: Pooja asks Tarun for another worksheet, Tarun replies, and Sunita never sees it", async ({ cast }) => {
  walks("/parent/messages/new", "/parent/messages/[requestId]", "/[school]/messages", "/[school]/messages/[requestId]");
  const question = "Aarav lost his Maths worksheet. Could he have another copy?";
  const answer = "Of course. I will give Aarav a new copy tomorrow morning.";

  const pooja = await cast.as("pooja");
  await step("Step 1: Pooja writes to Tarun, Aarav's Class teacher", async () => {
    await pooja.goto("/parent/messages/new");
    await pooja.getByRole("radio", { name: new RegExp(`^${PEOPLE.tarun.name} Class teacher of 4-A`) }).check();
    await pooja.getByRole("textbox", { name: "Your message" }).fill(question);
    await pooja.getByRole("button", { name: "Send", exact: true }).click();
    await expect(pooja.getByRole("heading", { level: 1, name: question })).toBeVisible();
  });

  const tarun = await cast.as("tarun");
  await step("Step 2: Tarun reads it under Messages and replies", async () => {
    await tarun.goto(`${SCHOOL}/messages`);
    await tarun.getByRole("link", { name: new RegExp(`^${question.replace(/[.?]/g, "\\$&")}`) }).click();
    await expect(tarun.getByRole("heading", { level: 1, name: question })).toBeVisible();
    await tarun.getByRole("textbox", { name: "Reply" }).fill(answer);
    await tarun.getByRole("button", { name: "Send", exact: true }).click();
    await expect(tarun.getByRole("main").getByText(answer)).toBeVisible();
  });

  await step("Step 3: Pooja sees Tarun's reply in the same conversation", async () => {
    await pooja.reload();
    await expect(pooja.getByRole("heading", { level: 1, name: question })).toBeVisible();
    await expect(pooja.getByRole("main").getByText(answer)).toBeVisible();
  });

  // Sunita (teacher; Class teacher of 8-A, not Aarav's) is not part of it.
  const sunita = await cast.as("sunita");
  await step("Finish: Sunita's Messages do not show the conversation", async () => {
    await sunita.goto(`${SCHOOL}/messages`);
    await expect(sunita.getByRole("heading", { level: 1, name: "Messages" })).toBeVisible();
    await expect(sunita.getByRole("main").getByText(question)).toHaveCount(0);
  });
});

test("19. A family keeps a child's details right: Pooja adds the family's address and Aarav's Aadhaar, the page shows who changed them, she confirms them, and Omkar in the office reads all three", async ({ cast }) => {
  walks("/parent", "/parent/children/[studentId]", "/[school]/students", "/[school]/students/[studentId]");
  const address = "14 Civil Lines, Jaipur 302006";

  // Pooja (parent; mother of Aarav in 4-A) holds the family's only sign-in, so the page has no "Who is this?" to ask.
  // A change applies when she saves it, nobody approves it, and the record keeps who made it (audit F-004, F-007, F-008, F-010).
  const pooja = await cast.as("pooja");
  const details = pooja.getByRole("region", { name: "Details" });
  await step("Step 1: Pooja changes the family's address under Details on Aarav's page", async () => {
    await pooja.goto("/parent");
    await details.getByRole("group", { name: "Address" }).getByRole("button", { name: "Change" }).click();
    await details.getByRole("textbox", { name: "Address" }).fill(address);
    // Her connection is slow: until the save is answered no other detail opens, because the answer would close it
    // with what she had typed there (#1592). The typed address is in the box meanwhile, so only the row's own
    // "Change", back once the form has closed, says it is saved.
    let answered = () => {};
    const slow = new Promise<void>((done) => (answered = done));
    await pooja.route("**/api/parent/children/*/details", async (route) => {
      if (route.request().method() === "POST") await slow;
      await route.continue();
    });
    await details.getByRole("button", { name: "Save", exact: true }).click();
    await expect(details.getByRole("group", { name: "Aadhaar" }).getByRole("button", { name: "Change" })).toBeDisabled();
    answered();
    await expect(details.getByRole("group", { name: "Address" }).getByRole("button", { name: "Change" })).toBeVisible();
    await expect(details.getByRole("group", { name: "Address" }).getByText(address)).toBeVisible();
    await pooja.unroute("**/api/parent/children/*/details");
  });

  await step("Step 2: she adds Aarav's Aadhaar, which she left blank at admission", async () => {
    await details.getByRole("group", { name: "Aadhaar" }).getByRole("button", { name: "Change" }).click();
    await details.getByRole("textbox", { name: "Aadhaar" }).fill("2345 6789 0123");
    await details.getByRole("button", { name: "Save", exact: true }).click();
    await expect(details.getByRole("group", { name: "Aadhaar" }).getByText("2345 6789 0123")).toBeVisible();
  });

  await step("Step 3: Changes shows both, each updated by Pooja, and the admission number, which the school keeps, has no Change", async () => {
    const changes = details.getByRole("list", { name: "Changes" });
    await expect(changes.getByRole("listitem").filter({ hasText: `Address: ${address}` }).getByText(/^Updated by Pooja Parent Test \(mother\), \d{1,2} [A-Z][a-z]+( \d{4})?$/)).toBeVisible();
    await expect(changes.getByRole("listitem").filter({ hasText: "Aadhaar: 2345 6789 0123" })).toBeVisible();
    await expect(details.getByRole("group", { name: "Admission number" }).getByText("DEV-001")).toBeVisible();
    await expect(details.getByRole("group", { name: "Admission number" }).getByRole("button")).toHaveCount(0);
  });

  // The families-own-details plan, check 6 and reading 4: a family confirms the details are right, which blocks nothing
  // until then, and the record keeps who confirmed and when.
  const confirmed = /^Confirmed by Pooja Parent Test \(mother\), \d{1,2} [A-Z][a-z]+ \d{4}$/;
  await step("Step 4: Pooja confirms Aarav's details, and Confirmation says she confirmed them today", async () => {
    const confirmation = details.getByRole("group", { name: "Confirmation" });
    await confirmation.getByRole("button", { name: "Confirm", exact: true }).click();
    await confirmation.getByRole("button", { name: "Confirm", exact: true }).click();
    await expect(confirmation.getByText(confirmed)).toBeVisible();
    await expect(confirmation.getByRole("button")).toHaveCount(0);
  });

  // Omkar (office; admits children) reads every child's personal details and family, and changes none of the family's
  // details: the database refuses the office and the admin (audit F-001 c, 5 December 2026; the families-own-details plan, P2b).
  const omkar = await cast.as("omkar");
  await step("Finish: Omkar opens Aarav's record and reads the address and Aadhaar, Pooja's two changes under Changes by the family, and her confirmation", async () => {
    await omkar.goto(`${SCHOOL}/students`);
    const waitingFor = omkar.getByRole("region", { name: "Confirmation" });
    await expect(waitingFor.getByRole("button", { name: "Ask families" })).toBeVisible();
    const find = omkar.getByRole("search").filter({ has: omkar.getByRole("searchbox", { name: "Find child" }) });
    await find.getByRole("searchbox", { name: "Find child" }).fill("Aarav");
    await find.getByRole("button", { name: "Find", exact: true }).click();
    await omkar.getByRole("link", { name: "Open Aarav Test's record" }).click();
    const personal = omkar.getByRole("region", { name: "Personal details" });
    await expect(personal.getByText(address, { exact: true })).toBeVisible();
    await expect(personal.getByText("2345 6789 0123", { exact: true })).toBeVisible();
    const changes = omkar.getByRole("region", { name: "Changes by the family" });
    await expect(changes.getByRole("listitem").filter({ hasText: `Address: ${address}` }).getByText(/^Updated by Pooja Parent Test \(mother\)/)).toBeVisible();
    await expect(changes.getByRole("listitem").filter({ hasText: "Aadhaar: 2345 6789 0123" }).first()).toBeVisible();
    await expect(changes.getByRole("button")).toHaveCount(0);
    await expect(omkar.getByRole("region", { name: "Confirmation" }).getByText(confirmed)).toBeVisible();
  });
});

test("21. A family keeps a child's health right: Pooja adds Aarav's inhaler to his regular medicines, Tarun, his Class teacher, reads it under For your information, and adds a dated note on Aarav's page", async ({ cast }) => {
  walks("/parent", "/parent/children/[studentId]", "/[school]", "/[school]/students/[studentId]");
  // His medicines, not his allergies: journey 16 reads Aarav's allergies in the emergency box as the sample school has them.
  const medicines = "Inhaler before games";

  // Pooja (parent; mother of Aarav in 4-A) keeps his standing health facts, with the medical room (audit F-002 b, F-003).
  const pooja = await cast.as("pooja");
  const details = pooja.getByRole("region", { name: "Details" });
  await step("Step 1: Pooja changes Aarav's medicines under Health on his page", async () => {
    await pooja.goto("/parent");
    await details.getByRole("group", { name: "Medicines" }).getByRole("button", { name: "Change" }).click();
    await details.getByRole("textbox", { name: "Medicines" }).fill(medicines);
    await details.getByRole("button", { name: "Save", exact: true }).click();
    await expect(details.getByRole("group", { name: "Medicines" }).getByText(medicines)).toBeVisible();
    await expect(details.getByRole("list", { name: "Changes" }).getByRole("listitem").filter({ hasText: `Medicines: ${medicines}` })).toBeVisible();
  });

  // Harsh, 21 December 2026 (Q1 a): a health change puts a line in For your information for the child's Class teacher
  // and the medical room. Tarun (teacher; Class teacher of 4-A) reads it on his home page.
  const tarun = await cast.as("tarun");
  await step("Step 2: Tarun's For your information says Pooja changed Aarav's regular medicines, with the new medicines and his class", async () => {
    await tarun.goto(SCHOOL);
    const line = tarun
      .getByRole("region", { name: "For your information" })
      .getByRole("listitem")
      .filter({ hasText: `${PEOPLE.pooja.name} (mother) changed` })
      .filter({ hasText: "regular medicines" });
    await expect(line.getByText(`Now: ${medicines} · Your class`)).toBeVisible();
    await line.getByRole("link", { name: /^Open record:/ }).click();
  });

  // Reading 1 of the plan: whoever reads a child's full health, but the admin, adds a dated note; only the family and the
  // medical room change the standing facts, so Tarun has no Change there.
  const note = "Inhaler used at 10:40 after games";
  const health = tarun.getByRole("region", { name: "Health" });
  await step("Step 3: On Aarav's page Tarun reads the new medicines under Health, with no Change for him", async () => {
    await expect(health.getByRole("group", { name: "Medicines" }).getByText(medicines, { exact: true })).toBeVisible();
    await expect(health.getByRole("button", { name: "Change" })).toHaveCount(0);
  });
  await step("Finish: Tarun adds a dated note, and it shows under Dated notes with his name", async () => {
    await health.getByRole("textbox", { name: "Note" }).fill(note);
    await health.getByRole("button", { name: "Add note" }).click();
    const notes = health.getByRole("list", { name: "Dated notes" }).getByRole("listitem").filter({ hasText: note });
    await expect(notes.first()).toContainText(PEOPLE.tarun.name);
  });
});

test("23. A family keeps its own contact email: Pooja sets her work email on Aarav's page with a code sent to it, My details leaves her sign-in email to the office, and her sign-in code still goes to the email she signs in with", async ({ cast }) => {
  walks("/parent", "/parent/children/[studentId]", "/parent/me", "/sign-in");
  const work = "pooja.work@mail.test";

  // The office keeps the email a parent signs in with, and the parent keeps her own contact email (audit F-011 b, 5 December
  // 2026). A new contact email gets a one-time code before it is used (the families-own-details plan, reading 5; check 5).
  const pooja = await cast.as("pooja");
  const details = pooja.getByRole("region", { name: "Details" });
  const contact = details.getByRole("group", { name: "Contact email" });
  await step("Step 1: Pooja adds her work email as her contact email under Parents on Aarav's page, and Rahat emails a code to it", async () => {
    await pooja.goto("/parent");
    await contact.getByRole("button", { name: "Add" }).click();
    await contact.getByRole("textbox", { name: "New email" }).fill(work);
    const since = Date.now() - 2_000;
    await contact.getByRole("button", { name: "Send code" }).click();
    await expect(contact.getByText(`Rahat emailed a six-digit code to ${work}. It works for 10 minutes.`)).toBeVisible();
    // The address she signs in with hears of it before the code goes out, and again when it changes, in case it wasn't her.
    expect(await mailTo(PEOPLE.pooja.email, "A new contact email was asked for at Dev School (local only)", since)).toContain(`asked to make ${work} your contact email`);
    await contact.getByRole("textbox", { name: "Six-digit code" }).fill(await codeFor(work, since));
    await contact.getByRole("button", { name: "Confirm" }).click();
    await expect(contact.getByText(work, { exact: true })).toBeVisible();
    const told = await mailTo(PEOPLE.pooja.email, "Your contact email at Dev School (local only) was changed", since);
    expect(told).toContain(`was changed to ${work}.`);
    expect(told).toContain("If this wasn't you or your family");
  });

  await step("Step 2: Changes shows it, updated by Pooja; a phone, address or email change tells nobody at the school", async () => {
    const line = details.getByRole("list", { name: "Changes" }).getByRole("listitem").filter({ hasText: `${PEOPLE.pooja.name}'s contact email: ${work}` });
    await expect(line.getByText(/^Updated by Pooja Parent Test \(mother\)/)).toBeVisible();
  });

  await step("Step 3: My details shows the email she signs in with and no Change email: the school's office changes it", async () => {
    await pooja.goto("/parent/me");
    await expect(pooja.getByText(`You sign in with ${PEOPLE.pooja.email}.`)).toBeVisible();
    await expect(pooja.getByText("Your school's office changes the email you sign in with. To change it, ask the office.")).toBeVisible();
    await expect(pooja.getByRole("button", { name: "Change email" })).toHaveCount(0);
  });

  await step("Step 4: Pooja signs in again, and the sign-in code still reaches the email she signs in with", async () => {
    await pooja.context().clearCookies();
    await signIn(pooja, "pooja");
    await expect(pooja).toHaveURL(/\/parent/);
  });

  await step("Finish: she removes the contact email, is asked once more, and Rahat emails the address she signs in with again", async () => {
    await pooja.goto("/parent");
    await contact.getByRole("button", { name: "Remove" }).click();
    // Every delete asks first, in the owner's words (Harsh, 22 December 2026).
    await expect(
      contact.getByText(`You are about to delete the contact email ${work}. Rahat will email the address you sign in with instead. Do you still want to delete it?`),
    ).toBeVisible();
    const since = Date.now() - 2_000;
    await contact.getByRole("button", { name: "Delete" }).click();
    await expect(contact.getByText("None: Rahat emails the address you sign in with.")).toBeVisible();
    await mailTo(PEOPLE.pooja.email, "Your contact email at Dev School (local only) was removed", since);
    await mailTo(work, "This is no longer your contact email at Dev School (local only)", since);
  });
});

test("39. A child collected early reaches his Class teacher and his family: Anita turns early collection on with the family's list, Pooja lists Aarav's grandfather, Omkar records him collecting Aarav after checking his ID, and Tarun and Pooja are told", async ({ cast }) => {
  walks("/[school]/admin/settings", "/parent", "/[school]/students", "/[school]/students/[studentId]", "/[school]", "/[school]/sections/[sectionId]/attendance");
  const grandfather = "Ramesh Test";
  // "11:42 am": the time Omkar records it, whatever the run's.
  const time = String.raw`\d{1,2}:\d{2} [ap]m`;
  // "22 Dec 2026" ("3 Sept 2026" in September): the staff list shows no day of its own, so the Class teacher's line names it (the review of #1696).
  const day = String.raw`\d{1,2} [A-Z][a-z]{2,3} \d{4}`;

  // Anita (admin) names who may collect a child early; until she does, nobody can be recorded (audit F-100 c: off at the start).
  const anita = await cast.as("anita");
  await step("Step 1: Anita chooses Family list under Early collection in School set-up and saves it", async () => {
    await anita.goto(`${SCHOOL}/admin/settings`);
    const card = anita.getByRole("region", { name: "Early collection" });
    await expect(card.getByRole("radio", { name: /^Off\b/ })).toBeChecked();
    await card.getByRole("radio", { name: /^Family list\b/ }).check();
    await card.getByRole("button", { name: "Save", exact: true }).click();
    await expect(card.getByText("Saved.")).toBeVisible();
  });

  // Pooja (parent; mother of Aarav in 4-A) keeps the list at a "Family list" school (audit F-012 c), as the only sign-in of her family.
  const pooja = await cast.as("pooja");
  const family = pooja.getByRole("region", { name: "Early collection" });
  await step("Step 2: Pooja adds Aarav's grandfather, Ramesh, under Early collection on Aarav's page", async () => {
    await pooja.goto("/parent");
    await expect(family.getByText("You have listed nobody yet.", { exact: false })).toBeVisible();
    await family.getByRole("textbox", { name: "Name" }).fill(grandfather);
    await family.getByRole("textbox", { name: /^Relation/ }).fill("Grandfather");
    await family.getByRole("textbox", { name: "Mobile" }).fill("9812345678");
    await family.getByRole("button", { name: "Add", exact: true }).click();
    const listed = family.getByRole("listitem").filter({ hasText: `${grandfather} (Grandfather), 9812345678` });
    await expect(listed.getByText("Added by Pooja Parent Test (mother)")).toBeVisible();
  });

  // Omkar (office; admits children) records a collection, after checking an ID, for a person a parent or the list names.
  const omkar = await cast.as("omkar");
  await step("Step 3: Omkar opens Aarav's record, presses Collect early, picks Ramesh and Photo ID, and records it", async () => {
    await omkar.goto(`${SCHOOL}/students`);
    const find = omkar.getByRole("search").filter({ has: omkar.getByRole("searchbox", { name: "Find child" }) });
    await find.getByRole("searchbox", { name: "Find child" }).fill("Aarav");
    await find.getByRole("button", { name: "Find", exact: true }).click();
    await omkar.getByRole("link", { name: "Open Aarav Test's record" }).click();
    const office = omkar.getByRole("region", { name: "Early collection" });
    await office.getByRole("button", { name: "Collect early" }).click();
    await office.getByRole("radio", { name: `${grandfather} (Grandfather)` }).check();
    await office.getByRole("radio", { name: /^Photo ID\b/ }).check();
    await office.getByRole("button", { name: "Record", exact: true }).click();
    await expect(office.getByText(new RegExp(`^Collected at ${time} by ${grandfather} \\(grandfather\\)\\. Another photo ID checked by Omkar Office Test\\.$`))).toBeVisible();
    await expect(office.getByRole("button", { name: "Wrong entry" })).toBeVisible();
  });

  // Tarun (teacher; Class teacher of 4-A) is told at once, and 4-A's class attendance page shows when Aarav left.
  const tarun = await cast.as("tarun");
  await step("Step 4: Tarun reads under For your information that Aarav left early, collected by Ramesh (grandfather)", async () => {
    await tarun.goto(SCHOOL);
    await expect(tarun.getByRole("region", { name: "For your information" }).getByText(new RegExp(`Aarav left early on ${day} at ${time}, collected by ${grandfather} \\(grandfather\\)`))).toBeVisible();
  });
  await step("Step 5: Tarun opens 4-A's class attendance page and reads Left early beside Aarav", async () => {
    await tarun.getByRole("link", { name: "Take attendance: Your class: 4-A" }).click();
    await expect(tarun.getByRole("heading", { level: 1, name: "Attendance, 4-A" })).toBeVisible();
    await expect(tarun.getByRole("listitem").filter({ hasText: "Aarav Test" }).getByText(new RegExp(`^Left early at ${time}$`))).toBeVisible();
    await expect(tarun.getByRole("listitem").filter({ hasText: "Kabir Test" }).getByText(/^Left early/)).toHaveCount(0);
  });

  // Changing who keeps the list takes everyone off it, and nothing is deleted on one press (the owner, 22 December 2026).
  await step("Step 6: Anita picks Office list and presses Save; Rahat asks first, since that takes Ramesh off Aarav's list, and Cancel keeps Family list", async () => {
    await anita.goto(`${SCHOOL}/admin/settings`);
    const card = anita.getByRole("region", { name: "Early collection" });
    await card.getByRole("radio", { name: /^Office list\b/ }).check();
    await card.getByRole("button", { name: "Save", exact: true }).click();
    const box = anita.getByRole("dialog", { name: "You are about to remove everyone the families have listed to collect a child early." });
    await expect(box.getByText("Do you still want to remove them?")).toBeVisible();
    await expect(box.getByRole("button", { name: "Save & remove" })).toBeVisible();
    await box.getByRole("button", { name: "Cancel" }).click();
    await expect(box).toHaveCount(0);
    await anita.goto(`${SCHOOL}/admin/settings`);
    await expect(card.getByRole("radio", { name: /^Family list\b/ })).toBeChecked();
  });

  await step("Finish: Pooja reads under For your information who collected Aarav, the ID checked and who recorded it", async () => {
    await pooja.goto("/parent");
    const told = pooja.getByRole("region", { name: "For your information" });
    await expect(told.getByText(new RegExp(`${grandfather} \\(grandfather\\) collected Aarav at ${time}`))).toBeVisible();
    await expect(told.getByText("Another photo ID checked at reception by Omkar Office Test.")).toBeVisible();
  });
});
