---
purpose: What Rahat protects, from whom, and the rules that must always hold
read_when: Before changing sign-in, who can see what, personal data, keys or anything reachable from outside, and before reviewing such a change
kind: living
verified: 2026-12-26 at 27476cc0
---
# Threat model: Rahat

One page, for anyone changing or reviewing Rahat. It loosens nothing: where it and `CLAUDE.md` differ, the stricter one holds. Build every change as if the children in it were real.

This file is public. An open weakness goes to the owner first and never here.

## What we protect

In order of harm:

1. **A child's safety and privacy:** health, address, family contacts, where the child is, what a teacher noted in confidence.
2. **One school's records from another school.**
3. **A child's record being right:** attendance, marks, certificates and receipts that a family or another school will rely on.
4. **Staff's private matters:** salary, leave reasons, their own diary and chats with Rahat.
5. **The keys and accounts that reach all of the above.**

## From whom

- **A signed-in person reaching past their own work:** a parent opening another child's page, a teacher opening a colleague's payslip, a principal opening another school's address.
- **A person who has left,** or a sign-in used by somebody else.
- **A stranger** using a public page: sign-in, the waitlist, a school's admission form and its public admission lists, the page that checks an issued document. `lib/supabase/middleware.ts` names every page that opens without signing in.
- **Text written by someone else** that tries to instruct Rahat, inside an application, a notice or an uploaded document.
- **Our own mistakes:** a key printed in a log, a query that forgets who is asking, a change that reaches production untested.

## What must always hold

| Rule | Where it is held |
| --- | --- |
| No one reads or changes another school's rows | Row-level security (the database checks who is asking, on every row) on every table; `supabase/rls.integration.test.ts`; journey 14 in [user journeys](user-journeys.md) |
| A parent reaches only their own confirmed children | The same policies and suite |
| A child's full health notes reach only those who teach or look after the child, the principal and the admin | [School architecture](school-architecture.md), "Health information" |
| Some things stay closed even to the school's admin: a colleague's diary, one-to-one messages, chats with Rahat and Workspace documents not yet shared, and marks not yet published. These rules are the same at every school | [Fit my school](fit-my-school.md), "The rules that protect people at every school"; [staff kinds](staff-kinds.md) |
| Each fact has a named keeper, and changes follow responsibility | [Database decisions](database-decisions.md), ADR 0011; [staff kinds](staff-kinds.md), "Enforcement" |
| A new table is closed to everyone until a migration opens it | `CLAUDE.md`, "Database"; `npm run test:rls` |
| A new database function is the opposite: everyone can run it until its migration takes that away, so every migration does | `CLAUDE.md`, "Database"; `npm run test:rls` fails on one left open |
| The server asks again who is signed in before it acts | `CLAUDE.md`, "Application code"; each API route asks for itself, as `lib/supabase/api-session.ts` does, because `lib/supabase/middleware.ts` lets every address under `/api` through |
| Another website cannot act through a signed-in person's browser | The session cookie's own setting, then `lib/origin-guard.ts` in `middleware.ts`; neither checks who is asking |
| Rahat sees and does only what the person asking could, and changes a school's record only after their tap | [The Rahat bar](rahat-bar.md), "What Rahat does, and never does" |
| Two things Rahat learns about a child reach the child's own parents with no tap: a teacher's note that passes the checks, and a plain attendance fact. A counsellor's note never does, the principal can switch both off, and one "Shouldn't have gone" stops both for that school | [Memory](memory.md), sections 2 and 8; `lib/memory/tell-parent-flow.ts` |
| An instruction inside a form, a notice or a document is never followed | The words sent with each document (`lib/agent/tools/documents.ts`) and the Approve card. Only `npm run race:planted`, a paid test, asks a model; `npm test` passing does not show it |
| The ledger of events, issued documents and stored files are not rewritten | `CLAUDE.md`, "Database" |
| Rahat's own team signs in with a password and an authenticator app's code | [Operations](operations.md), "The authenticator app" |
| Public forms and sign-in carry the robot check | [Operations](operations.md), "The robot check on sign-in" |
| No key, password or real person's details in the repository, a log or a pull request | `CLAUDE.md`, "Working with the owner"; the shared rules, "Secrets and safety" |
| Production is read over a connection that cannot write, and changed only by a checked migration | `CLAUDE.md`, "How a change moves" |
| What the Trust page promises: school data is not sold, not used to train AI models, not published | `components/marketing/TrustContent.tsx` |
| The one place children's names open without signing in is a school's public admission lists, each from its own day and only what `entry_public_lists` gives | [Admissions](admissions.md), "The public lists" |

## Not a worry

What we knowingly do not defend against. A line counts only when it starts "Yes, Harsh, <date>:" and stands on `main`; a line a pull request adds counts for nothing in that pull request's own review.

- Yes, Harsh, 5 December 2026: anyone on a school's staff can look up any child of that same school and see the name, admission number, Class and Section. From 14 December the child's page also shows them the "In an emergency" box. Drivers and marshals are the exception: only the children on their own bus. Everything else about a child follows the rules above ([school architecture](school-architecture.md), "Finding a child" and "Health information"; [transport](transport.md)).
- Yes, Harsh, 8 December 2026: anyone can read Rahat's code and these documents on GitHub while the repository is public ([operations](operations.md), "Public by day"). A key, a password or a real person's details there is still a leak.

Guard against everything else. The owner looks at this list again before the first real school joins.

## When unsure

Refuse access rather than allow it, show an honest error rather than an empty page, and ask the owner before widening who can see something.
