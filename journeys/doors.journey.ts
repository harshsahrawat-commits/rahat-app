// The safety journey (docs/user-journeys.md, journey 14): people who should
// not get in try the addresses of pages that are not theirs, and see nothing
// of them. Rahat's database already refuses them (the tenant-isolation suite);
// this walks the same doors in a real browser, the way a person would try.
import { SCHOOL, expect, step, test, walks } from "./kit";

/** Diya (child in 4-A), whose parent Pooja is not (supabase/seed.sql). */
const DIYA = "de000000-0000-4000-8000-0000000000d2";

test("14. The doors stay shut: Omar from another school, Pooja on another child's page and a visitor who is not signed in see nothing that is not theirs", async ({ cast }) => {
  walks("/[school]/students", "/parent/children/[studentId]", "/[school]", "/sign-in");

  // Omar (principal at Other School) types Dev School's Students address.
  const omar = await cast.as("omar");
  await step("Step 1: Omar is told Dev School's pages are not for him, and sees none of its children", async () => {
    await omar.goto(`${SCHOOL}/students`);
    // The honest refusal (#228) first, so the checks below read the finished page.
    await expect(omar.getByRole("heading", { level: 1, name: "This page belongs to a school you don't work at." })).toBeVisible();
    await expect(omar.getByRole("main")).not.toContainText("Aarav Test");
    await expect(omar.getByRole("main")).not.toContainText("Diya Test");
  });

  // Pooja (parent; mother of Aarav in 4-A) types the address of Diya's page.
  const pooja = await cast.as("pooja");
  await step("Step 2: Pooja sees nothing of Diya, a child who is not hers", async () => {
    await pooja.goto(`/parent/children/${DIYA}`);
    // The child's page loads in the browser: wait for its answer before checking what it holds.
    await expect(pooja.getByText("That child isn't on your list.")).toBeVisible();
    await expect(pooja.getByRole("main")).not.toContainText("Diya Test");
  });

  // A visitor who is not signed in types Dev School's home address.
  const visitor = await cast.visitor();
  await step("Finish: the visitor is sent to sign in and sees nothing of Dev School", async () => {
    await visitor.goto(SCHOOL);
    await expect(visitor).toHaveURL(/\/sign-in/);
    await expect(visitor.locator("body")).not.toContainText("Aarav Test");
  });
});
