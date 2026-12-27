// The user journey of the Library (docs/user-journeys.md, journey 27): a copy
// from the school's own sheet goes to a child and comes back, and the family
// and the Class teacher see it while it is out, and what a lost one costs.
// What it expects comes from the owner's decisions of 22 and 26 December 2026
// (docs/library.md), never from what the code happens to do.
import { SCHOOL, expect, step, test, today, walks } from "./kit";

/** Two months ago: past the sample school's 14 days for a child, whatever holidays fall between. */
const inDays = (days: number) => new Date(Date.parse(`${today()}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

test("27. A library book from the school's sheet to the child and back: Anita sets the late fee, uploads a sheet with two copies and gives both to Aarav, Pooja is told of each and of a new return date, and sees when they are due and which one is late, Tarun sees them on Aarav's page, Anita takes one back and marks the other lost, Pooja sees its MRP to pay until it is found, and Tarun cannot open Library", async ({ cast }) => {
  walks("/[school]/library", "/[school]/library/rules", "/[school]/library/books", "/parent/children/[studentId]", "/parent/library", "/[school]/students/[studentId]");
  // Each run uploads a title and numbers of its own, so the copies are this run's.
  const run = String(Date.now());
  const TITLE = `Swami and Friends ${run}`;
  const [now, old] = [`J27-${run}-1`, `J27-${run}-2`];

  // Anita (admin): she keeps the library, as nobody is in the sample school's Library department.
  const anita = await cast.as("anita");
  await step("Step 1: Anita sets the school's own late fee on Loan rules, ₹10 a day and at most ₹100", async () => {
    await anita.goto(`${SCHOOL}/library/rules`);
    await anita.getByLabel("Charged").selectOption({ label: "Each day" });
    await anita.getByLabel("Amount").fill("10");
    await anita.getByLabel("At most").fill("100");
    await anita.getByRole("button", { name: "Save", exact: true }).click();
    await expect(anita.getByRole("status")).toContainText("The loan rules are saved.");
  });

  await step("Step 2: Anita uploads the library's sheet on Books, with two copies of one title and its MRP, ₹199", async () => {
    await anita.goto(`${SCHOOL}/library/books`);
    const upload = anita.locator("details").filter({ hasText: "Upload sheet" });
    await upload.locator("summary").click();
    const sheet = ["Acc. No.,Name of the Book,Author,MRP", `${now},${TITLE},R. K. Narayan,199`, `${old},${TITLE},R. K. Narayan,199`].join("\n");
    await upload.getByLabel("Sheet", { exact: true }).setInputFiles({ name: "library.csv", mimeType: "text/csv", buffer: Buffer.from(sheet) });
    await upload.getByRole("button", { name: "Check" }).click();
    await expect(upload.getByText("2 copies to add.")).toBeVisible();
    await upload.getByRole("button", { name: "Save" }).click();
    await expect(upload.getByRole("status")).toContainText("2 copies added");
  });

  const findAarav = async () => {
    await anita.goto(`${SCHOOL}/library`);
    await anita.getByRole("searchbox", { name: "Find" }).fill("Aarav");
    await anita.getByRole("searchbox", { name: "Find" }).press("Enter");
  };
  /** Finds Aarav first, then gives him the copy by its number; the return date Rahat says. */
  const give = async (number: string, day?: string): Promise<string> => {
    await findAarav();
    const card = anita.getByRole("region", { name: "Aarav Test" });
    await card.getByLabel("Number", { exact: true }).fill(number);
    if (day) await card.getByLabel("Given on").fill(day);
    await card.getByRole("button", { name: "Give", exact: true }).click();
    const said = anita.getByRole("status").filter({ hasText: `${TITLE} is given to Aarav Test, until ` });
    await expect(said).toBeVisible();
    return (await said.innerText()).replace(/^.*, until (.+)\.$/, "$1");
  };
  await step("Step 3: Anita takes a photo of the book, and is told to type its title when Rahat can't read photos", async () => {
    await findAarav();
    await anita.getByRole("region", { name: "Aarav Test" }).getByRole("button", { name: "Photo", exact: true }).click();
    const box = anita.getByRole("dialog", { name: "Photo of the book" });
    // The test stack has no camera and no model key, so any picture is chosen, and none can be read.
    await expect(box).toContainText("choose a photo");
    await box.getByLabel("Choose photo").setInputFiles({ name: "book.png", mimeType: "image/png", buffer: await anita.screenshot() });
    await expect(box.getByRole("alert")).toHaveText("Rahat can't read photos at the moment. Type the title.");
    await box.getByRole("button", { name: "Close" }).click();
    await expect(box).toBeHidden();
  });

  let dueNow = "";
  let dueOld = "";
  await step("Step 4: Anita looks Aarav up, gives him one copy today, and writes down one given 60 days ago", async () => {
    dueNow = await give(now);
    dueOld = await give(old, inDays(-60));
    expect(dueOld).not.toBe(dueNow);
  });

  // Pooja (parent; mother of Aarav in 4-A).
  const pooja = await cast.as("pooja");
  const books = pooja.getByRole("region", { name: "Aarav Test" }).getByRole("listitem");
  await step("Step 5: Pooja reads on her Home that Aarav borrowed a book, by when to return it and the late fee, and that the older one is late", async () => {
    await pooja.goto("/parent");
    // With one child, her Home opens on Aarav's own page.
    await expect(pooja.getByRole("heading", { level: 1, name: "Aarav Test" })).toBeVisible();
    const lines = pooja.getByRole("region", { name: "For your information" }).getByRole("listitem").filter({ hasText: TITLE });
    await expect(lines.filter({ hasText: "Aarav Test borrowed" })).toContainText(`Return it by ${dueNow}. After that the late fee is ₹10 a day, at most ₹100.`);
    // Typed in today, so told today, however long ago it was given.
    await expect(lines.filter({ hasText: "is still out, a week late" })).toContainText(`It was due on ${dueOld}.`);
  });

  await step("Step 6: Anita renews the first book for longer, and Pooja's Home says the new return date", async () => {
    await findAarav();
    const loan = anita.getByRole("region", { name: "Aarav Test" }).getByRole("listitem").filter({ hasText: now });
    await loan.getByRole("button", { name: `Renew ${TITLE} for Aarav Test` }).click();
    await loan.getByLabel("Return date").fill(inDays(28));
    await loan.getByRole("button", { name: "Renew", exact: true }).click();
    const said = anita.getByRole("status").filter({ hasText: `${TITLE} is now due on ` });
    await expect(said).toBeVisible();
    const before = dueNow;
    dueNow = (await said.innerText()).replace(/^.*is now due on (.+)\.$/, "$1");
    expect(dueNow).not.toBe(before);
    await pooja.reload();
    const lines = pooja.getByRole("region", { name: "For your information" }).getByRole("listitem").filter({ hasText: TITLE });
    await expect(lines.filter({ hasText: `Return it by ${dueNow}.` })).toHaveCount(1);
    await expect(lines.filter({ hasText: `Return it by ${before}.` })).toHaveCount(0);
  });

  await step("Step 7: Pooja opens Library in her menu and sees both books, and that the older one is late", async () => {
    await pooja.getByRole("link", { name: "Library", exact: true }).click();
    await expect(pooja.getByRole("heading", { level: 1, name: "Library" })).toBeVisible();
    await expect(books.filter({ hasText: `Copy ${now}` })).toContainText(`Due ${dueNow}`);
    await expect(books.filter({ hasText: `Copy ${now}` })).toContainText("Late fee: ₹10 a day, at most ₹100");
    await expect(books.filter({ hasText: `Copy ${now}` })).not.toContainText(/days? late/);
    await expect(books.filter({ hasText: `Copy ${old}` })).toContainText(`Due ${dueOld}`);
    await expect(books.filter({ hasText: `Copy ${old}` })).toContainText(/\d+ days late/);
  });

  // Tarun (teacher; Class teacher of 4-A).
  const tarun = await cast.as("tarun");
  await step("Step 8: Tarun sees the same two books on Aarav's page, and no money, which is between the family and the library", async () => {
    await tarun.goto(`${SCHOOL}/students`);
    const find = tarun.getByRole("search").filter({ has: tarun.getByRole("searchbox", { name: "Find child" }) });
    await find.getByRole("searchbox", { name: "Find child" }).fill("Aarav");
    await find.getByRole("button", { name: "Find", exact: true }).click();
    await tarun.getByRole("link", { name: "Open Aarav Test's record" }).click();
    const onPage = tarun.getByRole("region", { name: "Library books" }).getByRole("listitem");
    await expect(onPage.filter({ hasText: now })).toContainText(dueNow);
    await expect(onPage.filter({ hasText: old })).toContainText(/\d+ days late/);
    await expect(tarun.getByRole("region", { name: "Library books" })).not.toContainText(/₹|fee/i);
  });

  const back = async () => {
    await pooja.reload();
    await expect(pooja.getByRole("region", { name: "Aarav Test" })).toBeVisible();
    await expect(pooja.getByText("One moment.")).toHaveCount(0);
  };
  await step("Step 9: Anita takes one back and marks the other lost, and Pooja sees no book out but the lost one's MRP, ₹199, to pay with the school fees", async () => {
    await anita.goto(`${SCHOOL}/library?find=${now}`);
    await anita.getByRole("region", { name: TITLE }).getByRole("button", { name: `Return ${TITLE} from Aarav Test` }).click();
    await expect(anita.getByRole("status").filter({ hasText: `${TITLE} is back.` })).toBeVisible();
    await findAarav();
    const card = anita.getByRole("region", { name: "Aarav Test" });
    await card.getByRole("button", { name: `More for ${TITLE}` }).click();
    // The MRP from the sheet is filled in already.
    await expect(card.getByLabel("MRP")).toHaveValue("199");
    await card.getByRole("button", { name: `Mark ${TITLE} lost` }).click();
    await expect(anita.getByRole("status").filter({ hasText: `${TITLE} is marked lost. The family pays its MRP, ₹199.` })).toBeVisible();
    await back();
    await expect(books.filter({ hasText: `Copy ${now}` })).toHaveCount(0);
    await expect(books.filter({ hasText: `Copy ${old}` })).toHaveCount(0);
    await expect(pooja.getByRole("heading", { name: "To pay" })).toBeVisible();
    await expect(books.filter({ hasText: TITLE })).toContainText(/Lost on .*, to be paid at its MRP/);
    await expect(books.filter({ hasText: TITLE })).toContainText("₹199");
    // The sample school keeps its fees in Rahat, so Fees collects it (docs/library.md, part 6).
    await expect(books.filter({ hasText: TITLE })).toContainText("Pay it with the school fees.");
  });

  await step("Step 10: the lost book turns up, Anita marks it found, and Pooja has nothing to pay for it", async () => {
    await anita.goto(`${SCHOOL}/library?find=${old}`);
    await anita.getByRole("region", { name: TITLE }).getByRole("button", { name: "Found" }).click();
    await expect(anita.getByRole("status").filter({ hasText: `${TITLE} is back on the shelf. The family no longer pays its MRP, ₹199.` })).toBeVisible();
    await back();
    await expect(books.filter({ hasText: TITLE })).toHaveCount(0);
  });

  await step("Finish: Tarun cannot open Library, as he does not keep it", async () => {
    await tarun.goto(`${SCHOOL}/library`);
    await expect(tarun.getByRole("heading", { level: 1, name: /^This page doesn.t exist\.$/ })).toBeVisible();
  });
});
