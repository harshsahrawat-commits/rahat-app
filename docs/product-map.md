---
purpose: What the product map is, where its facts come from, and how it stays true to the code
read_when: Adding, removing or changing a screen, a link between screens, or who can open a screen; or working from a change request made on the map
kind: living
verified: 2026-10-30 at 72119a8
---
# The product map

The owner plans Rahat's screens and how people move between them on an interactive map: a private page on claude.ai, separate from the app. The owner decided on 1 October 2026 that **the map shows the codebase as it is**: every screen that is wired up and working, and only that. Nothing on it comes from a plan or a document. Changes the owner makes on the map are proposals: saving them writes a change request, a prompt Claude Code or Codex builds from; once the change is in the code, the map shows it.

This file explains the part of the map that lives in this repository: its facts, and the check that keeps them true.

## The facts, in two files

Both live in `docs/product-map/`.

| File | What it holds | Written by |
| --- | --- | --- |
| `code-facts.json` | Every screen (each `app/**/page.tsx`), the layouts above it, every link, redirect and push in its code and in the files it imports, the checks that refuse a person (`notFound`, `requireAdminSchool`, `takesAttendance` …), the server actions it imports and the API routes it calls, each with its file and line | `node scripts/product-map/extract.mjs`, from the code alone |
| `screens.json` | The same screens in plain words: what each is for, what it shows, what a person can do there, where it leads, and what happens when each kind of person opens it, each claim tied to the line of code that makes it true | By hand, from reading the code |

A link written with a changing part (`/${school}/students/${id}`) becomes a route pattern (`/*/students/*`) and is matched to its screen. A link held in a variable, or one that could reach several screens, is listed as it is, and `screens.json` says where it really goes.

The people the map knows are the ones the code knows: a visitor who is not signed in, the five original kinds of staff account (`admin`, `principal`, `teacher`, `office`, `counselor`), every other kind (`custom`), a parent, and a member of staff of another school typing this school's address.

## The check

`scripts/product-map/map.test.ts` runs with `npm test` and fails when:

- `code-facts.json` is not what the extractor reads from the code now;
- a screen exists in the code and not in `screens.json`, or the other way round;
- a screen does not say what happens to every kind of person;
- a line `screens.json` quotes as evidence no longer says what it quoted;
- a link the code has, in a screen or in a shared frame such as the header, is missing from `screens.json`.

So a change that adds, removes or rewires a screen updates both files in the same pull request: run the extractor, then correct `screens.json` until the check passes.

## The screenshots

`scripts/product-map/capture.mjs` opens every screen as every kind of person on the local stack and photographs it, 1440 px wide and full length. The website's six phone screens are the exception (#346): a phone is shown them at the website's own addresses, and opened at their own `/marketing/phone` address they send the visitor on, so each is opened at the address it belongs to (`/trust` for `/marketing/phone/trust`), 360 by 800 at two pixels to a point, in a phone browser that carries the person's sign-in. Its picture is taken in a window as tall as the page, so the bar of pages fixed to the foot of a phone's screen is drawn at the end of the page, where a person sees it, and not 800 down over the words. `openingOf` makes that choice with `websiteAddressOf` from `lib/website-design.ts`, which the script reads directly, so it needs Node 22.18 or newer. The local seed has one sample person of each kind (`supabase/seed.sql`, its opening comment): the admin, principal, teacher, office, counsellor and Accounts accounts at Dev School, the parent, and `staff@other-school.test`, a principal at a second local school who stands for staff of another school. Each signs in through `/sign-in` with the code from Mailpit, as a person does. The ids a screen's address needs (a Class, the teacher's Section and group, the parent's child, a notice or a test when one has been sent or added) are read from the links on the screens themselves.

Every visit is recorded as what really happened, in `screens.json`'s words: the screen opened, it sent the person on (the first place it sent them), it said who the page is for (`refused`: the honest refusal of #228, such as "This page is for the school's admin.", recognised by `REFUSAL` in the script, which a test keeps equal to `lib/school/refusal.ts`), or it said "This page doesn't exist." (`not-found`, now only for an address that names nothing). The script compares that with the screen's `access` list, exits 1 when they differ, and also lists any outcome `screens.json` expects that no visit produced. A few screens are opened a second time with an address that names nothing (`not-an-id`, an id no Class, Section, child or application has, a child of the school who is not the parent's), because `access` says what happens then too.

The script drives the Google Chrome installed on the computer through `playwright-core`, which is not one of Rahat's dependencies: it is installed in a folder outside the repository, named in `PLAYWRIGHT_CORE_DIR`. The screenshots and `results.json` are written outside the repository too (by default `~/rahat-map-screenshots/<date>`), because they change with every run and the page is where they are shown. The commands are at the top of the script. Run it on a production build (`npm run build && npm start`) after `supabase db reset`; it refuses any address that is not this computer.

`scripts/product-map/capture.test.ts` checks, in `npm test`, the part that needs no browser: matching an address to its screen, reading a visit's outcome, and opening each phone screen at the address the middleware shows it at, in a window Next.js reads as a phone.

## The page

The interactive page is a private claude.ai page that only the owner sees; its address is kept with the owner. It is made for the owner's iPad: one large sheet on which one finger moves around, two fingers zoom, and any screen can be dragged to a new place. A part's title (Public website, Staff and the rest) is a handle that moves all its screens and the notes inside it at once, and the Select tool picks any group of screens to move together. Tidy lines the screens of each part shown up in the order people move through them: the screen the part is entered by (the one most often reached from outside it by a link on a page or a redirect) on the left, each screen one step further on to its right, level with the screens that lead to it, with room between for arrows and labels. Each part keeps its top-left corner, a part that would then overlap another moves down, and Undo puts the owner's layout back. The website and getting in sit on the left; three lanes (parents, staff, school set-up) run to the right. Each screen shows its screenshot, and labelled arrows show how a person gets from one screen to the next. Each arrow has its own point on a screen's border, spread along the side in the order of where the other end lies, so arrows do not meet in one spot. An arrow never runs under a screen or a note, and two arrows never run side by side closer than 32 units, about nine line widths (the owner's choice of a minimum gap, 3 October 2026): each arrow is laid on a grid that wide, straight or at 45 degrees with rounded bends, keeping a margin from screens and notes and taking the next lane over where another arrow already runs. Arrows may still cross. Its points on a screen's border sit on that grid too, so arrows leave a screen straight. Each label sits along its arrow where it covers no screen and no other label, the middle first. A link written in a file that three or more screens share (a header, a side menu, the website's menu and footer) is drawn only while its screen is selected, so the sheet is not buried in arrows. The owner can see the map as any one kind of person, open a screen to see what it shows, where it leads, what reaches it and who can open it, and read the gaps still open (issue #202). A part can be shown alone (Parts on the toolbar, or a part's title and then "Show only"): the other parts' screens, notes and arrows are hidden, and an arrow to or from one of them ends at a name tag, one per screen it joins, naming that screen and its part; tapping the tag shows that screen in its own part.

The owner also proposes changes on it: a new screen, a change to one, a screen to remove, a new arrow, an arrow renamed or removed, a change across several screens, and notes. Proposals are drawn in yellow, dashed, until they are built. Save turns every proposal not yet sent into one change request: a build prompt that says what the owner wants, screen by screen, what each screen does today, and how to build it. The owner copies the prompt into Claude Code or Codex, or asks Claude Code to build the change request on the map.

What the owner does on the page lives in the page's own store, not in this repository: `layout/positions` (where screens have been moved), `layout/before-tidy` (the layout as it was before the last Tidy, so it can be put back on request), `changes` (each proposal, with `status` draft, requested or built), `notes`, and `requests` (each change request and its prompt). Claude Code reads and writes them with its ArtifactData tool, and marks a request and its changes `built` once everything in it is merged. A screen new to the map stands in the column on the left until it is moved, so when a rebuild brings new screens Claude Code adds their places to `layout/positions` beside the screens they belong with (the six phone screens above their laptop twins, 23 October 2026), and leaves every place the owner set as it is.

`scripts/product-map/page/build.mjs` builds the page from the two files above and a screenshot run: it puts the map's data into `template.html` and makes one small picture per distinct screenshot, in a folder outside the repository. Claude Code publishes that folder with its Artifact tool; Codex can build it but cannot publish it. The page is rebuilt and republished after a change to the screens. The gaps it shows are written in `build.mjs` and are updated there when one is fixed.
