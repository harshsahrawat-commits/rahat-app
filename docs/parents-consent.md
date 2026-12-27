---
purpose: How a parent is asked, at first sign-in, whether the school may keep their child's record in Rahat. What the law asks of that page, the owner's decisions, how each answer is recorded, and what is not built yet
read_when: Changing family_consent_words, family_consent_contacts or family_consent_answers, consent_words(), parent_consents(), answer_consent(), child_consents(), families_consent(), set_family_consent_contact(), family_consent_papers, consent_paper_form(), record_consent_paper() or mark_consent_paper_mistake(), the consent page's words or its screens, or adding anything new Rahat keeps about a child or a family
kind: living
verified: 2026-12-27 at 7aca33de
---
# Parents' consent

On Friday 14 May 2027 Sunita Mehta (mother of Kabir, 4-A, and Riya, 2-B) signs
in to Rahat for the first time. One short page says what the school keeps about
her children, why, and who can see it. She presses Agree, and both records say
"Agreed by Sunita Mehta (mother), 14 May 2027". Vikram Mehta (father), on his
own sign-in, is asked on his own first day.

## The owner's decisions

- **Inside Rahat, the first time any parent signs in** (22 December 2026,
  option A): one short page saying what Rahat keeps about the child, why, and
  who can see it; the parent presses Agree, and Rahat records their name and
  the date. For a parent who never signs in, the office uploads the signed
  paper form.
- **What "Don't agree" closes** (22 December 2026, option A): the school keeps
  doing its own work, so teachers still record the child's attendance and
  marks; that parent's family pages stay closed until they agree, and the
  office sees "Not agreed" and can call them. What the office sees is built;
  closing the family's pages is not yet.
- **In English only for now** (22 December 2026), like every Rahat screen. The
  law's other languages, due by 13 May 2027, are issue #1688.
- **The admission form is its own piece of work** (22 December 2026), kept
  simple: this page's words are not on it, and every parent is asked at first
  sign-in whatever that form said.

Two readings of the project's own, not put to the owner as questions:

- A parent is asked again only when what is kept, why, or who sees it changes,
  never for a corrected wording or a new language.
- A parent who signed on paper is still asked at their first sign-in, because
  the owner's words are "the first time any parent signs in", and what they
  answer there counts from then on.

## What the law asks

The Digital Personal Data Protection Act 2023 and its Rules of 2025, whose
consent rules start on 13 May 2027:

- The page stands alone, in plain words, and lists each kind of data, why it is
  kept and what the family gets for it (Rule 3), in English or any of the 22
  languages of the Constitution's Eighth Schedule, as the parent chooses
  (sections 5(3) and 6(3)).
- It names a person who answers questions about the data (section 6(3)), and
  says how to take the yes back, use the other rights and complain to the Data
  Protection Board (Rule 3).
- A parent's yes comes before a child's data is used, from a parent who is an
  adult and is checked against what the school already holds (section 9(1),
  Rule 10).
- Taking a yes back is as easy as giving it (section 6(4)), and the school must
  be able to prove the yes (section 6(10)).
- What a law makes the school do for a child needs no consent (the Rules'
  Fourth Schedule, Part B), so a no never empties the school's own record.

## How an answer is recorded

Migration `20261225030000`. Three tables nobody signed in writes directly:

| Table | What it holds |
| --- | --- |
| `family_consent_words` | The page's exact words: one row for each version, language and revision, in use from its `starts_on`, never changed after |
| `family_consent_contacts` | The member of staff who answers families' questions about their data, with a phone or email given for families, chosen by the admin |
| `family_consent_answers` | Every answer, yes or no: the parent's name and relation, "I am 18 or older", the words read, what was filled into them, and when. Append-only |

- **The words live in the database, so an answer proves what was read.** They
  are put in by a migration, one row at a time. A new **version** asks every
  parent again from its first day; a new **language** or a corrected wording (a
  **revision**) asks nobody again. Until a version has started nobody is asked
  anything: `20261225030000` puts no words in. A wipe of a school's data leaves
  the words (`PRODUCT_TABLES`, `scripts/wipe-school-data-lib.mjs`).
- **The parent's side.** `consent_words()` gives the words in force in each
  language. `parent_consents()` gives each child the parent has confirmed: whether an
  answer is still needed, the answer that stands, which parents the sign-in may
  be answering as, and whom to ask. `answer_consent()` records one press for
  every child of one school on the page, all or none, naming which parent is
  answering. It refuses a page opened before a new version started or before a
  name on it changed (the page sends back the names it showed, and exactly those
  are kept), and a yes without "I am 18 or older". Two presses at the same
  moment write one line, and a name the office corrects during a press waits
  until its line is written.
- **Which answer stands** (`family_consent_standing()`, `20261225080000`). An
  answer given on Rahat is replaced by a later one from the same sign-in,
  whoever gave it (a father and a mother who share one sign-in give one answer),
  also when the office has changed that sign-in's email since (`sign_in_of` keeps
  whose sign-in it was), or from the same parent on any other sign-in, and by that
  parent's signed form of a later day. A sign-in the office has moved from
  Sunita's name to Vikram's keeps what he answered on it when she later answers
  on one of her own. A form is replaced by a later form of the same parent (of
  two of one day, the one uploaded last), or by
  an answer they gave on Rahat that day or after. The day counts, not when the
  office got to it: a form signed on 14 May and uploaded on 20 May is older than
  an answer given on Rahat on 16 May. A form says
  no hour, so on the same day the answer given on Rahat stands, whenever the form
  was uploaded, unless the form says "Don't agree": a signed no counts over an
  Agree pressed that day, because a refusal is not to be undone without a word.
  An Agree pressed after the office has recorded that form is the newer answer
  and counts, so nobody is stuck (the coordinator's choice, 26 December 2026).
  An answer on Rahat nobody has replaced counts while its sign-in is the child's
  confirmed parent and still speaks for the parent who gave it
  (`family_consent_speaks_for()`): a father who answered on the mother's sign-in
  and then gets his own is asked again there, and so is she on hers. Everything
  stays on the record, and what was replaced never counts again: when his later
  no had replaced her yes, or he said no on his own sign-in and the office then
  gives the sign-in back to her, she is asked again, not taken to have agreed.
  A yes is taken back, and a no changed, through the same `answer_consent()`, or
  on a new paper form.
- **Which of them one sign-in goes by** (`family_consent_own()`): the newest of
  the answer given on it, the form its own parent signed, and the form signed
  since by the parent who answered on it; on the same day as above, and of two
  forms of one day its own parent's. Any other parent's form is that
  parent's own. Vikram, who has no sign-in, signs Agree: the office no longer
  waits for the family, and Sunita is still asked and has not agreed. Pressing
  the answer the sign-in already goes by writes no second line; pressing it
  after a newer form took its place does.
- **On paper** (`20261225080000`). `family_consent_papers` holds each signed
  form: the parent who signed, yes or no, "I am 18 or older", the day written
  on it, the words printed on it, the photo, and who uploaded it and when.
  `consent_paper_form()` gives the names the form prints and
  `record_consent_paper()` records the signed one, both only for the admin and
  whoever admits the child. It refuses words of a version no longer in
  force, a day before those words started or after today, a yes without "18 or
  older", and a photo that is not the person's own upload. A form is never changed or deleted; one uploaded for
  the wrong child or parent is marked a mistake by whoever uploaded it or the
  admin (`mark_consent_paper_mistake()`), and never counts again.
- **The school's side.** `child_consents()` gives one child's answers to the
  admin and to staff whose `pupils.family` or `pupils.admit` reach holds the
  child, and to a parent their own. `families_consent()` gives the office, Section by
  Section, the children none of whose parents has answered and those whose
  parents answered and none agreed: one parent's yes is the family's yes.
  `set_family_consent_contact()` is the admin's; once that person has left, or
  before one is chosen, the page names the school's admin and no phone or
  email. The same holds when Anita (admin) had named herself and the admin
  account is handed on to Kavita ([leaving](leaving.md)): the page says Kavita,
  without Anita's phone or email, until Kavita chooses again
  (`family_consent_contact()` against `staff.held_since`, #1960).
- **It never closes its own door.** The parent's functions ask
  `family_consent_school()`, not `is_guardian_of()`, so whatever a "Don't
  agree" closes, the parent can still change the answer, for as long as the
  family reads the child after leaving (`family_window_open()`).

The older table `consents` (`20260629130000`) has no writer and is not used
here.

## The screens

- **The parent's page** (`app/parent/ConsentPage.tsx`) opens by itself on Home
  after the parent has confirmed a child as theirs, before anything else of the
  family's, once for each school, for every child of theirs there at once. It
  draws whatever the words in force say, so its text is never in the code:
  `lib/parent/consent.ts` lists the parts a row of words must have. In a line,
  `{name}` is the child's full name, `{child}` the first name, `{one|many}`
  takes its second form for two children or more, `**words**` are bold and
  `[words](https://…)` is a link. Two parents on one sign-in say who is
  answering. "Agree" and "Don't agree" are the same size, and nothing is ticked
  beforehand. It always opens at its top, and a page that changed while the
  parent read it (its words, a name, a child taken off the family's list, a
  parent given a sign-in of their own) is drawn afresh and says so there.
- **The answer** stands on the child's page under Consent, with Change, which
  opens the same page (`/parent/consent?child=`). It sits outside the family's
  gate, so a "Don't agree" that closes the family's pages never closes the way
  back.
- **A copy** of every answer the record gains, with the page as it was read
  (every parent of the sign-in named) and who answered, goes to the family's
  email (`lib/email/consent-copy.ts`): the same
  answer on the Hindi page is a new one, the same button pressed twice is not.
- **What a "Don't agree" closes** is read, not assumed: a child who has an
  answer and is not among the children the family may read shows as closed on
  Home (`ConsentClosed.tsx`). Today nothing is closed.
- **A member of staff who is also a parent** keeps the way to the parent side in
  the staff menu, or above Your bus for a driver or a marshal, whatever they
  answered (`lib/parent/is-parent.ts`), because
  that is where the answer is changed, and a question they asked the office as a
  parent still shows as theirs, never as one to answer (`staffMe()`,
  `lib/requests/read.ts`). What they asked about a child whose pages are closed
  to them stays on their staff lists, because their parent side leaves it out.
- **The office** sees under Consent on Students, for the children it admits,
  each Section's families who have not agreed or not answered, with their names
  (`app/[school]/students/Consents.tsx`), and on a child's record who answered
  and when, the earlier answers below (`ChildConsent.tsx`). A child who left
  shows "Not answered" for as long as his family is asked: the days the school
  keeps families after a last day, 90 unless it chose another number
  (`familyAsked()`, compared with the database in
  `supabase/rls.integration.test.ts`).
- **The admin** chooses whom families ask under Settings, "Families' data
  questions" (`FamilyContactCard.tsx`), and may do so before the words start.

## Not built yet

- What a "Don't agree" closes: a migration of its own, so the choice can change
  without touching the record. It has to close the same things for a parent who
  has not answered yet, because the bell, the meeting bar and the Ask Rahat box
  are drawn around the consent page and read the child's day by themselves.
- The words themselves. Once they are in force every parent of the test stack's
  sample school is asked too, so that change gives the journeys' parents an
  answer first.
- The screens of the signed paper form: printing it from a child's record, and
  uploading the signed one there.
