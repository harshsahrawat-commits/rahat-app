---
purpose: Early collection as built. Who may collect a child early at reception, the list of people a school lets collect and who keeps it, the office recording each collection after an ID check, who reads it and who is told
read_when: Changing the early_collection setting, early_collection_people or early_collections, add_collect_person(), remove_collect_person(), record_early_collection(), early_collection_in_error(), child_collect_rule(), section_children_collected_early() or early_collections_to_tell_me(), or the screens that show a child collected early
kind: living
verified: 2026-12-23 at a7c7664
---
# Early collection

At 11:40 Aarav's father, Rajesh Kumar, is at reception to take Aarav (3-A) to
the doctor. Mrs Gupta (office) checks his school parent ID card and records
Aarav collected at 11:42. His family and Mrs Iyer (Class teacher of 3-A) can
read it at once, and 3-A's attendance register for the day shows "Left early
at 11:42". Before this, Rahat had nowhere to record it.

## The owner's decisions

- **The office records it at reception, after an ID check** (office release
  A5b, 30 November 2026): the school's own parent ID card, or another photo ID.
  A digital parent ID card comes later.
- **No default: early collection is off until the school names who may
  collect** (audit F-100, pick c, 5 December 2026). The school answers it in its
  onboarding week (`docs/school-onboarding-plan.md`, question 12).
- **Each school picks whether the office or the parents add names to the
  list** (audit F-012, pick c, 5 December 2026).

## The school's choice

The setting `early_collection` in `school_settings`, which the admin saves like
every other setting (`lib/settings/registry.ts`):

| Value | Who may collect | Who keeps the list |
| --- | --- | --- |
| no row | nobody: early collection is off | nobody |
| `parents_only` | the child's parents | no list |
| `family_list` | the parents and the people on the list | the family, from its own sign-in |
| `office_list` | the parents and the people on the list | the office and the admin |

"The parents" are the child's parents and guardians on his record, with or
without a sign-in of their own, leaving out one whose sign-in answered "This
isn't my child" (only that sign-in sets the link's `denied_at`). Such a parent
is left out until the office corrects the sign-in, which clears the answer.

## The list

`early_collection_people` holds each person other than the parents (name,
relation, mobile), who added them and when, and who took them off and when. A
name taken off stays, so the record keeps who was on the list on any day. A
list holds at most ten people at once.

- `add_collect_person()` and `remove_collect_person()`: at a `family_list`
  school only the child's confirmed family, naming which parent is acting (the
  list says "added by Sunita Kumar (mother)"); at an `office_list` school only
  the office and the admin (`pupils.admit` within reach). Nobody at a
  `parents_only` school or one with early collection off. Only while the child
  is at the school.
- When the school changes who keeps the list (Family list to Office list or
  back, or either to Parents only or off), everyone on it is taken off, by
  whoever changed the setting (`early_collection_list_ends_with_its_keeper()`,
  a trigger on `school_settings`). A name counts only while the side that added
  it keeps the list: at an `office_list` school nobody the office never saw is
  handed a child, and old names do not come back with an old setting. Each name
  keeps the side that added it (`added_by_side`), and
  `record_early_collection()` accepts only a name of the side that keeps the
  list now. Adding a name holds the school's setting until it is done, so a
  name a parent adds at the very moment the admin changes the setting is either
  taken off with the rest or refused.
- Who reads the list: the admin, staff whose reach gives them the child's
  family or his admission (`pupils.family`, `pupils.admit`), and his family.
- The same list says who may take a small child at the bus stop
  (`bus_may_collect()`, `docs/transport.md`, "The boarding record"): the
  marshal of the child's bus reads the names on it while the bus is on its way
  home, and hands the child to nobody else.

## Each collection

`early_collections` holds each early collection: the day and the time, who
collected him (a parent, or a person on the list, with the name and relation
kept as they were then), the ID checked (`parent_card` or `photo_id`), who
recorded it, and, if it was recorded in error, who said so and when.

- `record_early_collection()`: the office and the admin (`pupils.admit` within
  reach), now, while the child is at the school, once an ID was checked, once
  a day, by one of his parents or, at a school with a list, by a person on it.
  Each refusal carries a hint the screen turns into words: `off`, `who`,
  `parents_only`, `not_listed`, `id_checked`, `already`.
- `early_collection_in_error()`: the office and the admin (`pupils.admit`
  within reach), on the same day, so a colleague at reception can put right a
  fresh mistake, as with an admission entered in error (#575); the row keeps
  who said so. The row stays; the attendance register's line goes, and the
  Class teacher and the family each read a wrong entry in place of the first
  item. The child can then be recorded again.
- Who reads it: whoever reads the list, and his Class teacher of the day.

## What each person sees

- `child_collect_rule()`: the school's rule for a child, who keeps his list,
  and whether the signed-in person may add names, record a collection or mark
  one recorded in error (`may_mark_wrong`, the reach of
  `early_collection_in_error()`). For the child's record and the family's page.
- `child_collect_parents()`: his parents as `record_early_collection()` accepts
  them, leaving out one whose sign-in answered that the child is not theirs
  (name and relation only), for whoever may record a collection for him now,
  who need not see his family's contacts.
- `section_children_collected_early()`: the time each child of a Section left
  on a day, for whoever reads that Section's attendance register that day
  (the same people as `section_children_on_leave()`). It never says who took
  the child.
- `early_collections_to_tell_me()`: the collections the signed-in member of
  staff hears of in "For your information": her own Sections' children, as
  their Class teacher. The principal and the admin are told nothing item by
  item; they read a child's collections on his record.

## The screens

- **The admin's choice:** the "Early collection" card in School set-up
  (`app/[school]/admin/settings/SettingsManager.tsx`, `saveEarlyCollection()`
  in `app/actions/setup-settings.ts`) offers Off, Parents only, Family list and
  Office list. Off removes the setting's row, so early collection is off again.
  A Save that changes who keeps the list first opens the box every delete in
  Rahat opens ("You are about to remove everyone the families have listed to
  collect a child early.", Cancel or "Save & remove"), because it takes
  everyone off every child's list; `emptiesTheLists()` in
  `lib/early-collection/collect.ts` says when, and
  `supabase/rls.integration.test.ts` compares it with the trigger. The card
  sends the choice it believed saved: when the school's choice changed since
  the page opened (another admin, another tab), nothing is saved and the card
  says the present one, so the next Save asks as it should.
- **The child's record** (`app/[school]/students/[studentId]/`,
  `ChildEarlyCollection.tsx`, drawn by `components/early-collection/CollectPanel.tsx`):
  the school's rule for the child; for the office and the admin, "Collect
  early", which asks who is collecting (a parent named by
  `child_collect_parents()`, or a person on the list) and which ID was checked;
  the list, with Add and Remove where the office keeps it (Remove first opens
  the box every delete in Rahat opens, `components/app/ConfirmDelete.tsx`:
  "You are about to remove Ramesh Kumar from the people who may collect Aarav
  early."); and his collections,
  each with "Wrong entry" on the day for those `may_mark_wrong` names. The server
  actions (`app/actions/early-collection.ts`) hold no rule of their own: they
  call the database functions above and turn each refusal's hint into words
  (`collectRefusal()` in `lib/early-collection/collect.ts`). Two refusals come
  without a hint (a collection already marked or from another day, a person
  already taken off), so the actions read that row first and say the true
  reason ("Mrs Kapoor already marked it a wrong entry."). A refusal that means
  the record changed since the page read it (already marked, already off the
  list, already collected today, the school's rule or who keeps the list
  changed, a full list, a person no longer on it, a parent picked under
  "Collected by" who is no longer linked to the child) comes with the record as
  it now stands (`present`), and the panel shows it beside the reason, so it
  stops offering what was just refused (#1631, #1663; `changedSince()` names
  those hints, and a "who" refusal counts when a parent was picked).
- **The family's page** (`app/parent/EarlyCollectionSection.tsx`, through
  `app/api/parent/children/[studentId]/early-collection/route.ts`): the same
  panel for the family, with Add and Remove (which asks first, in the same
  box) where the family keeps the list,
  asking "Who is this?" as the child's details do when the family has more than
  one sign-in. The page asks it once for both sections
  (`app/parent/who-choice.ts`): a parent chosen, or Switch pressed, under one
  is the one the other names at once, and a form already open asks again
  with nobody ticked. A "who" refusal (a parent this sign-in
  spoke for was given a sign-in of their own since the page was read) asks
  again and reads the parents anew, as the child's details do (#1663); if
  that read fails, the list, the form and the refusal stay as they were. The
  panel waits for that read before it gives the refusal back, so an Add
  pressed meanwhile is not saved and then put back off the screen by the
  older list, and a read that brings the next day keeps the refusal and the
  words typed (the panel starts afresh only for another child). Where
  early collection is off and nothing is on record, the
  section does not show. A person someone else in the family took off since
  the page was read is told as such ("Ramesh Kumar is already off the list.")
  and the list shows as it now stands, as on the child's record; a change that
  gets no answer says to reload and look before trying again, so nobody is
  listed twice.
- **The class attendance page** (`app/[school]/sections/[sectionId]/attendance/`):
  "Left early at 11:42 am" under the child's name, from
  `section_children_collected_early()`.
- **For your information:** the Class teacher reads "Aarav left early on
  22 Dec 2026 at 11:42 am, collected by Rajesh Kumar (father)", with the day
  because the staff list shows none of its own (`lib/waiting/early-collection-item.ts`,
  from `early_collections_to_tell_me()`); the family reads "Rajesh Kumar
  (father) collected Aarav at 11:42 am" with the ID checked and who recorded it
  (`lib/waiting/family-collection-items.ts`, from `early_collections` under its
  own rule, through `app/api/parent/waiting/route.ts`). Each stays 30 days; a
  wrong entry replaces it under a key of its own, so a person who cleared the
  first still reads it, and says only "The office marked it a wrong entry.":
  the office may have marked it to record the right person or ID next, so it
  never says the child was not collected. User journey 39 walks the whole flow
  (`docs/user-journeys.md`).

Not built: a photo of each person on the list.
