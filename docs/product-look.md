---
purpose: How Rahat's screens look (the design system decided on 7 October 2026), where its colours, fonts and sizes live, and the rules every screen follows
read_when: Changing colours, fonts, text sizes, spacing, corners, hover states, icons, menus or feedback on any product screen
kind: living
verified: 2026-10-31 at b095750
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
- **Three colour families**, in shades: neutrals, wine for what people act on, and deep red only when something needs fixing or is urgent. No green, no yellow, no traffic-light colours; a state is always also a word, an icon or a fill.
- **What is waiting for a person** (the owner, 27 October 2026): an urgent item carries a small deep-red dot and the word "Urgent" and is pinned on top; an item due soon shows its date in bold wine with a clock and words ("Due today"); the rest show their date in grey. No amber. Drawn by `components/app/WaitingCard.tsx`, the same on the home page, on a parent's pages and in the bell's panel. An item that asks only to be known, such as a child marked absent today, carries "I know" in place of its filled button, and in the bell a quiet "I know" beside the row, where Clear sits. What is only for a person's information is quieter: no date in wine and no filled button, a wine-edged "New" tag on what arrived since their previous visit, an outlined button and a grey "Clear" (`components/app/InformationCard.tsx`). A quiet day keeps the heading and shows a muted tick with two words, "All clear" under "Waiting for you" and "Nothing new" under "For your information", while a screen reader hears the whole sentence (the owner, 29 October 2026; `components/app/QuietLine.tsx`).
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
| `chart-average` | `#968A8C` | The class average's line on a parent's results chart, a grey beside the child's wine line (18.2 apart in full colour vision, 10.9 in red-green colour blindness, 3 : 1 on the page) |
| `primary` | `#B33A5A` | Wine: the main button, links, focus, the Absent mark (5.2 : 1 as text; white on it 5.7 : 1) |
| `primary-hover` | `#9B304D` | Hover and press of the main button; error text until the solid error labels arrive |
| `on-primary` | `#FFFFFF` | Text on wine |
| `primary-tint` | `#F2DBDF` | Something chosen in a list, with ink text |
| `current-page` | `#E6BFC6` | The current page in a menu, with `shadow-current-page` (edge `current-page-edge`, `#C76D83`) |
| `error` | `#A61B1B` | Deep red, as a solid fill with white text (7.5 : 1) |

## The side menu

Built on 26 October 2026 (step 1 of the [build plan](build-plan.md)), as the owner decided it on 7 October 2026 and drew it on the design page, first for staff and then for parents. It replaced the header across the top of every page. Both sides share one frame, `components/app/MenuFrame.tsx` (the Rahat name, the collapse button, the name at the foot and Sign out); the staff side fills it in `components/app/SideMenu.tsx` and the parent side in `app/parent/ParentSideMenu.tsx`. The rows' look and rules are in `components/app/side-menu.ts`, and what sits inside a row in `components/app/MenuRow.tsx`.

- **What it holds, top to bottom, for staff.** The Rahat name, which leads home, with the collapse button beside it. Then the person's places, each an icon and its word: Home, Your Class for a Class teacher (everything about their Section, second because it is a big responsibility; the owner, 29 October 2026), Students, Marks for whoever keeps a group's marks or sees published results, Remarks for whoever writes remarks and is a Class teacher or teaches a group (the owner, 30 October 2026), Notices for whoever may write a notice to anyone (the admin, and by default the Principal kind, the office and teachers), School calendar for everyone (a calendar icon; the owner, 30 October 2026), Admissions for the admin and whoever admits children, School set-up for the admin. At the foot, the person's name in small grey text, My details, "Switch to parent side" for someone who is also a parent (never the admin), and Sign out, whose two choices open in a panel beside the menu, 16px clear of it. Only the places a person can use appear.
- **For parents** (the owner, 26 October 2026: the same menu). Home, then each child by full name (a backpack icon), grouped by school as the family list is, then "Notices" (#448), "School calendar" and "Welcome guide" once there is a child. At the foot, the name the school recorded for them (the address they sign in with until the parent endpoint answers, or when no name is recorded; #446), My details, "Switch to staff side" for someone who is also on a school's staff, and Sign out. The children come from the same parent endpoint the pages read, and a child the parent has just said yes to appears at once. A child's page carries no row of brothers' and sisters' names of its own: they are one row away in the menu.
- **The bell** sits at the top, beside the Rahat name, with its count in a small wine circle (the owner, 26 October 2026; `components/app/Bell.tsx`). There is no top bar. Collapsed, it sits under the expand button. Pressing it opens a panel beside the menu, 16px clear of it, as Sign out's does: what has reached its start-by day, each item opening where its work is done, how many more are not due yet, then "For your information" with its "New" tags and Clear (`components/app/InformationCard.tsx`), which never adds to the count, and "Go to your home page", where the whole list is. The count also goes before the tab's title, "(2) Rahat". A list that could not be read says so, and the bell never shows nothing waiting when Rahat does not know. Both sides have it: on the parent side it holds every child's items, read with the page's own lists so the two never disagree (`app/parent/ParentLists.tsx`), and "Go to your home page" leads to `/parent`.
- **Size.** 280px wide expanded and 76px collapsed (the drawing was 248px wide with 16px words; at Rahat's 18px the longest row, "Switch to parent side", needs 280), on the sheet colour (`surface`) with a dividing line on its right. It stays in view while the page scrolls, and it is left off a printed page.
- **Collapsing.** It opens expanded. Collapsing is each person's choice, and Rahat remembers it on that computer in the `rahat_menu` cookie, which both sides' layouts read so the page arrives with the menu as it was left. Collapsed, the menu shows only the icons; a row's name appears beside its icon after 0.3 seconds on hover and when the keyboard reaches it, stays while the pointer is on it, and Escape hides it (WCAG 1.4.13; NN/g's advice to wait 0.3 to 0.5 seconds).
- **The rows.** 44px tall, 8px corners, 18px words; a child's name too long for the row ends in an ellipsis, and the child's page carries it in full. An idle row takes ink at 6% on hover and 12% when pressed, in 150 ms. The current page is raised on the deeper wine tint (`current-page` with `shadow-current-page`), in bold, with a wine icon, and is also marked for a screen reader. A register counts as Home, where a teacher opens it.
- **The icons** are Lucide (`lucide-react`) at 22px and line weight 2. Each makes one small move when the pointer reaches its row, in about 320 ms, and turns wine: the house hops, the cap tips, the people lean in, the pen writes, the speech bubble nods, the megaphone calls out, the clipboard tilts, the gear turns, the person grows a little, the arrows slide; on the parent side the backpack swings and the guide's book tilts. The row itself never moves, and nothing moves when the computer asks for less motion.
- **School set-up** keeps its own list (its overview, then its eight areas) as the page's column beside the menu, as GitHub's settings pages do (the owner, 26 October 2026), so the main menu is the same on every page.
- **Phones** are not designed for yet: phones get their own apps once the web app is finished (`AGENTS.md`).

## What is not built yet

These parts of the design system arrive in later pull requests, page by page: the solid error bar and red field labels, the quiet "Saved" tick, the Lucide icons inside pages (the side menu has them), the soft corners (screens still use 6px corners), the tinted hover on rows, chips and links inside pages, and one shared button and field (#272). Until then a screen keeps its present shapes in the new colours and type.
