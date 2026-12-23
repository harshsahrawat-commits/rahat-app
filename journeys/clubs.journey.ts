// The user journey of a school's houses, clubs and teams (docs/user-journeys.md,
// journey 25): the admin sets them up. What it expects comes from the recorded
// design (docs/school-architecture.md, "Houses, clubs and teams") and the
// owner's word of 22 December 2026 to build them now. Each later part (the
// children, the teacher in charge, the family) adds its step here.
import { PEOPLE, SCHOOL, expect, step, test, walks } from "./kit";

test("25. A school's houses, clubs and teams: Anita makes the house Udaigiri and the Chess Club, puts Sunita in charge of the club, and closes a team made by mistake", async ({ cast }) => {
  walks("/[school]/admin", "/[school]/admin/clubs");

  const anita = await cast.as("anita");
  const section = (name: string) => anita.getByRole("region", { name, exact: true });
  const card = (name: string) => anita.getByRole("article", { name });

  await step("Step 1: Anita opens Clubs, houses and teams from School set-up", async () => {
    await anita.goto(`${SCHOOL}/admin`);
    await anita.getByRole("main").getByRole("link", { name: /Clubs, houses and teams/ }).last().click();
    await expect(anita.getByRole("heading", { level: 1, name: "Clubs, houses and teams" })).toBeVisible();
  });

  await step("Step 2: she makes the house Udaigiri, in green, and a second Udaigiri is refused", async () => {
    await section("Houses").getByRole("button", { name: "Add house" }).click();
    await section("Houses").getByRole("textbox", { name: "Name" }).fill("Udaigiri");
    await section("Houses").getByRole("combobox", { name: "Colour" }).selectOption({ label: "Green" });
    await section("Houses").getByRole("button", { name: "Add house" }).click();
    await expect(section("Houses").getByText("Udaigiri added.")).toBeVisible();
    await expect(card("Udaigiri")).toContainText("No children yet");
    await expect(card("Udaigiri")).toContainText("Green");

    await section("Houses").getByRole("button", { name: "Add house" }).click();
    await section("Houses").getByRole("textbox", { name: "Name" }).fill("udaigiri");
    await section("Houses").getByRole("button", { name: "Add house" }).click();
    await expect(section("Houses").getByText("Your school already has a house with that name.")).toBeVisible();
    await section("Houses").getByRole("button", { name: "Cancel" }).click();
  });

  await step("Step 3: she makes the Chess Club, which meets on Fridays, and puts Sunita in charge of it", async () => {
    await section("Clubs").getByRole("button", { name: "Add club" }).click();
    await section("Clubs").getByRole("textbox", { name: "Name" }).fill("Chess Club");
    await section("Clubs").getByRole("textbox", { name: /^Note/ }).fill("Fridays, last period");
    await section("Clubs").getByRole("button", { name: "Add club" }).click();
    await expect(card("Chess Club")).toContainText("Fridays, last period");

    await card("Chess Club").getByRole("button", { name: "Put someone in charge of Chess Club" }).click();
    await card("Chess Club").getByRole("combobox", { name: "Person" }).selectOption({ label: PEOPLE.sunita.name });
    await card("Chess Club").getByRole("button", { name: "Save" }).click();
    await expect(card("Chess Club").getByText(`${PEOPLE.sunita.name} is in charge of Chess Club.`)).toBeVisible();
  });

  await step("Finish: a team made by mistake, with Sunita in charge of it, is closed after asking, and waits under Closed; ending her time first loses nothing typed in its form", async () => {
    await section("Teams").getByRole("button", { name: "Add team" }).click();
    await section("Teams").getByRole("textbox", { name: "Name" }).fill("Footbal");
    await section("Teams").getByRole("button", { name: "Add team" }).click();
    await card("Footbal").getByRole("button", { name: "Put someone in charge of Footbal" }).click();
    await card("Footbal").getByRole("combobox", { name: "Person" }).selectOption({ label: PEOPLE.sunita.name });
    await card("Footbal").getByRole("button", { name: "Save" }).click();
    await expect(card("Footbal").getByText(`${PEOPLE.sunita.name} is in charge of Footbal.`)).toBeVisible();

    await card("Footbal").getByRole("button", { name: "Edit Footbal" }).click();
    await card("Footbal").getByRole("textbox", { name: /^Note/ }).fill("Saturdays");
    await card("Footbal").getByRole("button", { name: `End ${PEOPLE.sunita.name}'s time in charge of Footbal` }).click();
    await card("Footbal").getByRole("button", { name: "End", exact: true }).click();
    await expect(card("Footbal").getByText(`${PEOPLE.sunita.name}'s last day in charge of Footbal:`)).toBeVisible();
    await expect(card("Footbal").getByRole("textbox", { name: /^Note/ })).toHaveValue("Saturdays");
    await card("Footbal").getByRole("button", { name: "Save" }).click();
    await expect(card("Footbal").getByText("Footbal saved.")).toBeVisible();

    await card("Footbal").getByRole("button", { name: "Close Footbal" }).click();
    await expect(card("Footbal").getByText(`Close Footbal? ${PEOPLE.sunita.name} is no longer in charge. You can open it again later; it then starts empty.`)).toBeVisible();
    await card("Footbal").getByRole("button", { name: "Close", exact: true }).click();
    await expect(section("Teams").getByText("Footbal closed.")).toBeVisible();
    await expect(card("Footbal")).toHaveCount(0);
    await expect(section("Teams").getByText("Closed (1)")).toBeVisible();
  });
});
