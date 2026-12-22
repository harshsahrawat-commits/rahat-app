// User journeys between a teacher and families (docs/user-journeys.md,
// journeys 5, 6, 19 and 20): a notice that reaches only the families it is for,
// a parent's message with the teacher's reply, and a family keeping a
// child's details and health right. What each expects comes from
// decisions already recorded, never from what the code happens to do.
import { PEOPLE, SCHOOL, expect, nextSchoolDay, step, test, walks } from "./kit";
import { testLimit } from "../lib/test-time";

/** 8-A, the Section whose families must not get 4-A's notice (supabase/seed.sql). */
const SECTION_8A = "de000000-0000-4000-8000-000000000a81";

test("5. A notice reaches the right families: Tarun asks 4-A's families to send colours, Pooja finds it waiting for her, and 8-A's families never get it", async ({ cast }) => {
  walks("/[school]/notices/new", "/[school]/notices/[noticeId]", "/parent/children/[studentId]", "/parent/notices/[noticeId]", "/[school]/classes/sections/[sectionId]/notices");
  const title = "Please send colours on the next school day";

  // Tarun (teacher; Class teacher of 4-A) writes once, for 4-A's families; a deadline puts it under Waiting for you.
  const tarun = await cast.as("tarun");
  await step("Step 1: Tarun writes a notice to the parents of 4-A, with a deadline, and sends it", async () => {
    await tarun.goto(`${SCHOOL}/notices/new`);
    await tarun.getByRole("radio", { name: "Parents of a Section" }).check();
    await tarun.getByRole("combobox", { name: "Which Section?" }).selectOption({ label: "4-A" });
    await tarun.getByRole("textbox", { name: "Title" }).fill(title);
    await tarun.getByRole("textbox", { name: /^The notice/ }).fill("Please send colours with your child for the art class.");
    await tarun.getByRole("textbox", { name: /^Deadline/ }).fill(nextSchoolDay());
    await tarun.getByRole("button", { name: "Send", exact: true }).click();
    await tarun.getByRole("button", { name: "Send now" }).click();
    await expect(tarun.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(tarun.getByRole("status").filter({ hasText: /^Sent to \d+ families/ })).toBeVisible();
  });

  // Pooja (parent; mother of Aarav in 4-A).
  const pooja = await cast.as("pooja");
  await step("Step 2: Pooja finds the notice under Waiting for you on Aarav's page and opens it", async () => {
    await pooja.goto("/parent");
    await pooja.getByRole("region", { name: "Waiting for you" }).getByRole("link", { name: `Read notice: ${title}` }).click();
    await expect(pooja.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(pooja.getByRole("main").getByText("Please send colours with your child for the art class.")).toBeVisible();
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

test("19. A family keeps a child's details right: Pooja adds the family's address and Aarav's Aadhaar, the page shows who changed them, and Omkar in the office reads both", async ({ cast }) => {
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
    await details.getByRole("button", { name: "Save", exact: true }).click();
    await expect(details.getByRole("group", { name: "Address" }).getByText(address)).toBeVisible();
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

  // Omkar (office; admits children) reads every child's personal details and family, and changes none of the family's
  // details: the database refuses the office and the admin (audit F-001 c, 5 December 2026; the families-own-details plan, P2b).
  const omkar = await cast.as("omkar");
  await step("Finish: Omkar opens Aarav's record and reads the address and Aadhaar, and Pooja's two changes under Changes by the family", async () => {
    await omkar.goto(`${SCHOOL}/students`);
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
  });
});

test("20. A family keeps a child's health right: Pooja adds Aarav's inhaler to his regular medicines, Tarun, his Class teacher, reads it under For your information, and adds a dated note on Aarav's page", async ({ cast }) => {
  walks("/parent", "/parent/children/[studentId]", "/[school]", "/[school]/students/[studentId]");
  // His medicines, not his allergies: journey 16 reads Aarav's allergies in the emergency box as the sample school has them.
  const medicines = "Inhaler before games";

  // Pooja (parent; mother of Aarav in 4-A) keeps his standing health facts, with the medical room (audit F-002 b, F-003).
  const pooja = await cast.as("pooja");
  const details = pooja.getByRole("region", { name: "Details" });
  await step("Step 1: Pooja changes Aarav's medicines under Health on his page", async () => {
    await pooja.goto("/parent");
    // TEMPORARY diagnosis of #1518's journey 20 failure: print what the page shows. Removed before merge.
    await details.getByRole("group", { name: "Address" }).waitFor().catch(() => undefined);
    console.log("DIAG url", pooja.url());
    console.log("DIAG details", JSON.stringify(await details.innerText().catch((e) => String(e))));
    console.log("DIAG health", JSON.stringify(await pooja.locator('[aria-labelledby="health-medicines-label"]').evaluateAll((els) => els.map((e) => e.outerHTML))));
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

// TEMPORARY reproduction of #1524 on the tree that failed (4ddc4cd). Removed before merge.
test("99. DIAG Pooja opens /parent twelve times after signing in", async ({ cast }) => {
  test.setTimeout(testLimit(900_000));
  let stuck = 0;
  for (let i = 0; i < 12; i++) {
    const p = await cast.as("pooja");
    const landed = p.url();
    if (i % 2 === 1) await p.waitForURL(/\/parent\/children\//, { timeout: 15_000 }).catch(() => undefined);
    await p.goto("/parent");
    const ok = await p.waitForURL(/\/parent\/children\//, { timeout: 15_000 }).then(() => true, () => false);
    console.log("DIAG loop", i, i % 2 ? "settled-first" : "straight", "landed", landed, ok ? "moved" : "STUCK", p.url());
    if (!ok) {
      stuck++;
      console.log("DIAG stuck body", JSON.stringify(await p.locator("body").ariaSnapshot().catch((e) => String(e))));
    }
    await p.context().close();
  }
  console.log("DIAG stuck total", stuck);
});
