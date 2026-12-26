// The user journey of homework (docs/user-journeys.md, journey 30): a teacher
// sets it with a worksheet, the family has a notification for each piece and
// clears them, reads the homework on the child's page, and what the teacher
// corrects, marks as not done or deletes shows there too. Once the school
// takes finished homework online too, the family hands a photo of it in and the
// teacher opens it. What it expects comes from docs/homework.md, never from what the code happens to do.
import type { Page } from "@playwright/test";
import sharp from "sharp";
import { PEOPLE, SCHOOL, expect, nextSchoolDay, spoken, step, test, walks } from "./kit";

/** One piece in a list, by its words: the innermost row that holds them. */
const piece = (page: Page, words: string) => page.getByRole("listitem").filter({ hasText: words }).last();

/** A photo of a finished page, as small as a PNG can be. */
const PHOTO = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

test("30. Homework reaches the family: Tarun sets 4-A's Mathematics homework with a worksheet, Pooja clears its notifications and opens it on Aarav's page, what Tarun changes, marks as not done or deletes shows there too, and once Anita chooses Online too Pooja hands in a photo that Tarun opens", async ({ cast }) => {
  walks("/[school]/homework", "/[school]/homework/[homeworkId]", "/parent/children/[studentId]", "/[school]/your-class", "/[school]/admin/settings");
  const first = "Learn the 7 times table, then do page 12.";
  const corrected = "Learn the 7 times table, then do page 21.";
  const second = "Bring a ruler and a pencil.";
  const third = "Finish the graph from class.";
  // Set in the sample school some days ago, and due before today (supabase/seed.sql).
  const over = "Do sums 1 to 10 on page 8.";
  const due = nextSchoolDay();

  // A photo of page 12, taken at home with the place switched on in his phone.
  const HOME = "Sector 50, Noida";
  const photo = await sharp({ create: { width: 60, height: 80, channels: 3, background: "#f4f1e8" } })
    .withExif({ IFD0: { ImageDescription: HOME }, IFD3: { GPSLatitudeRef: "N", GPSLatitude: "28/1 34/1 12/1" } })
    .jpeg()
    .toBuffer();
  expect(photo.includes(HOME)).toBe(true);

  // Tarun (teacher; teaches Mathematics in 4-A) teaches one class, so the form starts with it ticked.
  const tarun = await cast.as("tarun");
  await step("Step 1: Tarun opens Homework from the side menu, writes it for 4-A Mathematics, adds a worksheet and a photo and sets it for the next school day", async () => {
    await tarun.goto(SCHOOL);
    await tarun.getByRole("link", { name: "Homework", exact: true }).click();
    await expect(tarun.getByRole("heading", { level: 1, name: "Homework" })).toBeVisible();
    await expect(tarun.getByRole("checkbox", { name: "Mathematics, 4-A" })).toBeChecked();
    await tarun.getByRole("textbox", { name: "Homework" }).fill(first);
    await tarun.getByLabel("Add a worksheet or photo").setInputFiles([
      { name: "7 times table.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n% 7 times table\n%%EOF\n") },
      { name: "page 12.jpg", mimeType: "image/jpeg", buffer: photo },
    ]);
    for (const name of ["7 times table.pdf", "page 12.jpg"]) await expect(tarun.getByRole("button", { name: `Remove ${name}` })).toBeVisible();
    await tarun.getByLabel("Due day").fill(due);
    // The school's wifi drops as he presses: he is told, and his words stay for the next press.
    await tarun.context().setOffline(true);
    await tarun.getByRole("button", { name: "Set homework" }).click();
    await expect(tarun.getByText("Couldn't reach Rahat just now. Try again.")).toBeVisible();
    await expect(tarun.getByRole("textbox", { name: "Homework" })).toHaveValue(first);
    await tarun.context().setOffline(false);
    await tarun.getByRole("button", { name: "Set homework" }).click();
    // In the list, not the box he typed it in, so it is saved.
    await expect(tarun.getByRole("listitem").getByText(first)).toBeVisible();
  });
  await step("Step 2: Tarun sets two more for the same day", async () => {
    for (const words of [second, third]) {
      await tarun.getByRole("textbox", { name: "Homework" }).fill(words);
      await tarun.getByLabel("Due day").fill(due);
      await tarun.getByRole("button", { name: "Set homework" }).click();
      await expect(tarun.getByRole("listitem").getByText(words)).toBeVisible();
    }
  });

  // Pooja (parent; mother of Aarav in 4-A): a child has no sign-in of his own, so his family reads it.
  const pooja = await cast.as("pooja");
  const homework = pooja.getByRole("region", { name: "Homework" });
  const waiting = pooja.getByRole("region", { name: "Waiting for you" });
  await step("Step 3: Pooja has one notification for each piece; she clears the first alone, then the other two with Clear all", async () => {
    await pooja.goto("/parent");
    for (const words of [first, second, third]) await expect(waiting.getByText(words)).toBeVisible();
    // Aarav is her only child, so his homework stands on this page too: the notification is the one under Waiting for you.
    await waiting.getByRole("listitem").filter({ hasText: first }).getByRole("button", { name: /^Clear: Mathematics homework for / }).click();
    await expect(waiting.getByText(first)).toHaveCount(0);
    await expect(waiting.getByText(second)).toBeVisible();
    await expect(waiting.getByText(third)).toBeVisible();
    const all = waiting.getByRole("button", { name: "Clear all: Waiting for you" });
    await expect(all).toHaveText("Clear all");
    await all.click();
    await expect(waiting.getByText(second)).toHaveCount(0);
    await expect(waiting.getByText(third)).toHaveCount(0);
    // They stay away, and the homework itself stays on Aarav's page.
    await pooja.reload();
    for (const words of [first, second, third]) await expect(homework.getByText(words)).toBeVisible();
    for (const words of [first, second, third]) await expect(waiting.getByText(words)).toHaveCount(0);
  });
  await step("Step 4: Pooja reads it under Homework on Aarav's page, with its day and Tarun's name", async () => {
    await expect(homework.getByText(first)).toBeVisible();
    await expect(homework.getByRole("heading", { name: new RegExp(`${spoken(due)}$`) })).toBeVisible();
    await expect(piece(pooja, first).getByText(new RegExp(`^Set by ${PEOPLE.tarun.name} on `))).toBeVisible();
  });
  let worksheet = "";
  await step("Step 5: Pooja opens the worksheet, and the photo, which does not say where Tarun took it", async () => {
    worksheet = (await homework.getByRole("link", { name: "7 times table.pdf" }).getAttribute("href")) ?? "";
    const opened = await pooja.request.get(worksheet);
    expect(opened.status()).toBe(200);
    expect(opened.headers()["content-type"]).toBe("application/pdf");
    expect((await opened.body()).toString()).toContain("7 times table");
    const picture = await pooja.request.get((await homework.getByRole("link", { name: "page 12.jpg" }).getAttribute("href")) ?? "");
    expect(picture.status()).toBe(200);
    expect(await sharp(await picture.body()).metadata()).toMatchObject({ format: "jpeg", width: 60, height: 80 });
    expect((await picture.body()).includes(HOME)).toBe(false);
  });

  await step("Step 6: Tarun presses the worksheet's name on his own Homework page and it opens for him too", async () => {
    const his = (await piece(tarun, first).getByRole("link", { name: "7 times table.pdf" }).getAttribute("href")) ?? "";
    const opened = await tarun.request.get(his);
    expect(opened.status()).toBe(200);
    expect((await opened.body()).toString()).toContain("7 times table");
  });

  // Omar (principal at Other School) has no child here and no place in this school.
  const omar = await cast.as("omar");
  await step("Step 7: the worksheet does not open for Omar, who is at another school", async () => {
    expect((await omar.request.get(worksheet)).status()).toBe(404);
    expect((await omar.request.get(`/api/homework/files/${worksheet.split("/").at(-1)}`)).status()).toBe(404);
  });

  await step("Step 8: Tarun corrects the page number, and Pooja reads the new words, marked as changed", async () => {
    await piece(tarun, first).getByRole("link", { name: /^Open Mathematics, 4-A homework due / }).click();
    // Not due yet, so nobody can be marked.
    await expect(tarun.getByText(/^From .* you can mark who did not do it\.$/)).toBeVisible();
    await tarun.getByRole("textbox", { name: "Homework" }).fill(corrected);
    await tarun.getByRole("button", { name: "Save", exact: true }).click();
    await expect(tarun.getByRole("listitem").getByText(corrected)).toBeVisible();
    await pooja.reload();
    await expect(homework.getByText(corrected)).toBeVisible();
    await expect(homework.getByText(/ · Changed on /)).toBeVisible();
    await expect(homework.getByText(first)).toHaveCount(0);
    // The worksheet he did not touch is still on it.
    await expect(homework.getByRole("link", { name: "7 times table.pdf" })).toBeVisible();
  });
  await step("Step 9: on homework whose day has gone by, Tarun taps Not done beside Aarav; Pooja reads it on Aarav's page, and it goes once Tarun takes it back and corrects the words", async () => {
    await tarun.getByText("Past", { exact: true }).click();
    await piece(tarun, over).getByRole("link", { name: /^Open Mathematics, 4-A homework due / }).click();
    const notDone = tarun.getByRole("checkbox", { name: /^Not done: Aarav / });
    await expect(notDone).not.toBeChecked();
    const kept = () => tarun.waitForResponse((r) => r.request().method() === "POST" && r.url().includes("/homework/") && r.ok());
    let saved = kept();
    await notDone.click();
    await saved;
    await expect(tarun.getByText("Saved.", { exact: true })).toBeVisible();
    // The browser's Back shows the mark he made, not the page as it was first drawn.
    await tarun.getByRole("link", { name: "Marks", exact: true }).click();
    // He teaches one group, so Marks opens its tests at once.
    await expect(tarun).toHaveURL(/\/marks\/groups\//);
    await tarun.goBack();
    await expect(notDone).toBeChecked();
    await pooja.reload();
    await homework.getByText("Past", { exact: true }).click();
    await expect(piece(pooja, over).getByText(/^Not done, marked on /)).toBeVisible();
    // Kept: it is still ticked on a fresh page, and a second tap takes it back.
    await tarun.reload();
    await expect(notDone).toBeChecked();
    saved = kept();
    await notDone.click();
    await saved;
    await pooja.reload();
    await homework.getByText("Past", { exact: true }).click();
    await expect(homework.getByText(over)).toBeVisible();
    await expect(homework.getByText(/^Not done, marked on /)).toHaveCount(0);
    // Its words can still be corrected, though its day has gone by.
    await tarun.getByRole("textbox", { name: "Homework" }).fill(`${over} Show your working.`);
    await tarun.getByRole("button", { name: "Save", exact: true }).click();
    await tarun.getByText("Past", { exact: true }).click();
    await expect(tarun.getByRole("listitem").getByText(`${over} Show your working.`)).toBeVisible();
  });
  await step("Step 10: Tarun, 4-A's Class teacher, sees it in Your Class too", async () => {
    await tarun.goto(`${SCHOOL}/your-class`);
    await expect(tarun.getByRole("region", { name: "Homework" }).getByText(corrected)).toBeVisible();
  });

  const handInThird = piece(pooja, third).getByRole("button", { name: /^Hand in Mathematics homework due / });
  await step("Step 11: a school starts with finished homework handed in on paper, so Pooja has no Hand in; Anita chooses Online too in School set-up", async () => {
    await expect(homework.getByText(third)).toBeVisible();
    await expect(homework.getByRole("button", { name: /^Hand in / })).toHaveCount(0);
    // Anita (admin).
    const anita = await cast.as("anita");
    await anita.goto(`${SCHOOL}/admin/settings`);
    const card = anita.getByRole("region", { name: "Homework" });
    // By how each choice begins: the line under "Online too" says "On paper" as well.
    await expect(card.getByRole("radio", { name: /^On paper/ })).toBeChecked();
    await card.getByRole("radio", { name: /^Online too/ }).check();
    await card.getByRole("button", { name: "Save" }).click();
    await expect(card.getByText("Saved.")).toBeVisible();
  });
  let handedIn = "";
  await step("Step 12: Pooja photographs Aarav's page and hands it in, Aarav's page says the day, and with Change she adds the second page", async () => {
    await pooja.reload();
    await handInThird.click();
    await expect(homework.getByText(/Handing it in on paper in class is fine too\.$/)).toBeVisible();
    await homework.getByLabel("Add a photo or PDF").setInputFiles({ name: "Graph.png", mimeType: "image/png", buffer: PHOTO });
    await expect(homework.getByRole("button", { name: /^Remove Graph\./ })).toBeVisible();
    await homework.getByRole("button", { name: "Hand in", exact: true }).click();
    const done = piece(pooja, third);
    await expect(done.getByText(/^Handed in on /)).toBeVisible();
    // She forgot the second page: Change keeps the photo that is there and adds it.
    await done.getByRole("button", { name: /^Change what you handed in: Mathematics homework due / }).click();
    await expect(homework.getByRole("button", { name: /^Remove Graph\./ })).toBeVisible();
    await homework.getByLabel("Add a photo or PDF").setInputFiles({ name: "Second page.png", mimeType: "image/png", buffer: PHOTO });
    await expect(homework.getByRole("button", { name: /^Remove Second page\./ })).toBeVisible();
    await homework.getByRole("button", { name: "Hand in", exact: true }).click();
    await expect(done.getByRole("link", { name: /^Second page\./ })).toBeVisible();
    handedIn = (await done.getByRole("link", { name: /^Graph\./ }).getAttribute("href")) ?? "";
    expect((await pooja.request.get(handedIn)).status()).toBe(200);
    // The other pieces are not called missing.
    await expect(homework.getByText(/missing|not handed in/i)).toHaveCount(0);
  });
  await step("Step 13: before the due day, Tarun opens the photo from the piece's page, beside Aarav; Omar cannot", async () => {
    await tarun.goto(`${SCHOOL}/homework`);
    await piece(tarun, third).getByRole("link", { name: /^Open Mathematics, 4-A homework due / }).click();
    const children = tarun.getByRole("region", { name: "Children" });
    await expect(children.getByRole("listitem").filter({ hasText: "Aarav" }).getByText(/^Handed in on /)).toBeVisible();
    await expect(children.getByRole("checkbox")).toHaveCount(0);
    const opened = (await children.getByRole("link", { name: /^Graph\./ }).getAttribute("href")) ?? "";
    expect((await tarun.request.get(opened)).status()).toBe(200);
    expect((await omar.request.get(opened)).status()).toBe(404);
    expect((await omar.request.get(handedIn)).status()).toBe(404);
  });
  await step("Step 14: Tarun taps Not done beside Aarav, changes the words, presses Save and at once Calendar: he stays on the Calendar, and the words are kept", async () => {
    // The tap is answered two seconds late, as on a slow connection. The Save waits for it, so it leaves when the Calendar is already open (#1959, #2003).
    const slow = /\/api\/homework\/[^/]+\/not-done$/;
    await tarun.route(slow, async (route) => {
      await new Promise((done) => setTimeout(done, 2000));
      await route.continue();
    });
    await tarun.goto(`${SCHOOL}/homework`);
    await tarun.getByText("Past", { exact: true }).click();
    await piece(tarun, over).getByRole("link", { name: /^Open Mathematics, 4-A homework due / }).click();
    await tarun.getByRole("checkbox", { name: /^Not done: Aarav / }).click();
    await tarun.getByRole("textbox", { name: "Homework" }).fill(`${over} Use a pencil.`);
    const answered = tarun.waitForResponse((r) => r.request().method() === "POST" && Boolean(r.request().headers()["next-action"]));
    // From here on he only moves inside Rahat. A page load would be the form taking him away from the Calendar.
    const loads: string[] = [];
    tarun.on("request", (r) => void (r.isNavigationRequest() && loads.push(r.url())));
    await tarun.getByRole("button", { name: "Save", exact: true }).click();
    await tarun.getByRole("link", { name: "Calendar", exact: true }).first().click();
    await (await answered).finished();
    await expect(tarun).toHaveURL(/\/calendar$/);
    await tarun.unroute(slow);
    // Opened from the side menu, not afresh: his new words are read there by themselves.
    await tarun.getByRole("link", { name: "Homework", exact: true }).first().click();
    await tarun.getByText("Past", { exact: true }).click();
    await expect(tarun.getByRole("listitem").getByText(`${over} Use a pencil.`)).toBeVisible();
    expect(loads, "pages loaded afresh while he moved inside Rahat").toEqual([]);
  });
  await step("Finish: Tarun deletes it once Rahat has asked, and it leaves Aarav's page with its worksheet", async () => {
    await tarun.goto(`${SCHOOL}/homework`);
    await piece(tarun, corrected).getByRole("link", { name: /^Open Mathematics, 4-A homework due / }).click();
    await tarun.getByRole("button", { name: "Delete this homework" }).click();
    const box = tarun.getByRole("dialog", { name: "You are about to delete the homework for Mathematics, 4-A." });
    await expect(box.getByText("Do you still want to delete it?")).toBeVisible();
    await box.getByRole("button", { name: "Delete", exact: true }).click();
    await expect(tarun.getByRole("heading", { level: 1, name: "Homework", exact: true })).toBeVisible();
    await pooja.reload();
    await expect(homework.getByText(second)).toBeVisible();
    await expect(homework.getByText(corrected)).toHaveCount(0);
    expect((await pooja.request.get(worksheet)).status()).toBe(404);
  });
});
