// User journeys between a teacher and families (docs/user-journeys.md,
// journeys 5 and 6): a notice that reaches only the families it is for, and
// a parent's message with the teacher's reply. What each expects comes from
// decisions already recorded, never from what the code happens to do.
import { PEOPLE, SCHOOL, expect, nextSchoolDay, step, test, walks } from "./kit";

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
    await pooja.getByRole("region", { name: "Waiting for you" }).getByRole("link", { name: `Read the notice: ${title}` }).click();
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
