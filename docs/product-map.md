---
purpose: What the product map is, where its facts come from, and how it stays true to the code
read_when: Adding, removing or changing a screen, a link between screens, or who can open a screen; or working from a change request made on the map
kind: living
verified: 2026-10-01 at 14bf492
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

## The page

The interactive page is drawn from these two files and from screenshots of each screen taken on the local stack, signed in as each sample person. The page is republished after the code changes; its address is kept with the owner. The page itself is not in this repository.
