// User journeys that end at the principal's desk (docs/user-journeys.md,
// journeys 9, 10, 18 and 29): a document the school issues can be checked by anyone who holds the
// paper, on the public "Check a school document" page; a term's report cards
// reach the family; a family's request for a certificate goes through the
// office to the principal and back; and the principal's switch stops Rahat telling families
// anything on its own. What each expects comes from
// decisions already recorded (docs/documents.md, "The check page"), never from
// what the code happens to do.
import { testLimit } from "../lib/test-time";
import type { Page } from "@playwright/test";
import { SCHOOL, expect, pdfWords, setPrefix, step, test, today, walks } from "./kit";

/** The check code printed along the bottom of an issued PDF ("K7P2-9QXM-4DHT"), read from the file's own text. */
async function checkCodeIn(pdf: Buffer): Promise<string> {
  const code = (await pdfWords(pdf)).match(/\b[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}\b/);
  if (!code) throw new Error("The issued PDF carries no check code along its bottom.");
  return code[0];
}

test("9. An issued document can be checked by anyone: Priya issues a bonafide certificate for Aarav, and a visitor finds it genuine on the Check a school document page", async ({ cast }) => {
  walks("/[school]/admin/documents", "/[school]/workspace", "/[school]/workspace/[documentId]", "/check", "/check/[code]");
  const issuedOn = new Date(`${today()}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

  // Anita (admin) gives the school's numbers their prefix: Rahat issues nothing until it is set, and the sample school has none.
  const anita = await cast.as("anita");
  await step("Step 1: Anita sets the prefix of the school's document numbers to DEV", () => setPrefix(anita));

  // Priya (principal; issues certificates) writes the certificate in her Workspace.
  const priya = await cast.as("priya");
  await step("Step 2: Priya starts a new document in her Workspace and writes the certificate", async () => {
    await priya.goto(`${SCHOOL}/workspace`);
    await priya.getByRole("button", { name: "New document" }).click();
    const page = priya.getByRole("textbox", { name: "Untitled document" });
    // The page opens read-only and becomes editable once Rahat hands Priya the editing (DocumentPage's "opening" mode).
    // The editor marks that only with contenteditable, which Playwright's toBeEditable does not read for a textbox.
    await expect(page).toHaveAttribute("contenteditable", "true");
    await page.click();
    const words = "This is to certify that Aarav Test is a bonafide student of Class IV, Section A, of Dev School.";
    await page.pressSequentially(words);
    await expect(page).toContainText(words);
    // "Saved at" shows from the start too, so it is read only once the typing's "Not saved yet" has gone.
    await expect(priya.getByRole("status").filter({ hasText: /^(Not saved yet|Saving…)$/ })).toHaveCount(0);
    await expect(priya.getByRole("status").filter({ hasText: /^Saved at / })).toBeVisible();
  });

  await step("Step 3: Priya issues it as a certificate about Aarav, shown to his family", async () => {
    await priya.getByRole("button", { name: "Issue", exact: true }).first().click();
    const panel = priya.getByRole("complementary", { name: "Issue this document" });
    await panel.getByRole("combobox", { name: "Kind" }).selectOption({ label: "Certificate" });
    await panel.getByRole("searchbox", { name: "Child" }).fill("Aarav");
    await panel.getByRole("button", { name: /^Aarav Test/ }).click();
    await panel.getByRole("textbox", { name: "Title" }).fill("Bonafide certificate");
    await panel.getByRole("button", { name: "Issue", exact: true }).click();
    await panel.getByRole("button", { name: "Issue", exact: true }).click();
    // Issuing prints the PDF once with Chromium on the server, which starts for the first print (up to 25 seconds, lib/documents/print/pdf.ts).
    const issued = priya.getByText(new RegExp(`^Issued as DEV/CT/\\S+ on ${issuedOn}`));
    await expect(issued.or(panel.getByRole("alert"))).toBeVisible({ timeout: testLimit(60_000) });
    if (!(await issued.isVisible())) throw new Error(`Issue said: ${await panel.getByRole("alert").innerText()}`);
  });

  let code = "";
  await step("Step 4: Priya downloads the PDF, which carries its check code along the bottom", async () => {
    const link = priya.getByRole("link", { name: "Download PDF" }).first();
    const answer = await priya.request.get((await link.getAttribute("href")) ?? "");
    expect(answer.ok()).toBe(true);
    expect(answer.headers()["content-type"]).toContain("application/pdf");
    code = await checkCodeIn(await answer.body());
  });

  // Anyone holding the paper, signed in or not: a visitor types the code.
  const visitor = await cast.visitor();
  await step("Finish: a visitor types the code on Check a school document and reads that it is genuine, issued by Dev School today", async () => {
    await visitor.goto("/check");
    await visitor.getByRole("textbox", { name: /^Code/ }).fill(code);
    await visitor.getByRole("button", { name: "Check", exact: true }).click();
    const verdict = visitor.getByRole("region", { name: "Genuine and valid" });
    await expect(verdict).toBeVisible();
    await expect(verdict).toContainText("Dev School");
    await expect(verdict).toContainText(issuedOn);
    await expect(visitor.locator("body")).not.toContainText("Aarav");
  });
});

/** 4-A in the sample school (supabase/seed.sql, section_4a). */
const SECTION_4A = "de000000-0000-4000-8000-000000000a41";

/**
 * The term that holds Sample test 1, the published test of 4-A's Mathematics, as supabase/seed.sql dates it: 14 days
 * before today but never before the session's start, 1 April, in a session whose Term I runs April to September and
 * Term II October to March. Chosen by name, so the grade on Aarav's card never depends on which term a page opens on.
 */
function termOfSampleTest1(): string {
  const [y, m, d] = today().split("-").map(Number);
  const sessionStart = Date.UTC(m < 4 ? y - 1 : y, 3, 1);
  const held = new Date(Math.max(Date.UTC(y, m - 1, d - 14), sessionStart));
  const month = held.getUTCMonth() + 1;
  return month >= 4 && month <= 9 ? "Term I" : "Term II";
}

test("10. A term's report cards reach the family: Anita sets Classes 3 to 5's grades, Tarun sends 4-A's cards, Priya issues Aarav's, and Pooja sees it once Tarun shares the remarks and cards after the meeting", async ({ cast }) => {
  walks(
    "/[school]/admin/documents",
    "/[school]/admin/documents/report-cards/[stage]",
    "/[school]/your-class/report-cards",
    "/[school]/report-cards",
    "/[school]/report-cards/[sectionId]",
    "/parent",
    "/parent/children/[studentId]",
    "/[school]/remarks/sections/[sectionId]",
  );

  const anita = await cast.as("anita");
  await step("Step 1: Anita sets the prefix of the school's document numbers to DEV", () => setPrefix(anita));

  // Each stage's card prints CBSE's eight grades until the admin sets the school's own (#512; the owner, 5 December 2026,
  // audit F-122). Anita looks at Aarav's card filled in for the term of Sample test 1, then renames the band from 61%,
  // B2 on CBSE's list, for Classes 3 to 5, where 4-A's card belongs; the card beside the grades prints the new one.
  await step("Step 2: Anita gives Classes 3 to 5's report cards the school's own grades, and Aarav's card shows Well done for 61 to 70%", async () => {
    await anita.goto(`${SCHOOL}/admin/documents/report-cards/preparatory`);
    await anita.getByRole("button", { name: "Filled for a child", exact: true }).click();
    await anita.getByRole("searchbox", { name: "Child" }).fill("Aarav");
    await anita.getByRole("button", { name: /^Aarav Test/ }).click();
    const term = termOfSampleTest1();
    await anita.getByRole("combobox", { name: "Term" }).selectOption({ label: term });
    await expect(anita.getByText(`Filled for Aarav Test · ${term}`)).toBeVisible();
    const card = anita.getByLabel(/report card, filled for Aarav Test$/);

    const grades = anita.locator("section").filter({ has: anita.getByRole("heading", { name: "Grades", exact: true }) });
    await grades.getByRole("button", { name: "Change", exact: true }).click();
    // The fourth grade, highest first: B2 from 61 on CBSE's list, or already Well done from an earlier run.
    await expect(grades.getByRole("textbox", { name: "From %, row 4" })).toHaveValue("61");
    await grades.getByRole("textbox", { name: "Grade, row 4" }).fill("Well done");
    await grades.getByRole("button", { name: "Save", exact: true }).click();
    await expect(grades.getByText("Saved. Cards filled from now on print these grades.")).toBeVisible();
    await expect(grades.getByText("This card prints your school's grades.")).toBeVisible();
    await expect(grades.getByRole("row").filter({ hasText: "Well done" })).toContainText("61 to 70%");
    // Aarav's Mathematics, 35 of 50 in Sample test 1, is 70%: Well done on the school's own grades, where CBSE's say B2.
    await expect(card.getByText("Well done", { exact: true })).toBeVisible();
    await expect(card.getByText("B2", { exact: true })).toHaveCount(0);
  });

  // Tarun (teacher; Class teacher of 4-A) looks over the term's cards and sends them on (docs/documents.md, section 5).
  const tarun = await cast.as("tarun");
  await step("Step 3: Tarun sends 4-A's report cards for the term to the principal", async () => {
    await tarun.goto(`${SCHOOL}/your-class/report-cards`);
    await expect(tarun.getByRole("heading", { level: 1, name: "Report cards for 4-A" })).toBeVisible();
    await tarun.getByRole("button", { name: /^Send \d+ cards? to the principal$/ }).click();
    await tarun.getByRole("button", { name: "Yes, send", exact: true }).click();
    await expect(tarun.getByText(/^Sent \d+ cards? to the principal\.$/)).toBeVisible();
  });

  // Priya (principal; issues report cards) issues Aarav's card from Report cards.
  const priya = await cast.as("priya");
  let number = "";
  await step("Step 4: Priya opens 4-A's cards and issues Aarav's", async () => {
    await priya.goto(`${SCHOOL}/report-cards`);
    await priya.getByRole("row").filter({ hasText: "4-A" }).getByRole("link", { name: "Open" }).click();
    await expect(priya.getByRole("heading", { level: 1, name: "Report cards for 4-A" })).toBeVisible();
    await priya.getByRole("link", { name: "Aarav Test", exact: true }).click();
    await expect(priya.getByRole("heading", { name: "Aarav Test's card" })).toBeVisible();
    await priya.getByRole("button", { name: "Issue", exact: true }).click();
    // Issuing prints the card once; the first print on a fresh machine takes up to half a minute.
    const issued = priya.getByText(/^Issued as DEV\/\S+\./);
    await expect(issued).toBeVisible({ timeout: testLimit(60_000) });
    number = (await issued.innerText()).match(/^Issued as (\S+?)\./)?.[1] ?? "";
    await expect(priya.getByText("Families see report cards after the parent-teacher meeting, when the Class teacher shares the remarks.")).toBeVisible();
  });

  // Pooja (parent of Aarav in 4-A) sees nothing of the card until the Class teacher shares it after the meeting.
  const pooja = await cast.as("pooja");
  const documents = pooja.getByRole("region", { name: "Documents" });
  await step("Step 5: before Tarun shares, Aarav's Documents on Pooja's page do not list the card", async () => {
    await pooja.goto("/parent");
    // The list loads in the browser: wait for what it says before checking what is missing.
    await expect(documents.getByText(/^(Nothing yet\.|What the school issued for your child)/)).toBeVisible();
    await expect(documents.getByText(number, { exact: false })).toHaveCount(0);
  });

  await step("Step 6: after the meeting, Tarun shares 4-A's remarks and the term's cards with the families", async () => {
    await tarun.goto(`${SCHOOL}/remarks/sections/${SECTION_4A}`);
    await tarun.getByRole("button", { name: /^Share (remarks & cards|cards)$/ }).click();
    await tarun.getByRole("button", { name: "Share them" }).click();
    await expect(tarun.getByText(/report cards? for Term I+ (shared|shown to families)\./)).toBeVisible();
  });

  await step("Finish: Pooja finds Aarav's report card under Documents on his page", async () => {
    await pooja.goto("/parent");
    await expect(documents.getByText(`${number} · Issued`, { exact: false })).toBeVisible();
  });
});

/** The "Rahat to families" tile under "Your school at a glance" on a principal's or admin's Home (app/[school]/page.tsx, lib/memory/direct-sending.ts). */
function rahatToFamilies(page: Page) {
  return page.getByRole("region", { name: "Your school at a glance" }).getByRole("listitem").filter({ hasText: "Rahat to families" });
}

// The principal can switch direct sending off for the school, and from then on
// every note waits for its writer's tap (audit F-044, Harsh's answer (a) of
// 5 December 2026); it works both ways, and the admin, who can do anything in
// the school, has it too (21 December 2026). The journey turns it back on at
// the end, so the journeys after it find Rahat telling families as before.
test("18. Rahat stops telling families on its own: Priya turns Rahat to families off on her Home, and Anita sees it off and turns it back on", async ({ cast }) => {
  walks("/[school]");

  const priya = await cast.as("priya");
  await step("Step 1: Priya's Home shows Rahat to families On under Your school at a glance", async () => {
    await priya.goto(SCHOOL);
    const tile = rahatToFamilies(priya);
    await expect(tile.getByText("On", { exact: true })).toBeVisible();
    await expect(tile.getByText("Rahat tells families plain steps and attendance facts without asking a teacher.")).toBeVisible();
  });

  await step("Step 2: Priya turns it off, is asked first, and the tile says Off since today, by her", async () => {
    const tile = rahatToFamilies(priya);
    await tile.getByRole("button", { name: "Turn off Rahat's messages to families" }).click();
    await tile.getByRole("button", { name: "Turn off", exact: true }).click();
    await expect(tile.getByText("Off", { exact: true })).toBeVisible();
    await expect(tile.getByText("Every note waits for its writer, and every attendance line for the Class teacher.")).toBeVisible();
    await expect(tile.getByText(/^Off since .+, by Priya Principal Test\.$/)).toBeVisible();
  });

  const anita = await cast.as("anita");
  await step("Finish: Anita sees it Off on her Home, turns it back on, and the tile says On again, by her", async () => {
    await anita.goto(SCHOOL);
    const tile = rahatToFamilies(anita);
    await expect(tile.getByText("Off", { exact: true })).toBeVisible();
    await tile.getByRole("button", { name: "Turn Rahat's messages to families back on" }).click();
    await tile.getByRole("button", { name: "Turn on", exact: true }).click();
    await expect(tile.getByText("On", { exact: true })).toBeVisible();
    await expect(tile.getByText(/^On again since .+, by Anita Admin Test\.$/)).toBeVisible();
  });
});

// The office plan of 30 November 2026, A3, check 1: Mr Khan asks for Zoya's bonafide certificate, it is in the office's
// list with her details, and once the principal issues it he sees it in Zoya's Documents. Here Pooja asks for Aarav's.
// The sample school keeps no certificate of its own in Rahat, so Pooja writes its name and Omkar starts from a blank page.
test("29. A family asks the school for a certificate: Pooja asks for Aarav's bonafide certificate for his passport, Omkar in the office makes it and sends it to Priya, Priya issues it, and Pooja finds it under Aarav's Documents", async ({ cast }) => {
  walks("/parent", "/parent/children/[studentId]", "/[school]", "/[school]/students/[studentId]", "/[school]/workspace/[documentId]");
  const certificate = "Bonafide certificate";
  const words = "This is to certify that Aarav Test is a bonafide student of Dev School.";

  const anita = await cast.as("anita");
  await step("Step 1: Anita sets the prefix of the school's document numbers to DEV", () => setPrefix(anita));

  // Pooja (parent; mother of Aarav in 4-A).
  const pooja = await cast.as("pooja");
  const asks = pooja.getByRole("region", { name: "Ask for a certificate" });
  await step("Step 2: Pooja asks for Aarav's bonafide certificate for his passport, and the page says the school office has her request", async () => {
    await pooja.goto("/parent");
    await asks.getByRole("button", { name: "Request certificate" }).click();
    await asks.getByRole("textbox", { name: "Name" }).fill(certificate);
    await asks.getByRole("textbox", { name: "Purpose" }).fill("his passport");
    await asks.getByRole("button", { name: "Send request" }).click();
    const request = asks.getByRole("listitem").filter({ hasText: certificate });
    await expect(request.getByText("The school office has your request.")).toBeVisible();
    await expect(request.getByText(/^Asked by Pooja Parent Test on /)).toBeVisible();
  });

  // Omkar (office; admits children).
  const omkar = await cast.as("omkar");
  await step("Step 3: Omkar finds it under Waiting for you and makes the certificate from Aarav's record", async () => {
    await omkar.goto(SCHOOL);
    const waiting = omkar.getByRole("region", { name: "Waiting for you" }).getByRole("listitem").filter({ hasText: `Certificate asked for: ${certificate}, Aarav Test` });
    await expect(waiting.getByText("By Pooja Parent Test, for: his passport")).toBeVisible();
    await waiting.getByRole("link", { name: /^Make certificate/ }).click();
    const requests = omkar.getByRole("region", { name: "Certificates asked for" });
    await expect(requests.getByText("For: his passport")).toBeVisible();
    await requests.getByRole("button", { name: /^Make certificate/ }).click();
    const page = omkar.getByRole("textbox", { name: `${certificate}, Aarav Test` });
    await expect(page).toHaveAttribute("contenteditable", "true");
    await page.click();
    await page.pressSequentially(words);
    await expect(omkar.getByRole("status").filter({ hasText: /^(Not saved yet|Saving…)$/ })).toHaveCount(0);
    await expect(omkar.getByRole("status").filter({ hasText: /^Saved at / })).toBeVisible();
  });

  await step("Step 4: Omkar sends it to be issued, with a note that already says Pooja asked for it and what for", async () => {
    await omkar.getByRole("button", { name: "Request issue" }).first().click();
    const panel = omkar.getByRole("complementary", { name: "Request issue" });
    await panel.getByRole("combobox", { name: "Kind" }).selectOption({ label: "Certificate" });
    await expect(panel.getByRole("textbox", { name: "Note" })).toHaveValue("Pooja Parent Test asked for this for: his passport");
    await panel.getByRole("button", { name: "Send it" }).click();
    await expect(omkar.getByText(/^You sent this to be issued/)).toBeVisible();
  });

  // Priya (principal; issues certificates).
  const priya = await cast.as("priya");
  await step("Step 5: Priya issues it from her Waiting for you, shown to the family", async () => {
    await priya.goto(SCHOOL);
    await priya.getByRole("region", { name: "Waiting for you" }).getByRole("listitem").filter({ hasText: `Issue: ${certificate}, Aarav Test` }).getByRole("link", { name: /^Issue/ }).click();
    const panel = priya.getByRole("complementary", { name: "Issue this document" });
    await panel.getByRole("button", { name: "Issue", exact: true }).click();
    await panel.getByRole("button", { name: "Issue", exact: true }).click();
    // Issuing prints the PDF once with Chromium on the server (up to 25 seconds, lib/documents/print/pdf.ts).
    const issued = priya.getByText(/^Issued as DEV\/CT\/\S+ on /);
    await expect(issued.or(panel.getByRole("alert"))).toBeVisible({ timeout: testLimit(60_000) });
    if (!(await issued.isVisible())) throw new Error(`Issue said: ${await panel.getByRole("alert").innerText()}`);
  });

  await step("Finish: Pooja finds the certificate under Aarav's Documents, her request says it is issued, and Omkar's list no longer asks for it", async () => {
    await pooja.reload();
    await expect(pooja.getByRole("region", { name: "Documents" }).getByText(`${certificate}, Aarav Test`)).toBeVisible();
    await expect(asks.getByText(/^Issued on .+ as DEV\/CT\/\S+\. It is under Documents\.$/)).toBeVisible();
    await expect(asks.getByRole("button", { name: /^Take back/ })).toHaveCount(0);
    await omkar.goto(SCHOOL);
    await expect(omkar.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(omkar.getByRole("region", { name: "Waiting for you" })).toBeVisible();
    await expect(omkar.getByText(`Certificate asked for: ${certificate}, Aarav Test`)).toHaveCount(0);
  });
});
