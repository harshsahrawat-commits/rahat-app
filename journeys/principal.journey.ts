// User journeys the principal starts (docs/user-journeys.md, journey 9): a
// document the school issues can be checked by anyone who holds the paper,
// on the public "Check a school document" page. What each expects comes from
// decisions already recorded (docs/documents.md, "The check page"), never from
// what the code happens to do.
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { testLimit } from "../lib/test-time";
import { SCHOOL, expect, step, test, today, walks } from "./kit";

/** The check code printed along the bottom of an issued PDF ("K7P2-9QXM-4DHT"), read from the file's own text. */
async function checkCodeIn(pdf: Buffer): Promise<string> {
  // pdfjs-dist comes with react-pdf, which Rahat uses to show PDFs; its build for Node reads a file's words.
  // It is found from react-pdf's own place, so it keeps loading wherever npm puts react-pdf's copy.
  const fromReactPdf = createRequire(createRequire(import.meta.url).resolve("react-pdf"));
  const pdfjs: typeof import("pdfjs-dist/legacy/build/pdf.mjs") = await import(pathToFileURL(fromReactPdf.resolve("pdfjs-dist/legacy/build/pdf.mjs")).href);
  const { getDocument } = pdfjs;
  const file = await getDocument({ data: new Uint8Array(pdf) }).promise;
  let words = "";
  for (let n = 1; n <= file.numPages; n++) {
    const content = await (await file.getPage(n)).getTextContent();
    words += ` ${content.items.map((item) => ("str" in item ? item.str : "")).join(" ")}`;
  }
  const code = words.match(/\b[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}\b/);
  if (!code) throw new Error("The issued PDF carries no check code along its bottom.");
  return code[0];
}

test("9. An issued document can be checked by anyone: Priya issues a bonafide certificate for Aarav, and a visitor finds it genuine on the Check a school document page", async ({ cast }) => {
  walks("/[school]/admin/documents", "/[school]/workspace", "/[school]/workspace/[documentId]", "/check", "/check/[code]");
  const issuedOn = new Date(`${today()}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

  // Anita (admin) gives the school's numbers their prefix: Rahat issues nothing until it is set, and the sample school has none.
  const anita = await cast.as("anita");
  await step("Step 1: Anita sets the prefix of the school's document numbers to DEV", async () => {
    await anita.goto(`${SCHOOL}/admin/documents`);
    // The letterhead, font and prefix are one form, saved by its own Save (the page has another Save button).
    const look = anita.locator("form").filter({ has: anita.getByRole("textbox", { name: /^Prefix/ }) });
    await look.getByRole("textbox", { name: /^Prefix/ }).fill("DEV");
    await look.getByRole("button", { name: "Save", exact: true }).click();
    await expect(anita.getByText("Saved. Documents show it the next time they are opened.")).toBeVisible();
  });

  // Priya (principal; issues certificates) writes the certificate in her Workspace.
  const priya = await cast.as("priya");
  await step("Step 2: Priya starts a new document in her Workspace and writes the certificate", async () => {
    await priya.goto(`${SCHOOL}/workspace`);
    await priya.getByRole("button", { name: "New document" }).click();
    const page = priya.getByRole("textbox", { name: "Untitled document" });
    await page.click();
    await page.pressSequentially("This is to certify that Aarav Test is a bonafide student of Class IV, Section A, of Dev School.");
    await expect(priya.getByRole("status").filter({ hasText: /^Saved at / })).toBeVisible();
  });

  await step("Step 3: Priya issues it as a certificate about Aarav, shown to his family", async () => {
    await priya.getByRole("button", { name: "Issue", exact: true }).first().click();
    const panel = priya.getByRole("complementary", { name: "Issue this document" });
    await panel.getByRole("combobox", { name: "Kind" }).selectOption({ label: "Certificate" });
    await panel.getByRole("searchbox", { name: "Child" }).fill("Aarav");
    await panel.getByRole("button", { name: /^Aarav Test/ }).click();
    await panel.getByRole("textbox", { name: "Title" }).fill("Bonafide certificate");
    await panel.getByRole("button", { name: "Issue", exact: true }).click();
    await panel.getByRole("button", { name: "Issue", exact: true }).click();
    // Issuing prints the PDF once with Chromium on the server, which starts for the first print (up to 25 seconds, lib/documents/print/pdf.ts).
    const issued = priya.getByText(new RegExp(`^Issued as DEV/CT/\\S+ on ${issuedOn}`));
    await expect(issued.or(panel.getByRole("alert"))).toBeVisible({ timeout: testLimit(60_000) });
    if (!(await issued.isVisible())) throw new Error(`Issue said: ${await panel.getByRole("alert").innerText()}`);
  });

  let code = "";
  await step("Step 4: Priya downloads the PDF, which carries its check code along the bottom", async () => {
    const link = priya.getByRole("link", { name: "Download PDF" }).first();
    const answer = await priya.request.get((await link.getAttribute("href")) ?? "");
    expect(answer.ok()).toBe(true);
    expect(answer.headers()["content-type"]).toContain("application/pdf");
    code = await checkCodeIn(await answer.body());
  });

  // Anyone holding the paper, signed in or not: a visitor types the code.
  const visitor = await cast.visitor();
  await step("Finish: a visitor types the code on Check a school document and reads that it is genuine, issued by Dev School today", async () => {
    await visitor.goto("/check");
    await visitor.getByRole("textbox", { name: /^Code/ }).fill(code);
    await visitor.getByRole("button", { name: "Check", exact: true }).click();
    const verdict = visitor.getByRole("region", { name: "Genuine and valid" });
    await expect(verdict).toBeVisible();
    await expect(verdict).toContainText("Dev School");
    await expect(verdict).toContainText(issuedOn);
    await expect(visitor.locator("body")).not.toContainText("Aarav");
  });
});
