// The user journey of a school's houses, clubs and teams (docs/user-journeys.md,
// journey 25): the admin sets them up. What it expects comes from the recorded
// design (docs/school-architecture.md, "Houses, clubs and teams") and the
// owner's word of 22 December 2026 to build them now. Each later part (the
// child's page, the family) adds its step here.
import type { Page } from "@playwright/test";
import { PEOPLE, SCHOOL, expect, step, test, walks } from "./kit";

test("25. A school's houses, clubs and teams: Anita makes the house Udaigiri and the Chess Club, puts Sunita in charge of the club, closes a team made by mistake, and gives 8-A its houses; Sunita names Meera captain of Udaigiri from her own home page, and puts Rohan in the Chess Club", async ({ cast }) => {
  walks("/[school]", "/[school]/admin", "/[school]/admin/clubs", "/[school]/admin/clubs/houses", "/[school]/clubs/[studentGroupId]", "/[school]/clubs/[studentGroupId]/children");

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

  await step("Step 4: a team made by mistake, with Sunita in charge of it, is closed after asking, and waits under Closed; ending her time first loses nothing typed in its form", async () => {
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

  const house = (child: string, name: string) => anita.getByRole("group", { name: child }).getByRole("radio", { name, exact: true });
  const sections = anita.getByRole("navigation", { name: "Sections" });

  await step("Step 5: she makes a second house, Nilgiri, and opens Give houses, where 8-A has two children with no house", async () => {
    await section("Houses").getByRole("button", { name: "Add house" }).click();
    await section("Houses").getByRole("textbox", { name: "Name" }).fill("Nilgiri");
    await section("Houses").getByRole("button", { name: "Add house" }).click();
    await expect(section("Houses").getByText("Nilgiri added.")).toBeVisible();
    await section("Houses").getByRole("link", { name: "Give houses" }).click();
    await expect(anita.getByRole("heading", { level: 1, name: "Give children their houses" })).toBeVisible();
    await sections.getByRole("link", { name: "8-A 2 with no house" }).click();
    await expect(anita.getByRole("heading", { level: 2, name: "8-A" })).toBeVisible();
  });

  await step("Step 6: Share evenly puts Meera and Rohan in a house each, nothing is saved yet, and 4-A does not open over it", async () => {
    await anita.getByRole("button", { name: "Share evenly" }).click();
    await expect(house("Meera Test", "Nilgiri")).toBeChecked();
    await expect(house("Rohan Test", "Udaigiri")).toBeChecked();
    await expect(anita.getByText("2 children not saved yet")).toBeVisible();
    await sections.getByRole("link", { name: /^4-A/ }).click();
    await expect(anita.getByText("Save 8-A first, or undo its changes.")).toBeVisible();
    await expect(house("Meera Test", "Nilgiri")).toBeChecked();
  });

  await step("Step 7: she moves Meera to Udaigiri by hand and saves, and Udaigiri has both of them", async () => {
    await house("Meera Test", "Udaigiri").check();
    await anita.getByRole("button", { name: "Save" }).click();
    await expect(anita.getByText("8-A saved: 2 children changed.")).toBeVisible();
    await expect(house("Meera Test", "Udaigiri")).toBeChecked();
    await expect(sections.getByRole("link", { name: "8-A All given" })).toBeVisible();
    await anita.getByRole("link", { name: "← Clubs, houses and teams" }).click();
    await expect(card("Udaigiri")).toContainText("2 children");
    await expect(card("Nilgiri")).toContainText("No children yet");
  });

  await step("Step 8: she puts Sunita in charge of Udaigiri too", async () => {
    await card("Udaigiri").getByRole("button", { name: "Put someone in charge of Udaigiri" }).click();
    await card("Udaigiri").getByRole("combobox", { name: "Person" }).selectOption({ label: PEOPLE.sunita.name });
    await card("Udaigiri").getByRole("button", { name: "Save" }).click();
    await expect(card("Udaigiri").getByText(`${PEOPLE.sunita.name} is in charge of Udaigiri.`)).toBeVisible();
  });

  const sunita = await cast.as("sunita");
  const post = (page: Page, name: string) => page.getByRole("article", { name, exact: true });
  /** Each child of the list is named with their roll number, so she is found by how her line begins. */
  const chooseMeera = async (name: string) => {
    const list = post(sunita, name).getByRole("combobox", { name: "Child" });
    await list.selectOption(await list.getByRole("option", { name: /^Meera Test/ }).getAttribute("value"));
  };

  await step("Step 9: Sunita opens Udaigiri from Your responsibilities on her home page, and names Meera its captain", async () => {
    await sunita.goto(SCHOOL);
    await expect(sunita.getByRole("link", { name: "Chess Club" })).toBeVisible();
    await sunita.getByRole("link", { name: "Udaigiri" }).click();
    await expect(sunita.getByRole("heading", { level: 1, name: "Udaigiri" })).toBeVisible();
    await expect(sunita.getByText(`In charge: ${PEOPLE.sunita.name}`)).toBeVisible();
    await expect(sunita.getByRole("link", { name: "Rohan Test" })).toBeVisible();

    await post(sunita, "Captain").getByRole("button", { name: "Add a captain" }).click();
    await chooseMeera("Captain");
    await post(sunita, "Captain").getByRole("button", { name: "Save" }).click();
    await expect(sunita.getByText("Meera Test is now captain of Udaigiri.")).toBeVisible();
    await expect(post(sunita, "Captain")).toContainText("Meera Test");
    await expect(post(sunita, "Vice-captain")).toContainText("Nobody yet");
    // Nobody holds both: Rahat says so before it is saved.
    await post(sunita, "Vice-captain").getByRole("button", { name: "Add a vice-captain" }).click();
    await chooseMeera("Vice-captain");
    await expect(sunita.getByText("Meera Test is captain now, and will be vice-captain instead.")).toBeVisible();
    await post(sunita, "Vice-captain").getByRole("button", { name: "Cancel" }).click();
  });

  await step("Step 10: Tarun, who is not in charge of Udaigiri, reads who its captain is and changes nothing", async () => {
    const tarun = await cast.as("tarun");
    await tarun.goto(new URL(sunita.url()).pathname);
    await expect(post(tarun, "Captain")).toContainText("Meera Test");
    await expect(tarun.getByRole("button", { name: "Add a captain" })).toHaveCount(0);
    await expect(tarun.getByRole("button", { name: /^Remove / })).toHaveCount(0);
  });

  await step("Step 11: Sunita takes the post away after being asked, and Meera stays in Udaigiri", async () => {
    await post(sunita, "Captain").getByRole("button", { name: "Remove Meera Test as captain" }).click();
    const box = sunita.getByRole("dialog", { name: "You are about to remove Meera Test as captain of Udaigiri." });
    await expect(box.getByText("Meera Test stays in Udaigiri.")).toBeVisible();
    await box.getByRole("button", { name: "Remove", exact: true }).click();
    await expect(sunita.getByText("Meera Test is no longer captain of Udaigiri.")).toBeVisible();
    await expect(post(sunita, "Captain")).toContainText("Nobody yet");
    await expect(post(sunita, "Vice-captain")).toContainText("Nobody yet");
    // The keyboard stays at Captains, now that the box has closed.
    await expect(sunita.getByRole("heading", { name: "Captains" })).toBeFocused();
    await expect(sunita.getByRole("link", { name: "Meera Test" })).toBeVisible();
    // Which house a child is in is the admin's alone.
    await expect(sunita.getByRole("link", { name: "Choose children" })).toHaveCount(0);
  });

  await step("Step 12: she opens the Chess Club, which has no children yet, and ticks Rohan in 8-A; nothing is saved until she says so", async () => {
    await sunita.goto(SCHOOL);
    await sunita.getByRole("link", { name: "Chess Club" }).click();
    await expect(sunita.getByText("No children yet.")).toBeVisible();
    await sunita.getByRole("link", { name: "Choose children" }).click();
    await expect(sunita.getByRole("heading", { level: 1, name: "Children of Chess Club" })).toBeVisible();
    await sunita.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "8-A Nobody" }).click();
    await expect(sunita.getByRole("heading", { level: 2, name: "8-A" })).toBeVisible();
    await sunita.getByRole("checkbox", { name: "Rohan Test" }).check();
    await expect(sunita.getByText("1 of 2 in Chess Club")).toBeVisible();
    await expect(sunita.getByText("Not saved yet: 1 added")).toBeVisible();
    await sunita.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: /^4-A/ }).click();
    await expect(sunita.getByText("Save 8-A first, or undo its changes.")).toBeVisible();
    await sunita.getByRole("button", { name: "Save" }).click();
    await expect(sunita.getByText("8-A saved: 1 child changed.")).toBeVisible();
    await expect(sunita.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "8-A 1 in it" })).toBeVisible();
  });

  await step("Finish: the Chess Club has Rohan, and Anita sees 1 child on its card", async () => {
    await sunita.getByRole("link", { name: "← Chess Club" }).click();
    await expect(sunita.getByRole("paragraph").filter({ hasText: "Fridays, last period" })).toContainText("1 child");
    await expect(sunita.getByRole("link", { name: "Rohan Test" })).toBeVisible();
    await anita.goto(`${SCHOOL}/admin/clubs`);
    await expect(card("Chess Club")).toContainText("1 child");
  });
});
