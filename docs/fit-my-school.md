---
purpose: How Fit my school works, the admin's page for asking Rahat in her own words to change how Rahat works for her school, and where each part is kept
read_when: Changing Fit my school, its requests or the Rahat team's answers to them, or anything that lets Rahat propose a change to a school from free words
kind: living
verified: 2026-12-22 at 9991960
---
# Fit my school

**Decided by the owner on 8 December 2026** (decision cards D-0010 to D-0012). Rahat should fit each school like a glove over time, through four ways together: the admin's own settings in School set-up, the onboarding week, Feedback and ideas, and **Fit my school**, where the admin asks for any change inside Rahat for her school, in her own words ("the change requests feature is for basically allowing the admin to ask for changes inside rahat for a school directly and free worded"; named "Fit my school sounds good").

| Decision | What it says |
| --- | --- |
| D-0010 | Its own row in the admin's side menu, right after School set-up. Only the admin account has it. |
| D-0011 | A request against one of Rahat's current rules goes to the Rahat team, and the owner may allow it for that school alone. The rules that protect people stay the same at every school. |
| D-0012 | Rahat shows at once how it understood the request, and the admin herself presses Approve. Nothing changes before. |

The people in the examples are made up: **Mrs Rao (admin; runs the school's admin account)** and **Mr Amit Kumar (teacher; teaches Science to Class 8)**.

## What the admin sees

`/[school]/fit` (`app/[school]/fit/page.tsx`), two columns across a wide screen: the box on the left, her requests on the right, newest first.

1. Mrs Rao writes "Mr Amit Kumar should see 5-A's marks" and presses **Send**.
2. Rahat reads it at once ("Rahat is reading your request…") and the request shows one of three outcomes:
   - **Ready**: "How Rahat understood it", Rahat's own words, and the change as one of Rahat's cards, such as "Let Mr Amit Kumar see 5-A's published marks". **Approve** makes it (the request becomes **Done**); **Not now** leaves everything as it is (the request shows **Not now**). Edit works as on any card. Rahat's words stay on the request once it is Done or Not now (and on Rahat's own Not possible, beside the rule; when the Rahat team answers Not possible, its own words say why and Rahat's earlier words about passing it on are not shown), and show to a second admin account too, although only the admin it was proposed to reads a card and a decided card is removed after 30 days; "Not now leaves everything as it is." shows only under a card still waiting.
   - **Not possible**, with the one line of the protective rule it goes against and what is allowed instead (below).
   - **Sent**: Rahat could not make it with what it can change today, so it is with the Rahat team. "With the Rahat team. You'll have an answer by 8 AM on 10 December." for a request sent at 2 PM on 9 December. The answer is due by 8 AM on the day after the India day the request came to the team, at any hour of that day, so one sent at 1 AM or 7:45 AM on 10 December is due by 8 AM on 11 December, as the page's "by the next morning" says (the coordinator's choice, 22 December 2026, which the owner can change; `answerDueBy` in `lib/fit/rules.ts`).
3. The Rahat team answers a Sent request with a **Question** (she answers with **Answer**, and the request goes back to the team, due the morning after her answer), **Planned** (it will be built, for her school or every school), **Not possible**, or by preparing it: the next time she opens the page, Rahat reads the request again with the team's words beside hers ("Rahat is preparing the Rahat team's answer…") and shows her cards as above. The reading runs under her own sign-in, never the team's, which is why it waits for her visit. The team never changes a setting itself.
   Once the promised 8 AM has passed with no answer, the line says "With the Rahat team. Your answer is taking longer than usual." rather than a time already gone. The time counts from when the request last came to the team (sent, answered, or handed back after Rahat's preparing broke off), and no time shows while Rahat prepares the team's answer.
4. While a request is with the team, **Withdraw** takes it back; it stays in the list as **Withdrawn**.

The buttons are the owner's words: Send, Approve, Not now, Answer, Withdraw. The states are Sent, Question, Ready, Done, Not now, Planned, Not possible and Withdrawn.

### The rules that protect people at every school

Rahat answers these at once with Not possible, never sends them to the team, and nothing changes (`lib/fit/words.ts`, `FIT_WORDS.rules`; the database names them in `fit_requests.not_possible`):

| Rule | Example | Allowed instead |
| --- | --- | --- |
| `unpublished_marks` | Mr Amit sees 5-A's unpublished marks | 5-A's published marks |
| `child_details` | He records 6-A's health, or corrects a child's blood group | Put him in the Medical department, or let him see health notes |
| `private_items` | He reads a colleague's diary, one-to-one messages, chats with Rahat or unshared Workspace documents | Nothing |

Any other rule can be changed for one school: asking that Mr Amit take 5-A's attendance register every morning goes to the Rahat team, not Not possible.

## What the Rahat team sees

On the team's home, `/team`, between the schools and Feedback and ideas, **Fit my school requests** lists every school's requests with who sent them ("Anita Admin Test, Dev School"), her words, Rahat's reading (its words, the protective rule, its cards and where each stands) and everything said so far. Those waiting for the team come first, the soonest due first, with "Answer by 8 AM on 23 December" or, once that has passed, "Late: the answer was due by …", counted from when the request last came to the team, as on her page. Then the requests the team still holds (being prepared, or planned), newest first, and beside them the 50 newest of the rest. On a request with the team, being prepared or planned, the team picks **Question**, **Planned**, **Not possible** or **Ready** (the plan's name for preparing it), writes a message and presses **Send**; the database takes nothing else, and no answer changes a setting.

## How Rahat reads a request

`readFitRequest` (`app/actions/fit.ts`) runs straight after Send, under the admin's own sign-in, through the same Rahat bar agent as a question in the bar (`lib/fit/reading.ts`, `runReading`), as a chat of its own titled "Fit my school: …". It is not a new use of a model: it is the bar's agent and its default model (the coordinator, 22 December 2026, for the owner's rule that each new use is decided by him).

- **What it may use:** only the reading tools and the school set-up tools she holds (`schoolSetUpTools`, `lib/agent/tools/index.ts`), plus one tool of its own, `fit_not_possible`, which names a protective rule. No pages, no skills, nothing set at once: every change is a card she approves.
- **What it records:** `fit_request_read()` keeps Rahat's words, the run, and the run's waiting cards that are hers (at most five), or the rule. Every other card the reading proposed is cancelled at once, all of them when a rule answers it, so no card waits for her in the Rahat bar or the bell outside the request. A reading that does not finish, or whose finding the database refuses because she withdrew the request meanwhile, keeps nothing: `fit_reading_failed()` cancels the cards that run proposed, a request just sent stays Sent for the Rahat team, and one the team asked Rahat to prepare goes back to the team as Sent, so it never waits for a reading that was used up. The database also refuses a reading of the request as it was before its last change, because the team's Ready, or its corrected words, came while it ran and it never saw them: `readFitRequest` reads the request before the team's words and passes both functions the request's `updated_at` as the reading read it (`p_read_at`), a time the database wrote, so the app server's clock plays no part. Such a reading keeps nothing, its cards go, the request stays with Rahat to prepare (a request is handed back only by a reading of it as it stands), and the page reads it again with the team's words, because it keys its reading by the request's last change (`PrepareReading`, #1709, `20261225220000_fit_keeps_only_a_reading_of_the_request_as_it_stands.sql`). The page then draws again only what the server drew (`useRefreshPage()`, which nudges the redraw Next.js 15.5 can miss, #252), so words she is typing elsewhere on it stay.
- **Once per request as it stands:** a reading is keyed by the request and when it last changed, so a second press reads nothing twice, and a request the team prepares is read again.
- **Cards decide the request:** a trigger on `rahat_cards` (`fit_requests_follow_their_cards`) keeps a Ready request Ready while any of its cards still waits (or is approved and not yet carried out), then moves it to Done when one of its cards was approved and done, and otherwise to Not now (declined, expired or failed). It locks the request before reading its cards, so two cards decided at the same moment are counted one after the other. A change undone after Approve leaves the request Done.

## Where it is kept

| What | Where |
| --- | --- |
| Requests and answers | `fit_requests` and `fit_request_answers`, migration `20261223010000_fit_my_school.sql`; only the school's admin reads them (`is_admin`), and nobody writes them except through the functions below |
| The admin's functions | `send_fit_request` (twenty a day in India's day, the same Send key writes nothing new), `withdraw_fit_request`, `answer_fit_question`, `fit_request_read`, `fit_reading_failed` |
| The Rahat team's | `team_fit_requests()` and `team_answer_fit_request()`, behind `is_rahat_team()`; the list on the team's home `/team`, between the schools and Feedback and ideas (`app/team/FitRequests.tsx`, read 1,000 rows at a time in `app/team/fit-read.ts` so the longest-waiting requests never drop off, its words and order in `app/team/fit-view.ts`, the answer in `app/team/FitAnswerForm.tsx` and `app/actions/fit-team.ts`) |
| The side menu's row | `components/app/SideMenu.tsx`, `MENU_COPY.fit`; `habits_suggest_links()` and `MENU_PLACES` hold `/fit` so Rahat never suggests it as a Quick link |
| The page's words and rules | `lib/fit/words.ts`, `lib/fit/rules.ts` (the 8 AM answer time), `lib/fit/read.ts` |
| Tests | `supabase/rls.integration.test.ts` ("Fit my school: …"), `lib/fit/*.test.ts`, `app/actions/fit.test.ts`, `app/actions/fit-team.test.ts`, `app/team/fit-view.test.ts`; journey 13 walks a request to the team and back (`journeys/team.journey.ts`) |

## Not built yet

- One line in "For your information" for the person a change is about, such as Mr Amit, when it comes into force.
- Rahat's own nightly first pass over the team's list, once its model is agreed with the owner.
