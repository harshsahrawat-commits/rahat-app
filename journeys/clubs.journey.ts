// The user journey of a school's houses, clubs and teams (docs/user-journeys.md,
// journey 25): the admin sets them up. What it expects comes from the recorded
// design (docs/school-architecture.md, "Houses, clubs and teams") and the
// owner's word of 22 December 2026 to build them now.
//
// Journey 43 is the clubs a family chooses, after the owner's words of the same
// day: the parents are told each year, shown what each club is and what their
// child will learn in it, and confirm the top three, in order, in the app; a
// full club gives its places by a fair draw, unless the school picks another
// way. Its three clubs are the ones the owner named. It runs after journey 25,
// which expects Aarav to be in one club alone.
//
// Journey 44 is the houses' points, after what the owner said of them that day:
// the admin and the principal see every house's, and nobody else sees another
// house's. It makes two houses of its own.
import type { Page, Route } from "@playwright/test";
import { PEOPLE, SCHOOL, expect, nextSchoolDay, step, test, walks } from "./kit";

test("25. A school's houses, clubs and teams: Anita makes the house Udaigiri and the Chess Club, puts Sunita in charge of the club, closes a team made by mistake, and gives 8-A its houses; Sunita names Meera captain of Udaigiri from her own home page, and puts Rohan and Aarav in the Chess Club, which Tarun reads on Aarav's page and his mother Pooja on hers; and Sunita writes one notice that reaches the club's two families", async ({ cast }) => {
  walks("/[school]", "/[school]/admin", "/[school]/admin/clubs", "/[school]/admin/clubs/houses", "/[school]/clubs/[studentGroupId]", "/[school]/clubs/[studentGroupId]/children", "/[school]/students", "/[school]/students/[studentId]", "/[school]/notices/new", "/[school]/notices/[noticeId]", "/parent", "/parent/children/[studentId]", "/parent/notices/[noticeId]");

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
    // The families read the note (step 15), so the form says so before anything is written.
    await expect(section("Clubs").getByRole("textbox", { name: /^Note/ })).toHaveAccessibleDescription("All staff and the children's families read this.");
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

  await step("Step 13: she adds Aarav of 4-A the same way", async () => {
    await sunita.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "4-A Nobody" }).click();
    await expect(sunita.getByRole("heading", { level: 2, name: "4-A" })).toBeVisible();
    await sunita.getByRole("checkbox", { name: "Aarav Test" }).check();
    await sunita.getByRole("button", { name: "Save" }).click();
    await expect(sunita.getByText("4-A saved: 1 child changed.")).toBeVisible();
  });

  // Tarun (teacher; Class teacher of 4-A): a child's clubs stand beside their Class and Section, for every member of staff.
  await step("Step 14: Tarun reads the Chess Club on Aarav's page, and it opens the club's own page", async () => {
    const tarun = await cast.as("tarun");
    await tarun.goto(`${SCHOOL}/students`);
    const find = tarun.getByRole("search").filter({ has: tarun.getByRole("searchbox", { name: "Find child" }) });
    await find.getByRole("searchbox", { name: "Find child" }).fill("Aarav Test");
    await find.getByRole("button", { name: "Find", exact: true }).click();
    await tarun.getByRole("link", { name: "Open Aarav Test's record" }).click();
    await expect(tarun.getByRole("heading", { level: 1, name: "Aarav Test" })).toBeVisible();
    await tarun.getByRole("main").getByRole("link", { name: "Chess Club" }).click();
    await expect(tarun.getByRole("heading", { level: 1, name: "Chess Club" })).toBeVisible();
    await expect(tarun.getByRole("link", { name: "Aarav Test" })).toBeVisible();
    // He is not in charge of the club, so he writes to its families no more than he chooses its children.
    await expect(tarun.getByRole("link", { name: "Write notice" })).toHaveCount(0);
  });

  // Pooja (parent; mother of Aarav in 4-A) reads her own child's, and no other child's name.
  await step("Step 15: Pooja sees on Aarav's page that he is in the Chess Club, when it meets and that Sunita is in charge", async () => {
    const pooja = await cast.as("pooja");
    await pooja.goto("/parent");
    const groups = pooja.getByRole("region", { name: "House, clubs and teams" });
    const club = groups.getByRole("article", { name: "Chess Club" });
    await expect(club).toContainText("Fridays, last period");
    await expect(club).toContainText(`In charge: ${PEOPLE.sunita.name}`);
    await expect(groups.getByRole("article")).toHaveCount(1);
    await expect(groups).not.toContainText("Rohan");
  });

  const title = "Chess Club meets in the library this week";
  await step("Step 16: from the club's page Sunita writes a notice with the Chess Club already chosen, and it goes to 2 families", async () => {
    await sunita.getByRole("link", { name: "← Chess Club" }).click();
    await sunita.getByRole("link", { name: "Write notice" }).click();
    await expect(sunita.getByRole("radio", { name: "Parents of a house, club or team" })).toBeChecked();
    await expect(sunita.getByRole("combobox", { name: "Which one?" }).getByRole("option", { name: "Chess Club", selected: true })).toBeAttached();
    await sunita.getByRole("textbox", { name: "Title" }).fill(title);
    await sunita.getByRole("textbox", { name: /^The notice/ }).fill("The hall is taken, so please send your child to the library.");
    await sunita.getByRole("textbox", { name: /^Deadline/ }).fill(nextSchoolDay());
    await sunita.getByRole("button", { name: "Send", exact: true }).click();
    await sunita.getByRole("button", { name: "Send now" }).click();
    await expect(sunita.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(sunita.getByRole("status").filter({ hasText: /^Sent to 2 families/ })).toBeVisible();
    await expect(sunita.getByText("To Parents of Chess Club")).toBeVisible();
  });

  await step("Step 17: Pooja, Aarav's mother, finds it waiting for her and reads it", async () => {
    const pooja = await cast.as("pooja");
    await pooja.goto("/parent");
    await pooja.getByRole("region", { name: "Waiting for you" }).getByRole("link", { name: `Read notice: ${title}` }).click();
    await expect(pooja.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(pooja.getByRole("main").getByText("The hall is taken, so please send your child to the library.")).toBeVisible();
  });

  await step("Finish: the Chess Club has Rohan and Aarav, and Anita sees 2 children on its card", async () => {
    await sunita.goto(SCHOOL);
    await sunita.getByRole("link", { name: "Chess Club" }).click();
    await expect(sunita.getByRole("paragraph").filter({ hasText: "Fridays, last period" })).toContainText("2 children");
    await expect(sunita.getByRole("link", { name: "Rohan Test" })).toBeVisible();
    await expect(sunita.getByRole("link", { name: "Aarav Test" })).toBeVisible();
    await anita.goto(`${SCHOOL}/admin/clubs`);
    await expect(card("Chess Club")).toContainText("2 children");
  });
});

test("43. The clubs a family chooses: Anita writes what Robotics, Music and Aeromodelling are and what children learn in each, and asks the families, with a fair draw for full clubs; Pooja reads it and gives Aarav's first, second and third choices, and Anita sees them against each club and can give no place before the last day is over", async ({ cast }) => {
  walks("/[school]/admin/clubs", "/[school]/admin/clubs/choices", "/[school]/admin/clubs/choices/places", "/[school]/clubs/[studentGroupId]", "/[school]/clubs/[studentGroupId]/children", "/parent", "/parent/children/[studentId]", "/parent/children/[studentId]/clubs");

  const anita = await cast.as("anita");
  const clubs = anita.getByRole("region", { name: "Clubs", exact: true });
  const card = (name: string) => anita.getByRole("article", { name });
  const addClub = async (club: string, meets: string) => {
    await clubs.getByRole("button", { name: "Add club" }).click();
    await clubs.getByRole("textbox", { name: "Name" }).fill(club);
    await clubs.getByRole("textbox", { name: /^Note/ }).fill(meets);
    await clubs.getByRole("button", { name: "Add club" }).click();
    await expect(card(club)).toContainText(meets);
  };

  await step("Step 1: Anita makes the club Robotics, and Club choices says nothing is written about it yet", async () => {
    await anita.goto(`${SCHOOL}/admin/clubs`);
    await addClub("Robotics", "Fridays, last period");
    await clubs.getByRole("link", { name: "Club choices" }).click();
    await expect(anita.getByRole("heading", { level: 1, name: "Club choices" })).toBeVisible();
    const row = anita.getByRole("row", { name: /^Robotics/ });
    await expect(row.getByText("Not written yet")).toHaveCount(2);
    await expect(row).toContainText("No limit");
    await expect(row).toContainText("Every Class");
  });

  await step("Step 2: she writes what families will read about it, with 20 places; no places at all and no Class at all are refused, and nothing is kept until she saves", async () => {
    const row = anita.getByRole("row", { name: /^Robotics/ });
    await anita.getByRole("button", { name: "Edit what families read about Robotics" }).click();
    const form = anita.getByRole("form", { name: "Edit what families read about Robotics" });
    await form.getByRole("textbox", { name: "About" }).fill("Build small robots in teams and make them follow a line");
    await form.getByRole("textbox", { name: "Learning" }).fill("Motors, sensors and simple code");
    await form.getByRole("textbox", { name: "Places" }).fill("0");
    await form.getByRole("button", { name: "Save" }).click();
    await expect(form.getByText("A whole number from 1 to 1000, or nothing for no limit.")).toBeVisible();
    await form.getByRole("textbox", { name: "Places" }).fill("20");
    await form.getByRole("checkbox", { name: "Every Class" }).uncheck();
    await form.getByRole("button", { name: "Save" }).click();
    await expect(form.getByText("Tick at least one Class, or “Every Class”.")).toBeVisible();
    await form.getByRole("checkbox", { name: "Every Class" }).check();
    await form.getByRole("button", { name: "Save" }).click();
    await expect(anita.getByText("Robotics saved.")).toBeVisible();
    await expect(form).toHaveCount(0);
    await expect(row).toContainText("Build small robots in teams and make them follow a line");
    await expect(row).toContainText("Motors, sensors and simple code");
    await expect(row).toContainText("20");
    await expect(row.getByText("Not written yet")).toHaveCount(0);
  });

  const lastDay = nextSchoolDay();
  const asked = anita.getByRole("region", { name: /^(Ask families|Families are choosing)$/ });
  const counts = (club: string) => asked.getByRole("row", { name: new RegExp(`^${club}`) }).getByRole("cell");
  await step("Step 3: she makes Music and Aeromodelling too, and puts Aarav of 4-A in Aeromodelling", async () => {
    await anita.goto(`${SCHOOL}/admin/clubs`);
    await addClub("Music", "Tuesdays, last period");
    await addClub("Aeromodelling", "Thursdays, last period");
    await card("Aeromodelling").getByRole("link", { name: "Children of Aeromodelling" }).click();
    await anita.getByRole("link", { name: "Choose children" }).click();
    await anita.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "4-A Nobody" }).click();
    await expect(anita.getByRole("heading", { level: 2, name: "4-A" })).toBeVisible();
    await anita.getByRole("checkbox", { name: "Aarav Test" }).check();
    await anita.getByRole("button", { name: "Save" }).click();
    await expect(anita.getByText("4-A saved: 1 child changed.")).toBeVisible();
  });

  await step("Step 4: only a club families can read about may be offered; she writes about the other two, and asks the families, with a fair draw for full clubs; without a last day nobody is asked", async () => {
    await anita.goto(`${SCHOOL}/admin/clubs/choices`);
    await expect(asked.getByText(/^Not ready: Aeromodelling.* Music\. Write About and Learning for each below\.$/)).toBeVisible();
    for (const [club, about, learning] of [
      ["Music", "Sing and play together, and perform at the annual day", "Reading notes, rhythm and playing the keyboard"],
      ["Aeromodelling", "Build model aeroplanes and fly them on the school ground", "How a wing lifts, cutting balsa wood and flying safely"],
    ] as const) {
      await anita.getByRole("button", { name: `Edit what families read about ${club}` }).click();
      const form = anita.getByRole("form", { name: `Edit what families read about ${club}` });
      await form.getByRole("textbox", { name: "About" }).fill(about);
      await form.getByRole("textbox", { name: "Learning" }).fill(learning);
      await form.getByRole("button", { name: "Save" }).click();
      await expect(anita.getByText(`${club} saved.`)).toBeVisible();
      await expect(asked.getByRole("checkbox", { name: club })).toBeChecked();
    }
    await asked.getByRole("button", { name: "Ask families" }).click();
    await expect(asked.getByText("Choose today or a later day.")).toBeVisible();
    await asked.getByLabel("Last day", { exact: true }).fill(lastDay);
    // A school that picks nothing gets the fair draw, and taking turns is off until it is ticked.
    await expect(asked.getByRole("radio", { name: /^Fair draw/ })).toBeChecked();
    await expect(asked.getByRole("checkbox", { name: "Take turns" })).not.toBeChecked();
    await asked.getByRole("button", { name: "Ask families" }).click();
    await expect(anita.getByRole("heading", { level: 2, name: "Families are choosing" })).toBeVisible();
    await expect(asked).toContainText(/ 0 of \d+ children's families have answered\. Places go by a fair draw\./);
  });

  await step("Step 5: Pooja finds “Choose Aarav's clubs” waiting for her, reads that a full club goes by a fair draw and what children learn in Robotics, and gives Robotics, Music and Aeromodelling; two choices are not enough", async () => {
    const pooja = await cast.as("pooja");
    await pooja.goto("/parent");
    const waiting = pooja.getByRole("region", { name: "Waiting for you" });
    await waiting.getByRole("link", { name: "Choose clubs: Choose Aarav's clubs" }).click();
    await expect(pooja.getByRole("heading", { level: 1, name: "Aarav's clubs" })).toBeVisible();
    await expect(pooja.getByText("If a club fills up, the children who chose are put in one random order, and each in turn gets the highest choice that still has a place.")).toBeVisible();
    const robotics = pooja.getByRole("article", { name: "Robotics" });
    await expect(robotics).toContainText("Build small robots in teams and make them follow a line");
    await expect(robotics).toContainText("Motors, sensors and simple code");
    await robotics.getByRole("button", { name: "First choice: Robotics" }).click();
    await pooja.getByRole("button", { name: "Second choice: Music" }).click();
    await pooja.getByRole("button", { name: "Save", exact: true }).click();
    await expect(pooja.getByText("Give all three choices, or tick No club.")).toBeVisible();
    await pooja.getByRole("button", { name: "Third choice: Aeromodelling" }).click();
    await pooja.getByRole("button", { name: "Save", exact: true }).click();
    await expect(pooja.getByText(/^Saved\. You can change it until the end of /)).toBeVisible();
    await expect(pooja.getByText(`Chosen by ${PEOPLE.pooja.name} (mother) on `)).toBeVisible();
    await pooja.getByRole("main").getByRole("link", { name: "Aarav Test", exact: true }).click();
    await expect(pooja.getByText("Your family chose Robotics, Music and Aeromodelling.")).toBeVisible();
    await expect(waiting.getByText("Choose Aarav's clubs")).toHaveCount(0);
  });

  await step("Step 6: Anita sees one family's answer, each club with its first, second and third choices, and Rohan's family not answered; no place can be given before the last day is over; she stops asking only after being asked", async () => {
    await anita.reload();
    await expect(asked).toContainText(/ 1 of \d+ children's families have answered\./);
    await expect(counts("Robotics")).toHaveText(["20", "1", "0", "0", "0"]);
    await expect(counts("Music")).toHaveText(["No limit", "0", "1", "0", "0"]);
    await expect(counts("Aeromodelling")).toHaveText(["No limit", "0", "0", "1", "1"]);
    await asked.getByText(/^Not answered · \d+$/).click();
    await expect(asked.getByRole("definition").filter({ hasText: "Rohan Test" })).toBeVisible();
    await expect(asked.getByRole("definition").filter({ hasText: "Aarav Test" })).toHaveCount(0);
    // Families may still change their minds, so nobody gets a place before the last day is over.
    await expect(asked.getByRole("link", { name: "Give places" })).toHaveCount(0);
    await anita.goto(`${SCHOOL}/admin/clubs/choices/places`);
    await expect(anita.getByText(/^Families choose until the end of .* The places can be given from the next day\.$/)).toBeVisible();
    await expect(anita.getByRole("button", { name: "Give places" })).toHaveCount(0);
    await anita.getByRole("link", { name: "← Club choices" }).click();
    await asked.getByRole("button", { name: "Stop asking" }).click();
    await expect(asked.getByText("Stop asking? Families can no longer choose, and the choices made so far can't be used after this. Every child stays in the clubs they are in. To give places by choice, you would ask every family again.")).toBeVisible();
    await asked.getByRole("button", { name: "Stop asking" }).click();
    await expect(anita.getByText("Families are no longer asked.")).toBeVisible();
    await expect(anita.getByRole("heading", { level: 2, name: "Ask families" })).toBeVisible();
  });

  await step("Finish: Aarav is still in Aeromodelling, and in no club his family only chose", async () => {
    await anita.goto(`${SCHOOL}/admin/clubs`);
    await expect(card("Aeromodelling")).toContainText("1 child");
    await expect(card("Robotics")).toContainText("No children yet");
    await expect(card("Music")).toContainText("No children yet");
  });
});

test("44. The houses' points: Anita gives Shivalik 20 for the quiz and takes 5 off Aravali in one save, and takes back 100 given by mistake; Sunita, in charge of Shivalik, and Pooja, whose son Aarav is in it, read that house's points and nothing of Aravali's; and Priya, the principal, finds every house's total on her Home", async ({ cast }) => {
  walks("/[school]", "/[school]/admin/clubs", "/[school]/admin/clubs/houses", "/[school]/admin/clubs/points", "/[school]/clubs/[studentGroupId]", "/parent");

  const anita = await cast.as("anita");
  const section = (name: string) => anita.getByRole("region", { name, exact: true });
  const card = (name: string) => anita.getByRole("article", { name });

  await step("Step 1: Anita makes the houses Aravali and Shivalik, puts Sunita in charge of Shivalik and Aarav of 4-A in it", async () => {
    await anita.goto(`${SCHOOL}/admin/clubs`);
    for (const name of ["Aravali", "Shivalik"]) {
      await section("Houses").getByRole("button", { name: "Add house" }).click();
      await section("Houses").getByRole("textbox", { name: "Name" }).fill(name);
      await section("Houses").getByRole("button", { name: "Add house" }).click();
      await expect(section("Houses").getByText(`${name} added.`)).toBeVisible();
    }
    await card("Shivalik").getByRole("button", { name: "Put someone in charge of Shivalik" }).click();
    await card("Shivalik").getByRole("combobox", { name: "Person" }).selectOption({ label: PEOPLE.sunita.name });
    await card("Shivalik").getByRole("button", { name: "Save" }).click();
    await expect(card("Shivalik").getByText(`${PEOPLE.sunita.name} is in charge of Shivalik.`)).toBeVisible();

    await section("Houses").getByRole("link", { name: "Give houses" }).click();
    await anita.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: /^4-A/ }).click();
    await expect(anita.getByRole("heading", { level: 2, name: "4-A" })).toBeVisible();
    await anita.getByRole("group", { name: "Aarav Test" }).getByRole("radio", { name: "Shivalik", exact: true }).check();
    await anita.getByRole("button", { name: "Save" }).click();
    await expect(anita.getByText("4-A saved: 1 child changed.")).toBeVisible();
  });

  const total = (house: string) => anita.getByRole("region", { name: /^Points in / }).getByRole("term").filter({ hasText: house }).locator("xpath=following-sibling::dd[1]");
  const box = (name: string) => anita.getByRole("region", { name: "Add points" }).getByRole("textbox", { name, exact: true });
  const given = anita.getByRole("region", { name: "Points given" });

  await step("Step 2: she opens House points and gives Shivalik 20 for the quiz and takes 5 off Aravali, in one save", async () => {
    await anita.goto(`${SCHOOL}/admin/clubs`);
    await section("Houses").getByRole("link", { name: "House points" }).click();
    await expect(anita.getByRole("heading", { level: 1, name: "House points" })).toBeVisible();
    await expect(total("Shivalik")).toHaveText("0");
    await box("Shivalik").fill("20");
    await box("Aravali").fill("five");
    await anita.getByRole("textbox", { name: /^What for/ }).fill("Inter-house quiz");
    await anita.getByRole("button", { name: "Save" }).click();
    // A box that holds no number is said beside it, and nothing is kept.
    await expect(box("Aravali")).toHaveAccessibleDescription(/^A whole number up to 1000/);
    await expect(total("Shivalik")).toHaveText("0");
    await box("Aravali").fill("-5");
    await anita.getByRole("button", { name: "Save" }).click();
    await expect(anita.getByText("Saved: Aravali −5 and Shivalik +20.")).toBeVisible();
    await expect(total("Shivalik")).toHaveText("20");
    await expect(total("Aravali")).toHaveText("−5");
    await expect(given.getByRole("listitem")).toHaveCount(2);
  });

  await step("Step 3: 100 typed for Shivalik by mistake, and saved twice because the first answer never came, counts once; taken back after being asked, it no longer counts and stays in the list", async () => {
    // The school's internet drops: Rahat keeps the points, and its answer never reaches her.
    let lost = false;
    const drop = async (route: Route) => {
      if (lost || route.request().method() !== "POST") return route.fallback();
      lost = true;
      await route.fetch();
      await route.abort();
    };
    await anita.route("**/admin/clubs/points", drop);
    await box("Shivalik").fill("100");
    await anita.getByRole("button", { name: "Save" }).click();
    await expect(anita.getByText(/^Rahat didn't answer/)).toBeVisible();
    await anita.getByRole("button", { name: "Save" }).click();
    await expect(anita.getByText("Saved: Shivalik +100.")).toBeVisible();
    await anita.unroute("**/admin/clubs/points", drop);
    await expect(total("Shivalik")).toHaveText("120");
    await given.getByRole("button", { name: /^Take back Shivalik \+100 of / }).click();
    await expect(given.getByText("Take back Shivalik +100? It no longer counts. It stays in this list, marked as taken back.")).toBeVisible();
    await given.getByRole("button", { name: "Take back", exact: true }).click();
    await expect(given.getByText("Shivalik +100 taken back.")).toBeVisible();
    await expect(total("Shivalik")).toHaveText("20");
    await expect(given.getByRole("listitem").filter({ hasText: "+100" })).toContainText("Taken back on");
  });

  await step("Step 4: Sunita, in charge of Shivalik, reads its 20 points on its page, and no points at all on Aravali's", async () => {
    await anita.goto(`${SCHOOL}/admin/clubs`);
    const aravali = await card("Aravali").getByRole("link", { name: "Children of Aravali" }).getAttribute("href");
    const sunita = await cast.as("sunita");
    await sunita.goto(SCHOOL);
    await sunita.getByRole("link", { name: "Shivalik" }).click();
    await expect(sunita.getByText("Points this year: 20")).toBeVisible();
    await expect(sunita.getByRole("link", { name: "House points" })).toHaveCount(0);
    await sunita.goto(aravali!);
    await expect(sunita.getByRole("heading", { level: 1, name: "Aravali" })).toBeVisible();
    await expect(sunita.getByRole("main")).not.toContainText("Points");
  });

  await step("Step 5: Pooja reads on Aarav's side the 20 points of his house, Shivalik, and nothing of Aravali", async () => {
    const pooja = await cast.as("pooja");
    await pooja.goto("/parent");
    const groups = pooja.getByRole("region", { name: "House, clubs and teams" });
    await expect(groups.getByRole("article", { name: "Shivalik" })).toContainText("Points this year: 20");
    await expect(pooja.getByRole("main")).not.toContainText("Aravali");
  });

  await step("Finish: Priya, the principal, finds both houses' points on her Home by name, Aravali before Shivalik though it has fewer, opens Aravali, and has nothing to change", async () => {
    const priya = await cast.as("priya");
    await priya.goto(SCHOOL);
    const tile = priya.getByRole("region", { name: "Your school at a glance" }).getByRole("listitem").filter({ hasText: "House points" });
    // The school's other houses, if it has any by now, stand there at 0.
    await expect(tile.getByRole("listitem").filter({ hasText: /Aravali|Shivalik/ })).toHaveText([/Aravali\s*−5$/, /Shivalik\s*20$/]);
    await tile.getByRole("link", { name: "Aravali" }).click();
    await expect(priya.getByRole("heading", { level: 1, name: "Aravali" })).toBeVisible();
    await expect(priya.getByText("Points this year: −5")).toBeVisible();
    await expect(priya.getByRole("link", { name: "House points" })).toHaveCount(0);
  });
});
