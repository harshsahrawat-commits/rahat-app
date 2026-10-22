---
purpose: How Rahat's screens look (the design system decided on 7 October 2026), where its colours, fonts and sizes live, and the rules every screen follows
read_when: Changing colours, fonts, text sizes, spacing, corners, hover states, icons, menus or feedback on any product screen
kind: living
verified: 2026-10-23 at f745e39
---
# How Rahat's screens look

**Decided by the owner on 7 October 2026**, one question at a time, against Nielsen Norman Group's usability research, WCAG 2.2 and the design systems of Figma, Material Design, Apple, IBM Carbon, GOV.UK and Atlassian. It replaces "A touch of paper" (version A, 1 October 2026). The people using Rahat are school staff and parents, mostly 35 to 45 and older, on laptops and desktops, so readability and simplicity come first: a screen should explain itself through clear words, familiar icons and small, quick reactions, not instructions.

The owner keeps a visual version of these rules, with live previews of each component, on a private claude.ai page (the "Rahat" design system). This file is the version agents build from; the two say the same.

## What is decided

- **Light only.** No dark mode and no switch for one, in the product or on the website. The owner's reasoning: build first, then make it beautiful, and most users over 35 are not comfortable with dark mode.
- **No paper texture in the product.** Product screens use the plain paper colour; texture behind text makes letters harder to read. The texture stays on the website and in slides.
- **No paper texture on printed school documents either** (the owner, 21 October 2026): a report card, certificate or circular Rahat prints is plain, because texture wastes toner and lowers contrast. Planned with capability 5, not built: a document's page uses the school's chosen document font, and the editor's toolbar and the rest of the screen stay in Lexend ([documents plan](documents-plan.md)).
- **Two typefaces, on Rahat's own screens and the website.** Lexend for everything on Rahat's screens, page titles included, and for the website's body text, menus and buttons. Newsreader for the Rahat wordmark and the website's headlines and large figures. There is no third typeface on them: references such as ADM-3f9a-c210 are Lexend with tabular figures. The documents schools write in Rahat are not screens: their pages use the school's chosen document font (the line above; the owner, 21 October 2026).
- **Five text sizes**, each 1.2 times the one below: 32 (page title), 26 (section), 22 (sub-heading), 18 (body), 15 (small). Nothing a person needs is smaller than 15px. The wordmark is 24.
- **Three colour families**, in shades: neutrals, wine for what people act on, and deep red only when something needs fixing. No green, no yellow, no traffic-light colours; a state is always also a word, an icon or a fill.
- **Errors** are a solid deep red bar at the top with a white-on-red label under each field that needs fixing, each with a warning icon and plain words.
- **Success** is quiet: a tick and "Saved" beside the button that fades; a grey "Done" box only for completions that matter. **Waiting** matches its length: nothing under a second, a spinner in the button up to ten, a wine progress bar with a count beyond.
- **Icons** are Lucide at line weight 2, 20px in the page and 22px in a menu, always beside a word.
- **Soft corners**: 6 for chips and tags, 8 for buttons, fields and menu items, 12 for cards, lists and tables.
- **Hover and press are tinted, and nothing moves**: anything clickable takes ink at 6% on hover and 12% when pressed; the main button turns its darker wine and sinks a little when pressed; changes take 150 ms.
- **Comfortable spacing** on one scale: 4, 8, 12, 16, 24, 32, 48, 64. Everything clickable is at least 44px tall.
- **The menu runs down the left**, collapsible to icons by choice (names then appear on hover and keyboard focus), with a small move on each icon that fits it. The current page is raised on a deeper wine tint, bold, with a wine icon. **Never a coloured bar along the edge of a box** to mark it.

## Where it lives

- **Colours and fonts:** `app/globals.css`, in Tailwind's `@theme`. Screens use only these names, never a colour written out.
- **Fonts:** `app/fonts.ts` loads Lexend (400, 500, 600) and Newsreader (500, 600) for every route, so the website and the product share one copy. The two files are in `fonts/` at the repository root, beside their SIL Open Font License text, and Rahat serves them itself: `scripts/fonts/build-fonts.py` makes them from Google's font repository (one file per typeface with Google's "latin" and "latin-ext" characters, the rupee sign included; Newsreader fixed at optical size 16, as Google serves it; only the weights from regular up, since nothing asks for a lighter one, which on 23 October 2026 cut the two from 142 KB to 99 KB with no visible change), so a build never asks Google Fonts, whose answer used to fail at random (issue #174). `--font-heading` and `--font-body` are both Lexend, so the many screens that still say `font-heading` show Lexend; `--font-wordmark` is Newsreader.
- **The website:** `components/marketing/marketing.css` uses the same palette values under its own names (`--paper`, `--ink`, `--wine`, `--action`, `--muted`, `--rule`) and the same two typefaces (`docs/marketing-website.md`).

| Name | Value | Job |
| --- | --- | --- |
| `bg` | `#FBF1F1` | The page; the fill of fields and secondary buttons |
| `surface` | `#F4E4E4` | A sheet on the page: menus, cards, table headings |
| `border` | `#E3C7CB` | Lines that only divide (1.4 : 1) |
| `edge` | `#8F787B` | The edge of a field, button or chip (3.7 : 1) |
| `muted` | `#5C4347` | Grey text (8.1 : 1 on the page, 7.3 : 1 on a sheet) |
| `text` | `#2A1518` | Ink (15.6 : 1) |
| `primary` | `#B33A5A` | Wine: the main button, links, focus, the Absent mark (5.2 : 1 as text; white on it 5.7 : 1) |
| `primary-hover` | `#9B304D` | Hover and press of the main button; error text until the solid error labels arrive |
| `on-primary` | `#FFFFFF` | Text on wine |
| `primary-tint` | `#F2DBDF` | Something chosen in a list, with ink text |
| `current-page` | `#E6BFC6` | The current page in a menu, with `shadow-current-page` (edge `current-page-edge`, `#C76D83`) |
| `error` | `#A61B1B` | Deep red, as a solid fill with white text (7.5 : 1) |

## What is not built yet

These parts of the design system arrive in later pull requests, page by page: the side menu in place of the header, the solid error bar and red field labels, the quiet "Saved" tick, the Lucide icons, the soft corners (screens still use 6px corners), the tinted hover on rows, chips and menu links, and one shared button and field (#272). Until then a screen keeps its present shapes in the new colours and type.
