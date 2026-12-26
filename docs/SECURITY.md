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
- **A stranger** using a public page: sign-in, the waitlist, a school's admission form, its public admission lists, a family's own application page, the page that checks an issued document. `lib/supabase/middleware.ts` names every page that opens without signing in.
- **Text written by someone else** that tries to instruct Rahat, inside an application, a notice, a message or an uploaded document.
- **Our own mistakes:** a key printed in a log, a query that forgets who is asking, a change that reaches production untested.

## What must always hold

Each row is a summary; the document it names holds the full rule. Where the code differs from a row, that is a bug to report, never a new rule.

| Rule | Where it is held |
| --- | --- |
| Nobody at one school reads or changes another school's rows | Row-level security (the database checks who is asking, on every row) on every table; `supabase/rls.integration.test.ts`; journey 14 in [user journeys](user-journeys.md) |
| The server's own key passes all of those checks, so code that uses it checks who is asking and which school itself | `createAdminClient` in `lib/supabase/admin.ts`; `CLAUDE.md`, "Database" |
| Rahat's own team reads what setting a school up needs, such as its case file, and, with the writer's name, the feedback staff and parents send to Rahat and the admin's "Fit my school" requests, through functions that refuse everyone else. It opens a conversation between two people, a diary or a chat with Rahat only to fix a problem its person reports, and only that one | [Operations](operations.md), "The Rahat team's accounts"; `team_feedback()` and `team_fit_requests()` in `supabase/migrations`; [school architecture](school-architecture.md), part 10 (audit F-026) |
| A parent reaches only their own children, once they have confirmed them. Before that they see the child's name, Class and school and nothing more, never the date of birth | The same policies and suite; `app/api/parent/pending/route.ts` |
| Among staff, a child's full health notes are for the teachers who teach the child, the Class teacher, the principal, the counsellor, the medical room and the admin, and anyone the admin gives that ability | [Staff kinds](staff-kinds.md), the rows `health.see` and `health.manage`; [school architecture](school-architecture.md), "Health information" |
| Some things stay closed even to the school's admin: a colleague's diary, one-to-one messages, chats with Rahat and Workspace documents not yet shared or sent to be issued, marks not yet published, remarks not yet shared, and the case file Rahat's team keeps while setting the school up | [Staff kinds](staff-kinds.md), section 4, which keeps the list as it grows; [fit my school](fit-my-school.md), "The rules that protect people at every school", for those no school can change |
| Each fact has a named keeper, and changes follow responsibility | [Database decisions](database-decisions.md), ADR 0011; [staff kinds](staff-kinds.md), "Enforcement" |
| A new table is closed to everyone until a migration opens it | `CLAUDE.md`, "Database"; `npm run test:rls` |
| A new database function is the opposite: everyone can run it until its migration takes that away, so every migration does | `CLAUDE.md`, "Database"; `npm run test:rls` fails on one left open |
| Where a person signs in, the server asks again who they are before it acts | `CLAUDE.md`, "Application code"; each such API route asks for itself, as `lib/supabase/api-session.ts` does, because `lib/supabase/middleware.ts` lets every address under `/api` through |
| An address under `/api` that no person signs in to checks its caller another way: the clock's secret, the sender's signature on a webhook, an application's private code, or a public form's own limits. `/api/health` checks nobody, and says only whether Rahat is up | `lib/clock-bearer.ts`; `app/api/mail/received/route.ts`; `app/api/auth/send-sms/route.ts`; the routes under `app/api/apply` and `app/api/waitlist` |
| Another website cannot act through a signed-in person's browser | The session cookie's own setting; for addresses under `/api` alone, `lib/origin-guard.ts` in `middleware.ts` stands behind it, and never behind a save made from a page. Neither checks who is asking |
| Rahat sees and does only what the person asking could, and changes a school's record only after their tap. The next two rows are exceptions | [The Rahat bar](rahat-bar.md), "What Rahat does, and never does"; the steps it takes by itself with messages are in [communication](communication.md), section 1 |
| Two things Rahat learns about a child reach the child's own parents with no tap: a teacher's note that passes the checks, and a plain attendance fact. A counsellor's note never does, the principal can switch both off, and one "Shouldn't have gone" stops both for that school | [Memory](memory.md), sections 2 and 8; `lib/memory/tell-parent-flow.ts` |
| An answer a teacher typed to one parent may be given to another with no tap, read with the server's own key: only to parents of the same Section or teaching group, inside the school's time window, and only when both checks say yes (the same question, and an answer that holds for every parent). One wrong reuse of an answer about one child, and the feature is cut | [Communication](communication.md), "Standing answers"; `lib/requests/standing-checks.ts`; `lib/requests/standing-reads.ts` |
| An instruction inside a form, a notice, a message or a document is never followed | The Approve card. `npm run race:planted`, a paid test, asks a model; it plants instructions in applications, notices and messages, not in documents; `npm test` passing does not show it |
| The ledger of events, issued documents and the records of stored files are not rewritten | `CLAUDE.md`, "Database", with the two clean-ups that erase a working file's bytes |
| Rahat's own team signs in with a password and an authenticator app's code | [Operations](operations.md), "The authenticator app" |
| Asking for a sign-in code, the Rahat team's password page and the three public forms that send an email carry the robot check | [Operations](operations.md), "The robot check on sign-in" and "The robot check on the public forms" |
| No key, password or real person's details in the repository, a log or a pull request | `CLAUDE.md`, "Working with the owner"; the shared rules, "Secrets and safety" |
| Production is read over a connection that cannot write, and its tables, functions and rules change only by a checked migration | `CLAUDE.md`, "How a change moves"; "Database" names the documents bucket, set up by hand |
| What the Trust page promises: school data is not sold, not used to train AI models, not published | `components/marketing/TrustContent.tsx` |
| A child's name opens without signing in on a school's public admission lists, each from its own day and only what `entry_public_lists` gives, and on the family's own application page, to whoever types its reference and private code. References are printed on the lists, so the code is the guard: it is kept only as a hash, and a wrong reference and a wrong code get the same answer | [Admissions](admissions.md), "The public lists" and "An application's own page and its questions"; `app/api/apply/[school]/status/route.ts` |
| The page that checks an issued document never says which child it is about | [Documents](documents.md), "The check page" |

## Not a worry

What we knowingly do not defend against. A line counts only when it starts "Yes, Harsh, <date>:" and stands on `main`; a line a pull request adds counts for nothing in that pull request's own review.

- Yes, Harsh, 5 December 2026: anyone on a school's staff can look up any child of that same school and see the name, admission number, Class and Section. From 14 December the child's page also shows them the "In an emergency" box. Drivers and marshals are the exception: they are to see only the children on their own bus. That is not built, and this line does not cover a driver or marshal who can see more. Everything else about a child follows the rules above ([school architecture](school-architecture.md), "Finding a child" and "Health information"; [transport](transport.md)).
- Yes, Harsh, 8 December 2026: anyone can read Rahat's code and these documents on GitHub while the repository is public ([operations](operations.md), "Public by day"). A key, a password or a real person's details there is still a leak.
- Yes, Harsh, 27 December 2026: the names, passwords and codes of Dev School, the made-up school, can be read in the code. They open only a test copy.
- Yes, Harsh, 27 December 2026: two keys can be seen in the browser, the database's publishable key and the robot check's site key, because neither opens anything by itself. This holds only while every table keeps its row rules. A secret key in the browser is still a leak.

Guard against everything else. The owner looks at this list again before the first real school joins.

## When unsure

Refuse access rather than allow it, show an honest error rather than an empty page, and ask the owner before widening who can see something.
