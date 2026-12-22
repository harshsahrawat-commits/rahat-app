/**
 * What a SaveForm (SaveForm.tsx) does once its form is sent: run the save,
 * then open the address the save answers with as a full page load. Kept apart
 * from the component so it can be tested without a browser.
 *
 * Why a full load: in Next.js 15.5 a long page can stay unredrawn after a save
 * that sends the browser back to it (#252, vercel/next.js#98303); #1505's
 * browser walk saw the fee plan keep its old content until a reload. A full
 * load always shows the saved page. Go back to plain forms with the move to
 * Next.js 16 (#252).
 */

/** When the save's request never came back: it may or may not have been kept. */
export const NO_ANSWER = "Rahat didn't answer. Reload the page to see whether that was kept, then try again.";

/**
 * Runs `save` with the form's fields and opens the address it answers with.
 * Answers the words to show beside the form when the save never came back,
 * or null once the page is opening.
 */
export async function saveThenOpen(
  save: (form: FormData) => Promise<string>,
  form: FormData,
  open: (address: string) => void,
): Promise<string | null> {
  let address: string;
  try {
    address = await save(form);
  } catch {
    return NO_ANSWER;
  }
  open(address);
  return null;
}
