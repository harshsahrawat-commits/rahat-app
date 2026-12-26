---
purpose: Who Rahat is for and the principles that settle a product choice
read_when: Before planning or changing what Rahat does
kind: living
verified: 2026-12-26 at 27476cc0
---
# Product principles: Rahat

One page. Every line is something the owner already decided, with where it is written; the long documents under "Read more" win where they say more.

## Who it is for

- **Teachers and Class teachers,** who take the attendance register, enter marks, write remarks and ask for a substitution. Most staff and parents are 35 to 45 or older, and many distrust new technology ([the Rahat bar](rahat-bar.md), section 1).
- **The principal, the admin and the office,** who set the school up, decide leave, issue documents and see the school at a glance.
- **Parents,** who follow their own children and keep their child's details right.

## What it must do well

Run an Indian school's everyday work in one place, with Rahat ready to find, count and draft for each person, from what that person can already see.

## Principles

1. **When more and perfect pull apart, we choose less, done perfectly.** A tool of the Rahat bar that fails its test is cut, not shipped: one confusing moment loses a teacher's trust for good (16 October 2026; [the Rahat bar](rahat-bar.md), section 1).
2. **When quick and in-control pull apart, the person stays in control.** Rahat reads, counts and drafts by itself; a change to the school's records waits on a card until the person presses Approve ([the Rahat bar](rahat-bar.md), section 1). Some words reach parents with no tap: a teacher's note that passes Rahat's checks and a plain attendance fact go to the child's own parents ([memory](memory.md), sections 2 and 8), and an answer a teacher typed to one parent may be given again to another of the same Section or group ([communication](communication.md), "Standing answers").
3. **When one school's wish and one product pull apart, we build a setting or a module, never a copy.** There is one codebase and one database, and no code names a school (28 November 2026; [product architecture](rahat-product-architecture.md), section 1).
4. **When a complete answer and a true one pull apart, we choose the true one.** Every figure comes from a record, a failed read shows as an error and never as "nothing here", and what Rahat cannot do stays visibly "not done yet" ([the Rahat bar](rahat-bar.md), section 1; [product architecture](rahat-product-architecture.md), section 1; `lib/supabase/read-guard.ts`).
5. **When insight and people's dignity pull apart, we do not watch the staff.** Nobody follows a colleague's work item by item (3 November 2026; [the Rahat bar](rahat-bar.md), section 1).
6. **When writing for a teacher and helping a teacher pull apart, the words stay the teacher's.** No AI writes a remark about a child; Rahat may only tidy its grammar and language (5 December 2026; [product architecture](rahat-product-architecture.md), section 7).
7. **When a board's rule and a school's practice differ, Rahat tells the school and never forces it** (5 December 2026; [product architecture](rahat-product-architecture.md), section 2).

## What it is not

- Not software built separately for each school: onboarding sets a school up, it does not write it code.
- Not a phone product yet: the web app on laptops and desktops comes first, phone apps follow (`CLAUDE.md`, "Working with the owner").
- Not called an assistant, an agent or an AI on screen: it is "Rahat" ([the Rahat bar](rahat-bar.md), section 2).

## Read more

- [Product architecture](rahat-product-architecture.md): one product, many schools, and where each kind of school difference goes.
- [School architecture](school-architecture.md): how a school is modelled, and the words we use.
- [The Rahat bar](rahat-bar.md): what Rahat does, proposes and never does.
- [Build plan](build-plan.md) and [hand-over](hand-over.md): what is built and what comes next.

## Still open

- What a school pays per student is not chosen; that it is per student per year is ([product architecture](rahat-product-architecture.md), section 1).
