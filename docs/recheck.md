---
purpose: The re-check as built so far. When something Rahat arranged for a day stands on a fact that later changes, the owner gets one card with the step proposed and Keep beside it; the first case is a cover on a day the calendar closes. The registry, the record of cards, when they are raised, withdrawn and offered back, who answers, and what is still to build
read_when: Changing recheck_cards, recheck_covers(), answer_recheck(), recheck_all(), class_open_on(), calendar_closes_lesson(), lib/recheck, the cards in "Waiting for you" (app/[school]/cover/recheck-*.ts, components/app/RecheckButtons.tsx), or the calendar's triggers; or building a flow that arranges something for a day, a Section or a person
kind: living
verified: 2026-11-21 at 1cfa6c3
---

# The re-check

On Monday the Arrangement in-charge confirms Ms Rao to cover Mr Mehta's
Period 4 Maths in 4-A on Friday. On Wednesday the admin closes Friday for
Classes 1 to 5. The moment the admin saves, the in-charge gets one card in
"Waiting for you" (in the bell too, like any item due that day, from two
school days before Friday):

> **From Rahat** Call off Ms Rao's substitution for Period 4, Maths, 4-A on Friday 27 November?
> The calendar now closes that day for 4-A. The substitution stands until you call it off.
> [Keep the substitution] [Call off]

Call off calls the cover off with its own reason and tells Ms Rao and Mr
Mehta. Keep leaves it as it is. Nothing changes until one is pressed: Rahat
never calls off, moves or sends anything on its own because of a change.

If the admin then takes the holiday back, an unanswered card is withdrawn, a
kept one lapses (a later closure asks again), and a cover called off through
a card is offered back:

> **From Rahat** Put Ms Rao's substitution for Period 4, Maths, 4-A back on Friday 27 November?
> That day is a school day again for 4-A, and Mr Mehta is still away.
> [Leave it off] [Put back]

This is C1 of [the groundwork plan](groundwork-plan.md) (section 3), which
holds the cases still to come.

## The registry

`lib/recheck/registry.ts` lists, for each thing Rahat arranges, what it stands
on, and one of three answers when that changes:

- **Ask**: the owner gets one card naming the change and the step proposed,
  with Keep beside it.
- **Note**: nothing needs doing, but the owner is told.
- **Recount**: Rahat only counts or shows it, and already reads the change
  each time, so no card is raised.

Each entry names its finder, where "what of mine stands on this change?" is
answered from the flow's own records, so nothing keeps a second copy. Today:

| Arrangement | Change | Answer | Finder |
| --- | --- | --- | --- |
| A cover | A calendar day | Ask whoever arranges it: Call off, and Put back once the change is taken back | `recheck_covers()` |
| Covers counted this month | A calendar day | Recount | `coversTaught()` (`lib/timetable/cover-count.ts`) |
| The bell's two school days | A calendar day | Recount | `inSchoolDays()` (`lib/waiting/items.ts`) |

`lib/recheck/registry.test.ts` holds every "ask" row to the cards the
database accepts and to the Substitution page's words for its buttons, so a flow
added later adds its row, its steps and its words together.

## The record of cards

`recheck_cards` (migration `20261121150000_recheck_covers_on_closed_days.sql`,
reverse in `supabase/reverse/`): what changed (`change_kind`, `day` for now),
what stood on it (`flow`, `cover`, with its `substitution_id`), the day, the
step proposed (`call_off` or `put_back`), and what became of it:

- `open`: waiting for an answer. One open card per cover and step
  (`recheck_cards_open_uq`), so a card is raised once.
- `done` or `kept`: answered, with who answered and when.
- `withdrawn`: closed by Rahat because what raised it is gone.
- `lapsed`: a kept card whose day opened again; it keeps who kept it.

Row-level security lets a card be read only by whoever arranges cover for its
lesson's Section (`arranges_for_cover()`, which asks the same rule as
`cancel_cover()`). Nobody signed in writes a card: only `recheck_covers()` and
`answer_recheck()` do.

## When a card is raised, withdrawn or offered back

`recheck_covers(school)` works the cards out from the covers and the calendar
as they stand, so running it twice changes nothing:

- **Raise Call off** for a cover not called off, whose period has not ended,
  on a day the calendar now closes for its lesson, unless a card is open or
  the in-charge chose to keep it.
- **Withdraw Call off** when the cover ended another way, its period passed
  unanswered, or the day is open again.
- **Lapse Keep** when the day is open again. A kept card for a day gone by
  is left as it is, so the cards asked about do not grow with time.
- **Offer Put back** for a cover called off as `school_closed` whose day is
  open again, its lesson still taught that day, its period still to come,
  its teacher still away, and no cover arranged for that lesson and day
  since, once. The lesson is taught that day as `confirm_cover()` asks it
  (its weekday, within its dates, its group not closed by then), and its
  teacher is still away as `confirm_cover()` asks it (the absence the cover
  was arranged for stands, and belongs to the teacher the lesson names now,
  since the admin can give a lesson not yet taught to another teacher in
  place). So a lesson the admin ended or gave to someone else meanwhile is
  never offered back for a Put back that would be refused. A cover arranged since,
  standing or called off, speaks for the lesson instead: a cover the
  in-charge replaced is never offered back, and one lesson never gets two
  cards. One cover stands per lesson and day, so one arranged since was
  confirmed at or after this one was called off, as the cover news reads it.
- **Withdraw Put back** when the day closed again, the lesson is no longer
  taught that day, its period began, its teacher is back or no longer
  teaches the lesson, or someone covers the lesson or had a cover arranged
  for it since.

The calendar decides a lesson closed through `calendar_closes_lesson(lesson,
day)`: its group draws from Sections and none of their Classes is open
(`class_open_on()`, which reads a day for one Class as `schoolDay()` in
`lib/calendar/days.ts` does; the tenant-isolation suite compares the two for
the school and for every Class). A group with no Sections is never closed by
the calendar, as `lessonsOn()` reads it.

**When it runs.** Deferred constraint triggers on `calendar_days`,
`calendar_day_classes` and `calendar_weeks` call it when the transaction
that changed the calendar commits, however it was changed (School set-up, the
calendar planner, the Rahat bar). Deferred, so a day replaced by another (the
old one removed, the new one and its Classes added) is read once it is whole,
and a renamed holiday neither lapses a Keep nor asks again. Once per school,
not once per row: a constraint trigger fires for every row, so each row
changed only marks its school as waiting (a transaction-local setting, set by
the plain "mark" triggers beside them), and the first deferred firing for the
school does the work and clears the mark. A year's holidays saved for a dozen
Classes therefore work the covers out once, and a change made after the
triggers fired (`set constraints all immediate`) marks the school again. Each hour Rahat's
clock calls `recheck_all()` as the safety net (`lib/recheck/clock.ts`;
`docs/operations.md`, "Rahat's clock"): a change on the Substitution page or an
absence taken back does not run the triggers, so the hour withdraws what it
made moot.

## Answering

`answer_recheck(card, choice)` (`app/actions/recheck.ts`, under the person's
own sign-in) checks again that they arrange cover for the lesson, that the
card is open and that the answer is the card's own step or `keep`, then:

- **Call off**: the cover is called off with the reason `school_closed`
  (refused once the period is over, `cover_past`, and as `recheck_closed`
  when the cover was called off another way meanwhile, which keeps its own
  reason).
- **Put back**: the same lesson, day, kind and person are confirmed again
  through `confirm_cover()`, which checks everything a new cover is checked
  for (the teacher still away, the person present and free). It is refused
  (`recheck_closed`) when the day closed again, the lesson is no longer
  taught that day, its teacher is back or no longer teaches it, the period
  has begun, or someone covers the lesson now or had a cover arranged for it
  since, so a
  cover arranged meanwhile on the Substitution page is never replaced, and one
  arranged and dropped there is not undone.
- **Keep**: the card is kept; the cover stays as it is, or stays called off.

Each answer is one `events` row (`recheck.call_off`, `recheck.put_back`,
`recheck.keep`). Refusals are put into words by `recheckRefusalWords()` in
`app/[school]/cover/refusals.ts`.

## On screen

`readRecheckCards()` (`app/[school]/cover/recheck-read.ts`) reads the open
cards the person may see, leaves out those the hour would withdraw, and puts
each cover into words; `recheckWaitingItems()`
(`app/[school]/cover/recheck-items.ts`) makes them items in "Waiting for you"
on the home page and the admin's page and in the bell, due on the cover's day
and tagged "From Rahat". The Put back line names the lesson's Section only
when it has one: a lesson drawn from several is open again once any of them
is. Their buttons (`components/app/RecheckButtons.tsx`)
answer in place (`WaitingItem.recheck`); "Waiting for you" opens the Cover
page on the day otherwise.

A cover called off as `school_closed` tells whoever was to cover and the
teacher who is away, "The school is closed that day now." (cover news,
`app/[school]/cover/news.ts`), although the day is closed. Once the closure
is taken back and the cover left off, they read instead "It was called off
when the school closed that day. That day is a school day again." A cover kept stays
as [the timetable](timetable.md) describes: on the record, not counted on a
day its lesson is not taught, and standing again if the holiday is taken back.

## Still to build

The rest of the plan's section 3.5: everything else dated against a calendar
change (C2), a person's change against what stands on them (C3, which is also
where #921 belongs), a Section or a child's change (C4), and the table of
cases with each flow's document brought level (C5).
