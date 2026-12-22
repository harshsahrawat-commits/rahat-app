// The Rahat team's user journey (docs/user-journeys.md, journey 13): what a
// teacher sends under Feedback and ideas reaches the Rahat team's case file
// for the school, and the team, who are on no school's staff, never see the
// school's own pages. What it expects comes from decisions already recorded
// (docs/adapting-plan.md, section 5.1; supabase/seed.sql), never from what
// the code happens to do.
import { SCHOOL, expect, step, test, walks } from "./kit";

test("13. Feedback reaches the Rahat team: Tarun sends an idea, and Tara finds it in Dev School's case file but cannot open the school's Students page", async ({ cast }) => {
  walks("/[school]/feedback", "/sign-in/team/password", "/sign-in/team/code", "/team", "/team/[school]", "/team/[school]/feedback", "/[school]/students");
  const idea = "The attendance register should open on my own Section first.";

  // Tarun (teacher; Class teacher of 4-A). Only the Rahat team reads it, nobody at his school.
  const tarun = await cast.as("tarun");
  await step("Step 1: Tarun sends his idea under Feedback and ideas", async () => {
    await tarun.goto(`${SCHOOL}/feedback`);
    await tarun.getByRole("textbox", { name: "Feedback" }).fill(idea);
    await tarun.getByRole("button", { name: "Send", exact: true }).click();
    await expect(tarun.getByRole("main").getByText(idea)).toBeVisible();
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

  await step("Finish: Tara cannot open Dev School's Students page, because she is on no school's staff", async () => {
    await tara.goto(`${SCHOOL}/students`);
    await expect(tara.getByRole("heading", { level: 1, name: "This page is for the school's staff." })).toBeVisible();
    await expect(tara.getByRole("main").getByText("Aarav Test")).toHaveCount(0);
  });
});
