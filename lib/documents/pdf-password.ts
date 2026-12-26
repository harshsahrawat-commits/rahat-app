/**
 * What happens when the PDF on a page is locked with a password. The browser
 * asks for it; whoever does not have it presses Cancel and is told so once.
 * The PDF viewer's own way asks again after every Cancel, for ever, so the
 * page behind it, Make document included, could never be reached.
 */
export function askForPassword(
  ask: (question: string) => string | null,
  question: string,
  answers: { open: (password: string) => void; giveUp: () => void },
): void {
  const password = ask(question);
  if (password === null) answers.giveUp();
  else answers.open(password);
}
