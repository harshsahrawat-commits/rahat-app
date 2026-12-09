// User journeys the school's admin starts (docs/user-journeys.md, journey 12):
// a rule Anita sets in School set-up reaches the principal's list and the
// Class teacher's letter to a family. What each expects comes from decisions
// already recorded, never from what the code happens to do.
import { SCHOOL, expect, step, test, walks } from "./kit";

test("12. An attendance rule finds a child below it: Anita sets Class IV's least attendance at 95%, Priya sees Aarav below it, and Tarun can write to Aarav's family", async ({ cast }) => {
  walks("/[school]/admin/attendance", "/[school]/classes/attendance-rules", "/[school]/your-class", "/[school]/students/[studentId]/attendance-letter");

  // Anita (admin) sets the school's own rule for Class IV (docs/attendance-rules.md).
  const anita = await cast.as("anita");
  await step("Step 1: Anita sets the school's own rule for Class IV at 95% in School set-up", async () => {
    await anita.goto(`${SCHOOL}/admin/attendance`);
    await expect(anita.getByRole("heading", { level: 1, name: "Attendance rules" })).toBeVisible();
    await anita.getByRole("button", { name: "Add rule for Class IV: school's own rule" }).click();
    await anita.getByRole("textbox", { name: /^Least attendance/ }).fill("95");
    await anita.getByRole("button", { name: "Save rule" }).click();
    await expect(anita.getByRole("status").filter({ hasText: "Rule saved for Class IV." })).toBeVisible();
    await expect(anita.getByText("95%, counted up to the last day of the school year")).toBeVisible();
  });

  // Priya (principal) reads every Class's rules under Classes. Aarav (child in
  // 4-A) has been away 5 of the seed's school days, about 93%, under 95%.
  const priya = await cast.as("priya");
  await step("Step 2: Priya's Attendance rules list shows Aarav below the line in 4-A", async () => {
    await priya.goto(`${SCHOOL}/classes/attendance-rules`);
    const classIV = priya.getByRole("region", { name: "Class IV" });
    await expect(classIV.getByText("The school's own rule: at least 95%", { exact: false })).toBeVisible();
    const aarav = classIV.getByRole("listitem").filter({ has: priya.getByRole("link", { name: "Aarav Test", exact: true }) });
    await expect(aarav.getByText("Below", { exact: true })).toBeVisible();
  });

  // Tarun (teacher; Class teacher of 4-A) writes to the family from Your Class, where a child below a rule has the letter.
  const tarun = await cast.as("tarun");
  await step("Finish: from Your Class, Tarun opens the letter to Aarav's family about the rule", async () => {
    await tarun.goto(`${SCHOOL}/your-class`);
    await tarun.getByRole("link", { name: "Message family: Aarav Test, about the school's own rule" }).click();
    await expect(tarun.getByRole("heading", { level: 1, name: "Write to Aarav's family" })).toBeVisible();
  });
});
