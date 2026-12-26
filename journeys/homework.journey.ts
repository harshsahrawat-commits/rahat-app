// The user journey of homework (docs/user-journeys.md, journey 30): a teacher
// sets it, corrects it and deletes it. What it expects comes from
// docs/homework.md, never from what the code happens to do.
import type { Page } from "@playwright/test";
import { SCHOOL, expect, nextSchoolDay, spoken, step, test, walks } from "./kit";

/** One piece in a list, by its words: the innermost row that holds them. */
const piece = (page: Page, words: string) => page.getByRole("listitem").filter({ hasText: words }).last();

test("30. Tarun sets 4-A's Mathematics homework, corrects its page number, and deletes it once Rahat has asked", async ({ cast }) => {
  walks("/[school]/homework", "/[school]/homework/[homeworkId]");
  const first = "Learn the 7 times table, then do page 12.";
  const corrected = "Learn the 7 times table, then do page 21.";
  const second = "Bring a ruler and a pencil.";
  const third = "Finish the graph from class.";
  const due = nextSchoolDay();

  // Tarun (teacher; teaches Mathematics in 4-A) teaches one class, so the form starts with it ticked.
  const tarun = await cast.as("tarun");
  await step("Step 1: Tarun opens Homework from the side menu, writes it for 4-A Mathematics and sets it for the next school day", async () => {
    await tarun.goto(SCHOOL);
    await tarun.getByRole("link", { name: "Homework", exact: true }).click();
    await expect(tarun.getByRole("heading", { level: 1, name: "Homework" })).toBeVisible();
    await expect(tarun.getByRole("checkbox", { name: "Mathematics, 4-A" })).toBeChecked();
    await tarun.getByRole("textbox", { name: "Homework" }).fill(first);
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

  await step("Step 3: it stands under its day, as set by him", async () => {
    await expect(tarun.getByRole("heading", { name: new RegExp(`${spoken(due)}$`) })).toBeVisible();
    await expect(piece(tarun, first).getByText(/^Set by you on /)).toBeVisible();
  });
  await step("Step 4: Tarun corrects the page number, and the piece says it was changed", async () => {
    await piece(tarun, first).getByRole("link", { name: /^Open Mathematics, 4-A homework due / }).click();
    await tarun.getByRole("textbox", { name: "Homework" }).fill(corrected);
    await tarun.getByRole("button", { name: "Save", exact: true }).click();
    await expect(tarun.getByRole("listitem").getByText(corrected)).toBeVisible();
    await expect(piece(tarun, corrected).getByText(/ · Changed on /)).toBeVisible();
    await expect(tarun.getByRole("listitem").getByText(first)).toHaveCount(0);
  });
  await step("Finish: Tarun deletes it once Rahat has asked, and it leaves the list", async () => {
    await piece(tarun, corrected).getByRole("link", { name: /^Open Mathematics, 4-A homework due / }).click();
    await tarun.getByRole("button", { name: "Delete this homework" }).click();
    const box = tarun.getByRole("dialog", { name: "You are about to delete the homework for Mathematics, 4-A." });
    await expect(box.getByText("Do you still want to delete it?")).toBeVisible();
    await box.getByRole("button", { name: "Delete", exact: true }).click();
    await expect(tarun.getByRole("heading", { level: 1, name: "Homework", exact: true })).toBeVisible();
    await expect(tarun.getByRole("listitem").getByText(second)).toBeVisible();
    await expect(tarun.getByRole("listitem").getByText(corrected)).toHaveCount(0);
  });
});
