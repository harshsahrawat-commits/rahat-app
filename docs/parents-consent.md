---
purpose: How a parent is asked, at first sign-in, whether the school may keep their child's record in Rahat. What the law asks of that page, the owner's decisions, how each answer is recorded, and what is not built yet
read_when: Changing family_consent_words, family_consent_contacts or family_consent_answers, consent_words(), parent_consents(), answer_consent(), child_consents(), families_consent() or set_family_consent_contact(), the consent page's words or its screens, or adding anything new Rahat keeps about a child or a family
kind: living
verified: 2026-12-22 at be2f530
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
  office sees "Not agreed" and can call them. Not built yet.
- **In English only for now** (22 December 2026), like every Rahat screen. The
  law's other languages, due by 13 May 2027, are issue #1688.
- **The admission form is its own piece of work** (22 December 2026), kept
  simple: this page's words are not on it, and every parent is asked at first
  sign-in whatever that form said.

Asked again only when what is kept, why, or who sees it changes, never for a
corrected wording or a new language: the project's own reading of the law, not
put to the owner as a question.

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
- **Which answer stands** (`family_consent_standing()`). An answer is replaced
  by a later one from the same sign-in, whoever gave it (a father and a mother
  who share one sign-in give one answer), or from the same parent on any other
  sign-in. One nobody has replaced counts while its sign-in is the child's
  confirmed parent and still speaks for the parent who gave it
  (`family_consent_speaks_for()`): a father who answered on the mother's sign-in
  and then gets his own is asked again there, and so is she on hers. Every
  answer stays on the record, and a replaced one never counts again: when his
  later no had replaced her yes, or he said no on his own sign-in and the office
  then gives the sign-in back to her, she is asked again, not taken to have
  agreed. A yes is taken back, and a no changed, through the same
  `answer_consent()`.
- **The school's side.** `child_consents()` gives one child's answers to the
  admin and to staff whose `pupils.family` or `pupils.admit` reach holds the
  child, and to a parent their own. `families_consent()` gives the office, Section by
  Section, the children none of whose parents has answered and those whose
  parents answered and none agreed: one parent's yes is the family's yes.
  `set_family_consent_contact()` is the admin's; once that person has left, or
  before one is chosen, the page names the school's admin and no phone or
  email.
- **It never closes its own door.** The parent's functions ask
  `family_consent_school()`, not `is_guardian_of()`, so whatever a "Don't
  agree" closes, the parent can still change the answer, for as long as the
  family reads the child after leaving (`family_window_open()`).

The older table `consents` (`20260629130000`) has no writer and is not used
here.

## Not built yet

- What a "Don't agree" closes: a migration of its own, so the choice can change
  without touching the record.
- The page itself, the office's and the admin's screens, and the words.
- The signed paper form of a parent who never signs in.
