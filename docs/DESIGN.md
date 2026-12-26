---
purpose: How Rahat looks, reads and behaves on one page, and the principles behind it
read_when: Before building or changing a screen, a page or a message
kind: living
verified: 2026-12-26 at 27476cc0
---
# Design principles: Rahat

One page. The full design system, with every size and shade, is [How Rahat's screens look](product-look.md); where the two differ, that file wins.

## The feel

Calm, readable and plain, for school staff and parents who are mostly 35 to 45 or older, on a laptop or a desktop. A screen explains itself through clear words, familiar icons and small, quick reactions, not through instructions (7 October 2026).

## Principles

1. **When beauty and reading pull apart, we choose reading.** Nothing a person needs is smaller than 15px, the product is light only, and no texture sits behind text ([product look](product-look.md), "What is decided").
2. **When colour could say it alone, a word says it too.** A child marked Absent reads "Absent", and an urgent notice carries the word "Urgent" beside its dot. Deep red is only for what is urgent or needs fixing ([product look](product-look.md), "What is decided").
3. **When a short label and a clear one pull apart, the clear one wins, in two words at most.** "Decline & email" keeps the word that says an email goes out (8 December 2026; `CLAUDE.md`, "Working with the owner").
4. **When fast and safe pull apart on a delete, we ask first.** Every delete opens one box that names what will go (22 December 2026; `components/app/ConfirmDelete.tsx`).
5. **When something goes wrong, the words stay calm and hopeful, and say what to do next.** "Rahat is taking longer than usual. Please ask again in a minute." (5 November 2026; `lib/agent/bar-words.ts`).
6. **When a wide screen leaves room, the page uses it.** Pages run edge to edge with comfortable gutters at 1440 and 2000 px, never in a narrow centred column (`CLAUDE.md`, "Working with the owner").

## Fixed things

| What | Where it lives |
| --- | --- |
| Colours: neutrals, wine for what people act on, deep red | `app/globals.css`; a screen uses the names, never a colour written out |
| Type: Lexend on every screen, Newsreader for the wordmark and the website's headlines | `app/fonts.ts` |
| Five text sizes, spacing, corners, 44px targets, hover | [product look](product-look.md) |
| Menu down the left, the Ask Rahat box across the top | `components/app/MenuFrame.tsx`, `components/app/AskRahat.tsx` |
| Indian school words: Class, Section, attendance register, substitution | [school architecture](school-architecture.md), "The words we use" |
| Words the checks refuse on a new screen | `lib/screen-words-lint.ts`, `lib/brand-ai-lint.ts`, `lib/delete-confirm-lint.ts` |

## Never

- A dark mode, a green or yellow state, or a coloured bar along the edge of a box.
- "Cover" for a substitution, or "register" alone for the attendance register when writing to the owner.
- A label that describes Rahat as an AI, an assistant or an agent.
- A number, a claim or a feature on screen that Rahat does not have.

## Read more

- [How Rahat's screens look](product-look.md), and "What is not built yet" at its end.
- [The public website](marketing-website.md), which has its own rules for phones, motion and the paper texture.
- [User journeys](user-journeys.md): how people really move through the screens.

## Still open

- Phones: the design of the phone apps waits until the web app is finished.
