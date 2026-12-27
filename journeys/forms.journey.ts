// User journeys about forms families sign (docs/user-journeys.md, journey 28):
// a family that returns the printed slip signed in ink counts as done once the
// teacher records it, with a photo of the slip (should-have a80; Harsh, 22
// December 2026, option a; docs/documents.md, "A form signed on paper"), and a
// slip marked a mistake leaves the family asked again (the coordinator's
// choice of 22 December 2026, for Harsh to overrule). What
// it expects comes from that decision, never from what the code happens to do.
import { testLimit } from "../lib/test-time";
import { SCHOOL, expect, nextSchoolDay, setPrefix, step, test, today, walks } from "./kit";

/** A small real photo, as a phone takes it: it says where it was taken, which Rahat takes out before it keeps it (#1916). */
const SLIP_PHOTO = Buffer.from(
  "/9j/4QFARXhpZgAASUkqAAgAAAAIAA8BAgAGAAAAfgAAABIBAwABAAAAAQAAABoBBQABAAAAbgAAABsBBQABAAAAdgAAACgBAwABAAAAAgAAABMCAwABAAAAAQAAAGmHBAABAAAAhAAAACWIBAABAAAA0gAAAAAAAAA4YwAA6AMAADhjAADoAwAAUGhvbmUABgAAkAcABAAAADAyMTABkQcABAAAAAECAwAAoAcABAAAADAxMDABoAMAAQAAAP//AAACoAQAAQAAAAgAAAADoAQAAQAAAAgAAAAAAAAABAABAAIAAgAAAE4AAAACAAUAAwAAACABAAADAAIAAgAAAEUAAAAEAAUAAwAAAAgBAAAAAAAATQAAAAEAAAAMAAAAAQAAAAAAAAABAAAAHAAAAAEAAAAkAAAAAQAAAAAAAAABAAAA/9sAQwAQCwwODAoQDg0OEhEQExgoGhgWFhgxIyUdKDozPTw5Mzg3QEhcTkBEV0U3OFBtUVdfYmdoZz5NcXlwZHhcZWdj/9sAQwEREhIYFRgvGhovY0I4QmNjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2Nj/8AAEQgACAAIAwEiAAIRAQMRAf/EABUAAQEAAAAAAAAAAAAAAAAAAAAD/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/EABQBAQAAAAAAAAAAAAAAAAAAAAD/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCgAP/Z",
  "base64",
);

test("28. A consent slip signed in ink counts: Tarun sends 4-A's families a trip consent form to sign, records Aarav's slip signed on paper with its photo, and Aarav's family is done, Pooja seeing it signed on paper; once Tarun marks the slip a mistake, she is asked to sign again", async ({ cast }) => {
  walks("/[school]/admin/documents", "/[school]/workspace", "/[school]/workspace/[documentId]", "/[school]/notices/new", "/[school]/notices/[noticeId]", "/[school]/students", "/[school]/students/[studentId]", "/parent/notices/[noticeId]", "/parent", "/parent/children/[studentId]");
  const child = "Aarav Test";
  const form = "Science centre trip consent";
  const title = "Science centre trip: please sign the consent form";
  const issuedOn = new Date(`${today()}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

  // Anita (admin) gives the school's numbers their prefix: Rahat issues nothing until it is set.
  const anita = await cast.as("anita");
  await step("Step 1: Anita sets the prefix of the school's document numbers to DEV", () => setPrefix(anita));

  // Priya (principal; issues the school's documents) issues the consent form as a circular, about no single child.
  const priya = await cast.as("priya");
  await step("Step 2: Priya writes the trip consent form in her Workspace and issues it as a circular", async () => {
    await priya.goto(`${SCHOOL}/workspace`);
    await priya.getByRole("button", { name: "New document" }).click();
    const page = priya.getByRole("textbox", { name: "Untitled document" });
    await expect(page).toHaveAttribute("contenteditable", "true");
    await page.click();
    const words = "Class IV visits the science centre next week. Please tick whether you give consent and sign below.";
    await page.pressSequentially(words);
    await expect(page).toContainText(words);
    await expect(priya.getByRole("status").filter({ hasText: /^(Not saved yet|Saving…)$/ })).toHaveCount(0);
    await priya.getByRole("button", { name: "Issue", exact: true }).first().click();
    const panel = priya.getByRole("complementary", { name: "Issue this document" });
    await panel.getByRole("combobox", { name: "Kind" }).selectOption({ label: "Circular" });
    await panel.getByRole("textbox", { name: "Title" }).fill(form);
    await panel.getByRole("button", { name: "Issue", exact: true }).click();
    await panel.getByRole("button", { name: "Issue", exact: true }).click();
    // Issuing prints the PDF once with Chromium on the server, which starts for the first print (up to 25 seconds, lib/documents/print/pdf.ts).
    const issued = priya.getByText(new RegExp(`^Issued as DEV/CR/\\S+ on ${issuedOn}`));
    await expect(issued.or(panel.getByRole("alert"))).toBeVisible({ timeout: testLimit(60_000) });
    if (!(await issued.isVisible())) throw new Error(`Issue said: ${await panel.getByRole("alert").innerText()}`);
  });

  // Tarun (teacher; Class teacher of 4-A) sends the form to 4-A's families, each to sign once by the deadline.
  const tarun = await cast.as("tarun");
  let notice = "";
  await step("Step 3: Tarun writes a notice to the parents of 4-A that carries the form, each family signing once, and sends it", async () => {
    await tarun.goto(`${SCHOOL}/notices/new`);
    await tarun.getByRole("radio", { name: "Parents of a Section" }).check();
    await tarun.getByRole("combobox", { name: "Which Section?" }).selectOption({ label: "4-A" });
    await tarun.getByRole("textbox", { name: "Title" }).fill(title);
    await tarun.getByRole("textbox", { name: /^The notice/ }).fill("Please sign the attached consent form for the science centre trip.");
    await tarun.getByRole("textbox", { name: /^Deadline/ }).fill(nextSchoolDay());
    const attach = tarun.getByRole("combobox", { name: /^A document the school issued/ });
    const option = attach.locator("option").filter({ hasText: form }).first();
    await attach.selectOption((await option.getAttribute("value")) ?? "");
    await tarun.getByRole("radio", { name: "Yes, one signature" }).check();
    await tarun.getByRole("button", { name: "Send", exact: true }).click();
    await tarun.getByRole("button", { name: "Send now" }).click();
    await expect(tarun.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(tarun.getByRole("region", { name: "Families who haven't done it" }).getByText(child, { exact: true })).toBeVisible();
    notice = new URL(tarun.url()).pathname.split("/").pop() ?? "";
  });

  // Aarav's family returned the printed slip signed in ink. Tarun follows his class's answers, so he records it.
  const waiting = tarun.getByRole("region", { name: "Families who haven't done it" });
  await step("Step 4: Beside Aarav under Families who haven't done it, Tarun presses Signed on paper, chooses a photo and cancels; opened again, the photo is gone, so Save asks for one; he chooses the slip's photo and Gave consent, and saves", async () => {
    const open = waiting.getByRole("button", { name: `Signed on paper: ${child}` });
    const slip = waiting.getByRole("group", { name: `${child}'s slip signed in ink` });
    // A photo chosen and then cancelled is not saved later for this child: Cancel clears it.
    await open.click();
    await slip.getByLabel("Photo").setInputFiles({ name: "wrong-slip.jpg", mimeType: "image/jpeg", buffer: SLIP_PHOTO });
    await slip.getByRole("button", { name: "Cancel", exact: true }).click();
    await open.click();
    await slip.getByRole("radio", { name: "Gave consent" }).check();
    await slip.getByRole("button", { name: "Save", exact: true }).click();
    await expect(slip.getByRole("alert")).toHaveText("Choose a photo or scan of the signed slip.");
    await slip.getByLabel("Photo").setInputFiles({ name: "slip.jpg", mimeType: "image/jpeg", buffer: SLIP_PHOTO });
    await slip.getByRole("radio", { name: "Gave consent" }).check();
    await slip.getByRole("button", { name: "Save", exact: true }).click();
    // The page loads again without Aarav's family: they have done it.
    await expect(waiting.getByText(child, { exact: true })).toHaveCount(0, { timeout: testLimit(15_000) });
  });

  const answers = tarun.getByRole("region", { name: "The form" });
  const noticePage = tarun.url();
  await step("Step 5: The form's answers count Aarav's family as signed, I give consent on paper today, with the slip's photo to download", async () => {
    await expect(answers.getByText(/^1 family has signed: 1 gave consent, 0 did not\.$/)).toBeVisible();
    const row = answers.getByRole("listitem").filter({ hasText: child });
    await expect(row.getByText(/^I give consent · Signed on paper /)).toBeVisible();
    const photo = await tarun.request.get((await row.getByRole("link", { name: "Download photo" }).getAttribute("href")) ?? "");
    expect(photo.ok()).toBe(true);
    expect(photo.headers()["content-type"]).toBe("image/jpeg");
    // The photo went in saying where it was taken; the one that comes out says nothing of it.
    expect(SLIP_PHOTO.includes("Exif")).toBe(true);
    expect((await photo.body()).includes("Exif")).toBe(false);
  });

  const documents = tarun.getByRole("region", { name: "Documents" });
  await step("Step 6: Aarav's page lists the form under Signed forms, signed on paper, with the photo and Mistake for Tarun, who recorded it", async () => {
    await tarun.goto(`${SCHOOL}/students`);
    const find = tarun.getByRole("search").filter({ has: tarun.getByRole("searchbox", { name: "Find child" }) });
    await find.getByRole("searchbox", { name: "Find child" }).fill("Aarav");
    await find.getByRole("button", { name: "Find", exact: true }).click();
    await tarun.getByRole("link", { name: `Open ${child}'s record` }).click();
    const signed = documents.getByRole("listitem").filter({ hasText: form }).filter({ hasText: "Signed on paper" }).first();
    await expect(signed.getByText(/^Answer: I give consent$/)).toBeVisible();
    await expect(signed.getByRole("link", { name: "Download photo" })).toBeVisible();
    await expect(signed.getByRole("button", { name: `Mistake: ${form}` })).toBeVisible();
  });

  // Pooja (parent; mother of Aarav in 4-A) has nothing left to sign, and keeps the slip's photo with his signed forms.
  const pooja = await cast.as("pooja");
  await step("Step 7: Pooja's notice says the form was signed on paper with her answer and asks her to sign nothing, and Aarav's Documents list it with the photo", async () => {
    await pooja.goto(`/parent/notices/${notice}`);
    await expect(pooja.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(pooja.getByText(/^Signed on paper\. The school recorded it on .+, with the answer "I give consent"\.$/)).toBeVisible();
    await expect(pooja.getByRole("button", { name: "Email code" })).toHaveCount(0);
    await pooja.goto("/parent");
    const documents = pooja.getByRole("region", { name: "Documents" });
    const signed = documents.getByRole("listitem").filter({ hasText: form }).filter({ hasText: "Signed on paper" }).first();
    await expect(signed.getByText(/^Answer: I give consent$/)).toBeVisible();
    const photo = await pooja.request.get((await signed.getByRole("link", { name: "Download photo" }).getAttribute("href")) ?? "");
    expect(photo.ok()).toBe(true);
    expect(photo.headers()["content-type"]).toBe("image/jpeg");
  });

  // The slip was another child's after all (the coordinator's choice, 22 December 2026, for Harsh to overrule):
  // marked a mistake, it stays on record, and Aarav's family is asked to sign again.
  await step("Finish: Tarun presses Mistake and Mark mistake; the form leaves Aarav's Signed forms, Aarav is back under Families who haven't done it, and Pooja's notice asks her to sign again with nothing signed on paper in Aarav's Documents", async () => {
    const signed = documents.getByRole("listitem").filter({ hasText: form }).filter({ hasText: "Signed on paper" }).first();
    await signed.getByRole("button", { name: `Mistake: ${form}` }).click();
    await expect(signed.getByText(/^Was this slip recorded for the wrong child\?/)).toBeVisible();
    await signed.getByRole("button", { name: "Mark mistake", exact: true }).click();
    await expect(documents.getByRole("listitem").filter({ hasText: form }).filter({ hasText: "Signed on paper" })).toHaveCount(0, { timeout: testLimit(15_000) });
    await tarun.goto(noticePage);
    await expect(waiting.getByRole("button", { name: `Signed on paper: ${child}` })).toBeVisible();
    await pooja.goto(`/parent/notices/${notice}`);
    await expect(pooja.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(pooja.getByText(/^Signed on paper\./)).toHaveCount(0);
    await expect(pooja.getByRole("button", { name: "Email code" })).toBeVisible();
    await pooja.goto("/parent");
    // The list loads in the browser: wait for what it says before checking what is missing.
    const poojasDocuments = pooja.getByRole("region", { name: "Documents" });
    await expect(poojasDocuments.getByText(/^(Nothing yet\.|What the school issued for your child)/)).toBeVisible();
    await expect(poojasDocuments.getByRole("listitem").filter({ hasText: form }).filter({ hasText: "Signed on paper" })).toHaveCount(0);
  });
});
