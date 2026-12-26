// The Rahat team's user journey (docs/user-journeys.md, journey 13): what a
// teacher sends under Feedback and ideas reaches the Rahat team's case file
// for the school; what the admin asks under Fit my school and Rahat cannot
// make reaches the team's list, whose question she answers on her own page; the
// team tells the school what is new in Rahat, and a teacher and a parent read it
// under For your information (F-285), the teacher whose feedback asked for it
// with a thank-you that nobody else reads (b68); and the team, who are on no
// school's staff, never see the school's own pages. What it expects comes from
// decisions already recorded (docs/adapting-plan.md, sections 5.1 and 5.8;
// decision cards D-0010 to D-0012 and docs/fit-my-school.md; supabase/seed.sql,
// whose section 13 holds the feedback Tarun sent a month ago that the team
// chose to build), never from what the code happens to do.
import { SCHOOL, expect, step, test, walks } from "./kit";

test("13. Feedback reaches the Rahat team: Tarun sends an idea and Anita asks for a change under Fit my school; Tara finds the idea in Dev School's case file, asks Anita a question about her request, reads her answer, releases a new update in Rahat that Tarun and Pooja read under For your information, thanks Tarun, whose feedback asked for it, and cannot open the school's Students page", async ({ cast }) => {
  walks("/[school]/feedback", "/[school]/fit", "/sign-in/team/password", "/sign-in/team/code", "/team", "/team/[school]", "/team/[school]/feedback", "/team/[school]/updates", "/[school]", "/[school]/updates", "/parent", "/parent/updates", "/[school]/students");
  const idea = "The attendance register should open on my own Section first.";
  const request = "Tarun should be able to mark 4-B's attendance register on Fridays, when its Class teacher teaches elsewhere.";
  const question = "From which Friday should this start?";
  const answer = "From the first Friday of January.";
  const updateTitle = "Rahat now asks before it deletes anything";
  const updateWords = "Every Delete first says what will go and asks you to confirm.";
  // Tarun's idea of a month ago, which the fortnightly review grouped and the team chose to build (supabase/seed.sql, section 13).
  const builtFeedback = "Ask before anything is deleted";
  const thanks = "Thank you: your feedback asked for this.";

  // Tarun (teacher; Class teacher of 4-A). Only the Rahat team reads it, nobody at his school.
  const tarun = await cast.as("tarun");
  await step("Step 1: Tarun sends his idea under Feedback and ideas", async () => {
    await tarun.goto(`${SCHOOL}/feedback`);
    await tarun.getByRole("textbox", { name: "Feedback" }).fill(idea);
    await tarun.getByRole("button", { name: "Send", exact: true }).click();
    await expect(tarun.getByRole("main").getByText(idea)).toBeVisible();
  });

  // Anita (admin) asks for a change in her own words. Rahat reads it at once; the
  // test stack has no model key, so the reading cannot run and the request goes
  // to the Rahat team, as any request Rahat cannot make does (decision card D-0011;
  // docs/fit-my-school.md: a reading that fails leaves the request with the team).
  const anita = await cast.as("anita");
  const mine = anita.getByRole("listitem").filter({ hasText: request });
  await step("Step 1b: Anita asks Rahat under Fit my school, and her request goes to the Rahat team with the morning it will be answered by", async () => {
    await anita.goto(`${SCHOOL}/fit`);
    await anita.getByRole("textbox", { name: "Your request" }).fill(request);
    await anita.getByRole("button", { name: "Send", exact: true }).click();
    await expect(mine.getByText("Sent", { exact: true })).toBeVisible();
    await expect(mine.getByText(/^With the Rahat team\. You'll have an answer by 8 AM on /)).toBeVisible();
  });

  // Tara (Rahat team; on no school's staff) signs in with her password on the team's own sign-in page,
  // then the code her authenticator app shows (#1003).
  const tara = await cast.asTeam("tara");
  await step("Step 2: Tara opens Dev School's case file from the team's list of schools", async () => {
    await tara.goto("/team");
    await tara.getByRole("link", { name: /^Dev School/ }).click();
    await expect(tara.getByRole("heading", { level: 1, name: /^Dev School/ })).toBeVisible();
  });
  await step("Step 3: Tara finds Tarun's words under the case file's Feedback and ideas", async () => {
    await tara.getByRole("link", { name: "Feedback and ideas" }).click();
    await expect(tara.getByRole("heading", { level: 1, name: "Feedback and ideas" })).toBeVisible();
    await expect(tara.getByRole("main").getByText(idea)).toBeVisible();
  });

  // The team answers what Rahat could not make, on its own home (docs/fit-my-school.md).
  const theirs = tara.getByRole("listitem").filter({ hasText: request });
  await step("Step 4: Tara finds Anita's request in the team's list of Fit my school requests and asks her a question back", async () => {
    await tara.goto("/team");
    await expect(tara.getByRole("heading", { level: 2, name: "Fit my school requests" })).toBeVisible();
    await expect(theirs.getByText("Anita Admin Test, Dev School")).toBeVisible();
    await theirs.getByRole("radio", { name: "Question", exact: true }).check();
    await theirs.getByRole("textbox", { name: "Message" }).fill(question);
    await theirs.getByRole("button", { name: "Send", exact: true }).click();
    await expect(theirs.getByText("Waiting for the admin's answer", { exact: true })).toBeVisible();
  });

  await step("Step 5: Anita reads the team's question on Fit my school and answers it, and her request is with the team again", async () => {
    await anita.goto(`${SCHOOL}/fit`);
    await expect(mine.getByText("Question", { exact: true })).toBeVisible();
    await expect(mine.getByText(question)).toBeVisible();
    await mine.getByRole("textbox", { name: "Your answer" }).fill(answer);
    await mine.getByRole("button", { name: "Answer", exact: true }).click();
    await expect(mine.getByText("Sent", { exact: true })).toBeVisible();
    await expect(mine.getByText(answer)).toBeVisible();
  });

  await step("Step 6: Tara reads Anita's answer under what was said, and the request waits for the team's answer again", async () => {
    await tara.goto("/team");
    await expect(theirs.getByText("With the team", { exact: true })).toBeVisible();
    await expect(theirs.getByText(answer)).toBeVisible();
  });

  // Harsh's answer F-285: once a change is built, tested and released, the team tells the school's users,
  // as a beta or a proper version; everyone reads it unless the team narrows it (the coordinator, 22 December 2026).
  await step("Step 7: Tara releases a new update in Rahat to Dev School from the case file's New updates, a Beta for everyone", async () => {
    await tara.goto("/team");
    await tara.getByRole("link", { name: /^Dev School/ }).click();
    await tara.getByRole("link", { name: "New updates", exact: true }).click();
    await expect(tara.getByRole("heading", { level: 1, name: "New updates in Rahat" })).toBeVisible();
    await tara.getByRole("textbox", { name: "Title" }).fill(updateTitle);
    await tara.getByRole("textbox", { name: "What's new" }).fill(updateWords);
    await tara.getByRole("radio", { name: "Beta", exact: true }).check();
    await expect(tara.getByRole("radio", { name: "Everyone", exact: true })).toBeChecked();
    await tara.getByRole("button", { name: "Release", exact: true }).click();
    await expect(tara.getByText("Released. The school's users read it now.")).toBeVisible();
    const released = tara.getByRole("listitem").filter({ hasText: updateTitle });
    await expect(released.getByText(/· Beta · For everyone$/)).toBeVisible();
  });

  // b68 (F-285's "short thank-you to those whose feedback asked for it"): the team links the feedback the update
  // answers, and sees how many people at the school sent it, never who.
  await step("Step 8: Under the update, Tara finds the feedback Dev School sent that the team chose to build, and thanks its senders", async () => {
    const released = tara.getByRole("main").getByRole("listitem").filter({ hasText: updateTitle });
    const answers = released.getByRole("region", { name: "Feedback it answers" });
    const built = answers.getByRole("listitem").filter({ hasText: builtFeedback });
    await expect(built.getByText("Chosen to build for this school · Thanks 1 person at this school")).toBeVisible();
    await expect(answers.getByText("Tarun Teacher Test")).toHaveCount(0);
    await built.getByRole("button", { name: `Thank senders: ${builtFeedback}` }).click();
    await expect(built.getByText("Thanked", { exact: true })).toBeVisible();
  });

  // Tarun (teacher; Class teacher of 4-A) is on Dev School's staff, so an update for everyone reaches him.
  await step("Step 9: Tarun reads the update under For your information on his home, that his feedback asked for it, and opens New updates in Rahat, where it is a Beta with his thank-you", async () => {
    await tarun.goto(SCHOOL);
    const line = tarun
      .getByRole("region", { name: "For your information" })
      .getByRole("listitem")
      .filter({ hasText: `New in Rahat: ${updateTitle}` });
    await expect(line.getByText("New updates in Rahat · Beta · Your feedback asked for this", { exact: true })).toBeVisible();
    await line.getByRole("link", { name: `See updates: New in Rahat: ${updateTitle}` }).click();
    await expect(tarun.getByRole("heading", { level: 1, name: "New updates in Rahat" })).toBeVisible();
    const card = tarun.getByRole("main").getByRole("listitem").filter({ hasText: updateTitle });
    await expect(card.getByText(updateWords)).toBeVisible();
    await expect(card.getByText("Beta", { exact: true })).toBeVisible();
    await expect(card.getByText(thanks, { exact: true })).toBeVisible();
  });

  // Pooja (parent; mother of Aarav in 4-A) has said yes to a child at Dev School, so an update for everyone reaches her too.
  const pooja = await cast.as("pooja");
  await step("Step 10: Pooja reads the same update under For your information and opens her New updates in Rahat, with no thank-you, as she sent no feedback for it", async () => {
    await pooja.goto("/parent");
    const line = pooja
      .getByRole("region", { name: "For your information" })
      .getByRole("listitem")
      .filter({ hasText: `New in Rahat: ${updateTitle}` });
    await expect(line.getByText("New updates in Rahat · Beta", { exact: true })).toBeVisible();
    await line.getByRole("link", { name: `See updates: New in Rahat: ${updateTitle}` }).click();
    await expect(pooja.getByRole("heading", { level: 1, name: "New updates in Rahat" })).toBeVisible();
    const card = pooja.getByRole("main").getByRole("listitem").filter({ hasText: updateTitle });
    await expect(card.getByText(updateWords)).toBeVisible();
    await expect(card.getByText(thanks)).toHaveCount(0);
  });

  await step("Finish: Tara cannot open Dev School's Students page, because she is on no school's staff", async () => {
    await tara.goto(`${SCHOOL}/students`);
    await expect(tara.getByRole("heading", { level: 1, name: "This page is for the school's staff." })).toBeVisible();
    await expect(tara.getByRole("main").getByText("Aarav Test")).toHaveCount(0);
  });
});
