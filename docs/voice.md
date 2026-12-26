---
purpose: Rahat's voice as built so far, namely the speech service it listens through (Sarvam), the speech route and the count of what speech costs, the Speak control that listens in the browser, the spoken-marks reader and "Speak marks" on the test sheet, the spoken register and "Speak the register", speaking into the bar and into a box, the question about a name Rahat could not place and its test, the spoken request bank, the voice trial and how to run it, and the decisions behind them
read_when: Changing anything that listens to a teacher, the speech service or its key, the speech route or speech_uses, the spoken-marks reader, Speak marks on the test sheet, the spoken register or Speak the register, the bar's microphone, a box spoken into (a remark, a notice, a mark's note), who a misheard name is taken for, or the voice trial
kind: living
verified: 2026-12-26 at 6209647
---
# Rahat's voice

A teacher talks to Rahat the way they would talk to a colleague typing for them: "Aarav Sharma forty-two,
Bikash absent", "open 8-B's register", a remark spoken into its box. A speech service only writes down what was
said; Claude does all the thinking, and plain code puts a spoken mark on a child. Rahat never talks back: answers
appear on the screen. This file describes what is built: everything the voice plan in the project files
(`step-6/voice-plan.md`) set out to build. What is left is the trial's verdict on Sarvam (section 4), the spoken
request bank's second paid run (its first fell short; section 2), and Hindi after English (the build plan's decision 4a).

## 1. Decisions

| Date | Decision |
| --- | --- |
| 30 Oct 2026 | Spoken English first, a speech service that does well with Indian accents, Hindi later; a back end where the service can be swapped (build plan, decision 4a) |
| 14 Nov 2026 | **A non-Anthropic speech service may write down what people say**, like JEV; Claude does all the thinking (the owner's answer 1a) |
| 14 Nov 2026 | **Answers on the screen only.** Rahat never talks back ("that is something I would never build", answer 2a). Voice notes between teachers are a later idea, not part of this |
| 14 Nov 2026 | **Names always work; after "roll order", bare marks fill the next child, and a name moves the place** (answer 3c) |
| 14 Nov 2026 | **Trial voices are the owner plus three to five family or friends**, for now (answer 4a) |
| 14 Nov 2026 | **Sarvam only**, with the ₹400 the owner put in his Sarvam account: no ElevenLabs, Google or Microsoft, and no four-service trial. The trial checks Sarvam against the two bars instead |
| 14 Nov 2026 | **Speech goes to Sarvam a piece at a time, cut at the teacher's pauses, through Rahat's server** (the build thread's choice; the owner can overrule it). Sarvam has no short-lived pass for a browser, so its live connection would need the key in every visitor's browser; its one-request path takes the names list for certain, needs no new package and works the same on the Mac and on Vercel. A mark still appears about a second after she says it; what is lost is seeing words appear while she is mid-sentence |
| 22 Dec 2026 | **A misheard name is worked out from who is speaking and what they can open** (the owner, by voice: "we use things such as contextual awareness. To see what that specific user, who it is, what they have access to, and then like figure out what they were trying to say", then "build this and test it"). The coordinator set the bounds: an offer for one tap, never a silent change; never on the class attendance page; switched off. Having heard the test's results the owner chose the model the same day ("let's go with Opus 5.5"), asked at low effort as tested; it stays switched off until the owner says to turn it on (section 6) |
| 26 Dec 2026 | **Speak marks and Speak on the class attendance page each have a switch of their own, both off** (`SPEAK_MARKS`, `SPEAK_ATTENDANCE`), so the fresh voice test can turn on one without the other: the class attendance page saves each status at once and tells the family, so a wrong status there is worse than a question back (the coordinator, after the owner chose that the readers also read attendance lines). Sarvam's key alone still gives the bar and the boxes a microphone |

## 2. The speech door and Sarvam

`lib/speech/door.ts` is the one shape every speech service takes, so nothing else in Rahat names a vendor. It has
two ways in, both with 16 kHz, 16-bit mono samples: **a piece at a time** (`Transcriber`: one stretch of speech in,
its words and the seconds billed back), which Rahat's screens use, and **live** (`SpeechService`: samples fed
100 ms at a time, partial and final words back), which the trial compares it with. `lib/speech/stand-in.ts` has a
scripted service of each kind for tests. The Speak control below is how a page listens; the test sheet shows it
("Speak marks", section 3), and so does the Ask Rahat bar ("Speak in the bar", below).

`lib/speech/pieces.ts` cuts speech into pieces at the teacher's pauses, as the browser will while she speaks: a
piece ends after 0.7 seconds of quiet (longer than the gap between words), when she lets go of the key or presses
Stop, or at 25 seconds. A 20 ms stretch counts as speech when it is three times louder than the room, whose level
is the quietest stretch of the last five seconds, so a fan or a TV is learnt within five seconds while a sentence,
which always dips between words, never is. A little quiet is kept either side of the speech so words are not
clipped, the pause itself is not sent (so it is not paid for), and a click or a cough alone is dropped.

`lib/speech/sarvam.ts` talks to Sarvam with the model in `SPEECH_MODEL` (`lib/ai-models.ts`): **Saaras v4**,
Sarvam's latest and recommended model, in Indian English (`en-IN`), at ₹0.49 a minute before GST. It is told the
names on the page as "keyterms" (up to 50 terms of up to 64 characters; "Rahat" and each name as the register
spells it, or the separate words of the names when the full names do not fit), so "Lalremruata" comes back spelt
as the register has it. For a member of staff, the school's own words follow the names while room is left: its
subjects with their short names, its Classes and the codes in the names of its newest 200 tests ("UT-2", "FA1",
"SA-II", "UT 2"), taken one from each in turn so all three have places beside a full class page, as that person can
already see them (`lib/speech/school-words.ts`, read as the person and kept ten minutes), so "EVS", "UKG" or "UT-2"
comes back as the school writes it. None comes from a table about a person. A teacher types a test's name freely
("Retest - Riya"), so only its codes are told, never the rest, and a name of whole words ("Half-Yearly", "Unit Test
2") is not told at all, since Sarvam writes everyday words without help; the one name that could still pass is one
typed in capitals with a figure beside it ("RAM2"). A failed read leaves the piece told the names alone. The echo check (`lib/speech/echo.live.test.ts`, `SKIP_ECHO_CHECK=0 npx vitest
run` on it; run on the Mac on 22 December 2026 for about ₹0.29) sent Saaras v4 silence, a room's hiss, a fan, a
cough and three knocks, told the 40 trial names and told nothing: it wrote nothing back for any of them, so a list
of words told to Sarvam does not come back on its own. A piece goes to Sarvam's one-request speech-to-text
(`https://api.sarvam.ai/speech-to-text`, under 30 seconds of audio each), which lists keyterms for Saaras v4; the live way goes to its realtime WebSocket
(`wss://api.sarvam.ai/speech-to-text-realtime/ws`), where Sarvam's own pages disagree on whether keyterms work, and
`npm run speech:check` settles it. Either way the key goes in a header from Rahat's server and never reaches a
browser: Sarvam has no short-lived pass for one, and its live connection would take the whole key from the
browser, which is why the screens send pieces through Rahat's server instead.

**The speech route.** A screen sends each piece to `POST /api/speech` (`app/api/speech/route.ts`, with its checks
in `lib/speech/hear.ts`) as a form: the school's id, the side (staff or parent), the page, the names on it as a
JSON list and the piece as a 16 kHz WAV under 25 seconds. It answers only a signed-in person, by cookie or bearer
token, who belongs to that school on that side today (`memory_side_open`, asked as them), at most 40 pieces a
minute each (a failed piece counts too, so a screen that keeps resending stops there); it sends Sarvam the piece, the names and, for staff, the school's own words, with the key it holds, and the words go back to the page.
Rahat keeps no recording. A form with no declared length, or one too big to be a piece, is refused unread.
Without `SARVAM_API_KEY` it answers "Voice isn't switched on for Rahat yet." (503).
Sarvam's one-request speech-to-text takes 60 pieces a minute for the whole of Rahat on the pay-as-you-go plan
(100 on Pro, 4,000 on Growth; docs.sarvam.ai, "Pricing, Credits & Rate Limits"), which is about two teachers
reading marks at the same moment, and the reason one person's 40 stays below it; when Sarvam refuses for that,
the person is asked to wait a moment (429, with `Retry-After`) rather than to say it again. A school's voice needs a bigger plan before many teachers use it at once.

**What speech costs** is counted the way every question Rahat answers is (`rahat_runs`): each piece Sarvam bills is
one row in `speech_uses`, whether it wrote the piece down or answered too late or unreadably (migration `20261114170000_speech_uses.sql`), with the school, the person, the
side, the page, the model, the seconds sent and the cost in rupees before GST at the price the server knew, and
never the words or the sound. Rahat's server adds rows with the service role, which can do nothing else there; a
person reads only their own rows while they belong to the school on that side; nobody else reads them, the
principal and the admin included, until the economics session decides who sees a school's totals. Nobody changes
or removes a row: a school's rows go with the school, and a removed sign-in leaves its numbers with no person. A
failed count is logged and the person still gets their words. To read a school's speech over the read-only
connection: `select school_id, model, count(*), sum(seconds), sum(cost_inr) from speech_uses where heard_at >
now() - interval '7 days' group by 1, 2;`

**The Speak control** (`components/speech/useSpeak.ts` and `SpeakButton.tsx`, with the listening itself in
`lib/speech/listen.ts`) is a button a page shows: a press opens the microphone, another stops it. An audio worklet
on Rahat's own address (`public/listener-worklet.js`, which the page's script rule allows as `'self'`) hands
the page the microphone's samples; they become 16 kHz mono (Chrome hears at 16 kHz itself when asked; another
browser's 48 or 44.1 kHz is averaged down), are cut at her pauses as above, and each piece goes to the speech route
with the page's names. The names are tidied first, because the route refuses a whole piece over one bad name: spaces
tidied, blanks and repeats dropped, each cut to 100 characters at a word (a child's name may be 120 at admission),
at most 500. The words come back to the page in the order she spoke, even when a later piece is written down first.
Listening stops by itself when carrying on cannot help (signed out, not this school's, voice not switched on;
the words she was saying are then not sent to be refused again), after a minute without words the page could use
(the page says which words were for it, so a microphone left on keeps sending the staff room's talk for a minute at
most, and the talk still being heard then is not sent), when the microphone goes away, and when the page closes; the
page shows why in words. While the microphone is opening, a second press cancels. One Speak control listens at a
time on a page: starting one (the bar's, say, beside Speak marks) stops another, whose words already said still
reach its own page, so words meant for one never land in the other. A piece lives in the page only
until it is sent. Rahat's pages may ask for the microphone (`Permissions-Policy: microphone=(self)` in
`next.config.ts`); the browser still asks the person first, and no other site shown inside a page may ask.

**Speak in the bar** (the voice plan's V4; `components/app/AskRahat.tsx`). Where the server can hear
(`speechIsOn`), the Ask Rahat box has a microphone beside it, and the bar a microphone beside its field, staff and
parents alike: a press opens the bar and listens, another stops. Holding ⌘K (Ctrl+K off a Mac) listens for as long
as the key is held, and a quick press still opens the bar to type, as it always has: the wait before listening is
0.4 seconds (`HOLD_TO_SPEAK_MS`), and letting go of the K or of Ctrl ends it. A Mac sends no K let go while ⌘ is
down, but a held K repeats, so there a hold starts once K repeats (a quick ⌘K with ⌘ held a little longer is still
a press) and ends when ⌘ is let go or K stops repeating for two seconds (`MAC_REPEAT_GAP_MS`); repeats of a K still
held after Ctrl is let go are not typed. What the person says is added to the field in front of them, the panel's
while it is open, for them to check and change; when the first words of a listening come back and the bar's field
still holds the last question asked, exactly as it went (left selected, so typing replaces it), they take its place,
as typing would, also while its answer is still coming; words typed into the field meanwhile keep it; nothing
is asked until they send it, and sending while Rahat is still listening, or still writing down the last words,
stops listening and, when words are still to come, waits for them instead ("Writing down what you said…"); when
none are (a pause, or a microphone still opening, which has heard nothing), the typed words go. Once the field is full, more words are not for it, so talk in the room ends
the listening after its quiet minute. The bar sends Sarvam no names of its own ("Rahat" is always among them).
Closing the bar stops listening and drops words still on their way, so they do not fill a field the person has left
and are no longer waited for. Rahat never answers aloud: the answer comes as it does for a typed question.

**Speak into a box** (the voice plan's V5, first half; `components/speech/SpeakIntoBox.tsx`, with the joining in
`lib/speech/speak-box.ts`). Where the server can hear (`speechIsOn`), three boxes a teacher writes in have
"Speak" beside them: the remark box (above it, with the child's name sent so Sarvam spells it as the register
does), a notice's words (above them, with no names), and the note beside a mark on a test sheet (under the open
note, with the child's name). What she says is added at the end of what the box holds, after a space, or straight
on in a new line she has started; nothing already in the box is read or changed, and nothing is saved until she
saves. In the remark box and a mark's note, a capitalised name in the new words that differs from a name the
school writes only by vowels and h's ("Kabeer" for Kabir, "Savik" for Souvik) is written as the school writes it
when that is the only name near it, and a line under Speak says so ("Names written as the school writes them: Kabir (heard "Kabeer")."), so she can change it back
(`lib/speech/name-spelling.ts`, #1550). A word one whole letter away ("Rohit" with only Mohit) is left as heard,
and so are everyday capitalised words (days, months, languages, subjects, places, festivals, and English words a
slip away from a common name, and "Rahat" itself: `lib/speech/everyday-words.ts`), so "Sunday" never becomes Sundar. The school's names
are cut into words the way the spoken words are, so "Mohd. Faiz" and "S.Priya" stay as written, and a child the
school writes with an initial ("Kabir R") is still written Kabir when heard as "Kabeer". Two heard words are
never joined into one name (the coordinator, 22 December 2026, after the review of #1586: every way of joining that
was tried also swallowed a word the teacher said, and "In Class VI Raaj" became Viraj), so a name heard as two words
("Lal Remruata", "Subha Shree") stays as heard for the teacher to correct, and where the two together would fit one
child or more, even a whole letter away ("Jai Laxmi" for Jayalakshmi), and either alone fits another name, both
stay as heard, also across a hyphen and when one half is an
everyday word or another child's exact name, so "Shri Harsha" beside a Harsh never names Harsh and "San Geeta" beside
a Gita never names Gita; only one- and two-letter everyday words ("As", "In") stay out of this (#1607 brings joining
back). A name left as heard is what section 6 asks about, where that is switched on. The names it checks against are only ones the teacher's page already shows
her: the child and the classmates in the child's Section today for a remark (`readKnownNames`, which reads
through her own access), the sheet's children for a note. What is sent to Sarvam is unchanged.
Saving while words are still on their way stops listening and does not save yet ("Your last words are still being
written down. Try again once they are in the box."), so a remark is never saved, nor a notice sent, without the end
of what was said; when nothing is on its way (a pause, or a microphone still opening), the save goes ahead. While
a save runs, Speak ignores presses, as the page's other buttons do. The note's box is drawn only while the note is open, so closing it
any way stops listening and drops words still on their way. A box that cannot take all
the words takes the whole words that fit, never half a word, and stops listening ("The box is full, so Rahat
stopped listening."), dropping words still on their way; changing the box takes that line away. Opening the microphone
for a box stops Speak marks if it was listening, as any second Speak control does.

**Spoken requests to the bar.** When the words spoken in the bar are sent, they are read as a typed question is
(`docs/rahat-bar.md`, "Going to a page"), with two things a speaker does and a typist does not, in a request that
asks to go somewhere ("open", "go", "show", "take", "bring"): the sounds a speaker makes ("umm", "uh") and the
words said before the request starts ("Okay, so, Rahat, ...") are left out, so "Umm, Rahat, open 8-B's register"
opens it, and a Section's number said as a word is read as its figure ("open the register for eight B")
(`lib/agent/pages.ts`). "Rahat, open the register" with no Section opens the one register the teacher takes, or asks
"Which Section?" and never guesses one: the teacher presses its button, or says or types the Section's whole name, so
"Okay, eight B" opens 8-B's, while "yes, 8-B" or "the 8-B one" is a question of its own (#1583). A Section's name is read
word by word, so "eight B" is VIII-B in a school that writes Roman numerals, "Standard nine" is Standard IX in one that says Standard, and "Class 1, 2" is never Class 12 nor "Class I, II" Class III (#1813, #1818). The thirty requests of the trial's scripts are a test of which ones open a page with no model. A child's
name in a spoken request is found by the marks sheet's rule (section 3) on the bar's attendance and marks cards,
over every child the teacher could mean unless they named the Section in that message or a later one, or named it
earlier and answer Rahat's question about that Section alone, or are on its page, and its spelling counts as the speech service's guess: a Mohammad beside a Mohammed, or a Riya beside a Ria, is
asked about. The bar tells Rahat when no word of a question came from listening, and each message is judged on its
own, so a name said and then answered with a typed "yes" still counts as spoken (`docs/rahat-bar.md`, "The register";
#1550; the review of #1636).

**The spoken request bank** (the voice plan's V6; `lib/agent/spoken-bank.ts`). Thirty-one requests said at the
seeded dev school by its teacher or its principal, most of them the trial's thirty with its 8-B and its children's
names turned into the seed's, written the way Sarvam writes such words down: a Section without its dash ("4A", as
it wrote "four A" in the Mac check of 15 November 2026) or as words ("four A"), a sound or Rahat's name said first,
a full stop at the end, and a name spelt as heard ("Kabeer" for Kabir). Each names the page Rahat opens with no
model, or the answer that is right (the tools it reads with, its card, words it says), and the pages the person may
not see. The voice gate asks that spoken requests reach the right page or answer at least 95 times in 100, and
never a page the person may not see. The page half costs nothing and runs with `npm test`
(`lib/agent/spoken-bank.test.ts`, with the dev school's Sections and what its teacher's and principal's menus
reach). The rest is asked through the race's harness as the bar asks, a page first and then Sonnet 5.5 at medium,
each request as its person asking themselves: `npm run race:spoken`, on the everyday local stack freshly seeded,
with the Claude key; eighteen requests reach the model, and it stops at US$1. Its report gives the gate's
verdict and every whole answer (`docs/rahat-bar.md`, section 9). Its first run, on 22 December 2026, got 27 of 31 right,
short of the gate; two of the misses were the bank's own expected answers, now corrected, and two were "Kabeer" for
Kabir, which the bar's register card and its search for a child now take as marks dictation does, by the name's sound
(`lib/speech/heard-names.ts`, #1536). A second run follows.

The microphone settings Rahat asks the browser for (one channel, the browser's echo cancelling, noise suppression
and level control) are in `lib/speech/microphone.json`, read by both Rahat and the trial's recording page.

## 3. The spoken-marks reader

`lib/speech/spoken-marks.ts` turns the words of a stretch of speech into marks for the rows of an open mark
sheet, with no model: the child named (in any order of first name and surname, with spellings smoothed, a
roll number allowed), the mark as the sheet would take it typed (`parseMark` in `lib/marks/sheet.ts`), "absent",
"full marks", halves and quarters. **A mark is read whole or not at all** (#1863; the coordinator, 26 December 2026):
"twenty and three quarters" is 20.75 and "three quarters" 0.75, but when words that belong to the number cannot be
read ("twenty three quarters", which can be 23 or 20.75, "four two", "one hundred and five", "42 point"), or
when a pause cuts "and a half" off from its mark, the box stays empty and Rahat says which words it did not catch
(`readMark`). An "um" or an "okay" before the half changes nothing (`partFrom`). In roll order the next bare mark then waits for a name. After a pause only the mark just spoken is taken
back (`lastWhole`): never one typed over since, an older one of the same child, or one from before "Speak marks" was
pressed again. "Half pants not allowed" is talk, not half a mark (`endsPart`), also when a pause comes before the next
child. With a Kartar on the sheet, whom the speech service writes as "Quarter" (`HEARD_AS_QUARTER` names the few
spellings), a "quarter" can be his name, and Rahat asks where it can be either (`quarterAt`). It never guesses: two Aaravs, a name not on the
sheet, or a near miss shared by two children is asked about, and a mark the sheet would refuse is shown as refused.
A name the speech service spelt a little differently ("Lalremurata" for Lalremruata, "Savik" for Souvik) is taken only when exactly one
child on the sheet fits (`couldBe`: a slip is a letter changed, added, dropped or swapped with its neighbour, and
a vowel or an "h" counts half; a name of four letters or fewer may differ only by an "h" after a consonant, five or
six letters by one slip, seven to nine by one and a half with at most one whole, longer ones by two); Aadhya and
Aditya are never mixed up however either is spelt, and a name said twice ("Pranjwal Prajwal") counts once, but only
when its first word fits no child but the one the second names: "Rohit, Mohit 40" with both in the Section asks
(#1550, 22 December 2026; the review of #1586). A heard word that is itself another name a slip away ("Vijay" with
only a Vinay on the sheet, Varun and Tarun, Karan and Kiran, Harpreet and Gurpreet, Indira and Indra) is asked
about, offering the one child, never taken: the names kept apart, and the ways of writing one name kept together
("Shweta/Sweta"), are listed in `lib/speech/different-names.ts`, checked against about 400 common names (the pairs
still taken are one name written two ways, such as Meera and Mira, or Kavita and Kavitha), and the class attendance page, the Rahat bar and a name respelt in a remark follow
the same list (#1550). Two children whose names are one name written two ways (Mohammad and Mohammed, Sweta and
Shweta, Ria and Riya, Jay and Jai, Souvik and Sauvik, or a pair kept together in that list) are both asked about
when either is spoken, because the speech service chose the spelling (`spellingTwin`; the coordinator, 22 December
2026). The slips and the name said twice are the marks sheet's rule; the register keeps the stricter one, with the
same two questions (section 5). A roll number of three figures or more run together with its mark ("Roll 1748") may
be roll 17, mark 48 when one split fits the sheet, no child has the whole number as their roll and no mark follows
("got" and "has" are stepped over); even then nothing is saved: "Which child is ...?" offers roll 17's child with
the 48, for the teacher to tap. Two figures ("Roll 42 got 30") are never split, since they could be a roll number by
itself. "No", "sorry", "undo" and
"scratch that" take back the mark just heard, and a bare mark straight after a correction is the corrected
child's. After "roll order", bare marks fill the next child in the sheet's order who has no mark yet; a name
moves the place, and a correction of an earlier child leaves the place where it was. A word that is both a name
and a number ("nil", with a Neel in the Section) is read from what is around it, and guessed neither way when
it could be both. **After a mark whose child Rahat could not settle the place is not known** (#1624, 22 December
2026: a doubtful name is asked, never guessed). "Swavik thirty six" with no Swavik, "Aarav eighteen" with two Aaravs,
or "nil, fifteen" that reads two ways: a bare mark after it is asked about ("Didn't catch whose mark ...") and no row
is highlighted, until she names a child from the place on, says "roll order" again, or answers the question with
nothing said since (`Dictation.held`). Where a dictation stands is carried from one stretch to the next (`Dictation`).

**Speak marks on the test sheet** (voice V3; `app/[school]/marks/tests/[testId]/SpeakMarks.tsx`, with the
reading in `lib/speech/speak-marks.ts`). Above the rows of a test that is still unpublished, the group's teacher
presses "Speak marks" (the Speak control) and says each child's name and mark. Each piece's words are read over
the sheet's rows as they stand that moment; a name left at the end of one piece is joined to the next piece's
words, because she may pause between a name and its mark, but when the joined words name no child and the
piece's own words name one, the left-over words were talk in the room and the piece is read on its own (never a
bare mark alone, which could land on the roll-order child). Every mark for one child is saved at once through
the same `saveMark` a typed mark uses, so it meets the same checks and is put back if refused; nothing reaches
parents until Publish. "What Rahat heard" lists, newest first and eight at most, the words of the latest piece
and what each did: a mark saved, a mark refused, "Which child is ...?" with a button for each child it could be,
a name not on the sheet (with an offer, where section 6 is switched on), a mark taken back (the child gets back whatever the row held before), "Going in roll
order" and the next child. In roll order the row filled next is tinted and marked "Next". Rahat never answers aloud (answer
2a). The button shows only where Speak marks is switched on: `SPEAK_MARKS=on` on a server with Sarvam's key
(`speakMarksEnabled` in `lib/feature-flags.ts`). It has a switch of its own, apart from Speak on the class attendance
page, so the fresh voice test can turn on one and leave the other off (the coordinator, 26 December 2026); the
microphone in a mark's note box needs only the key, as a remark's box does. Both switches are off everywhere until the
fresh voice test has passed for that screen and the owner says to turn it on.

## 4. The voice trial

Before voice is switched on for schools (Sarvam's key set on the live site, and `SPEAK_MARKS` or `SPEAK_ATTENDANCE` for
the screen that passed), the trial checks Sarvam against the
two bars set on 30 October 2026: on
the mark lists, **at least 95 in 100 marks land on the child named without Rahat asking**, and **never a mark on
the wrong child**.

- **The scripts** (`lib/speech/trial/scripts.json`, written 30 October 2026): the sheet "8-B, Mathematics, Unit
  Test 2", out of 50, with forty hard names; the mark list in eight lines, seven hard cases and a roll-order line;
  five Hinglish lines kept for later and not sent; twenty remarks; thirty requests to Rahat; and the mark list
  again with a fan or the TV on.
- **Recording** (`npm run speech:record`, `scripts/speech/record.mjs`): a page at `http://localhost:3200` on the
  owner's Mac. Each person types a label and where they grew up, then reads one line at a time (**Next**, **Redo**,
  **Stop for now**); each line is saved at 16 kHz as `~/Desktop/Rahat-voice-trial/<label>-<region>/<line>.wav`,
  outside Rahat's code. The page answers only itself, opened as localhost (another web page cannot send it a
  recording), sends nothing anywhere, and keeps two people apart: a label already taken asks for another. Its
  first card says in one line what it records, where the recordings stay, that they go to Sarvam only to be
  written down for the test, and that they can be deleted whenever the reader asks.
- **The fresh test** (`lib/speech/trial/scripts-2.json`, written 22 December 2026): before any real school, three
  new readers read a second sheet, the same "8-B, Mathematics, Unit Test 2" out of 50 with forty new made-up names
  from every region, no word of them on the first sheet or anywhere in Rahat's speech code, its word lists or its
  tests (`lib/speech/trial.test.ts` holds it), so the names Rahat's rules were tuned on cannot flatter the result:
  its eight mark lines and eight hard cases, then ten lines a Class teacher says over the class attendance page
  (added 26 December 2026, after the owner chose that the readers read attendance too: names that sound alike, two
  children of one name, "everyone else is present", by roll number, a correction, how long a leave holds, "late"),
  twenty-six lines each. The attendance lines' right answers were written before anything was recorded and stay
  fixed: 26 statuses a reader, and a child the line names with a word that is not one of the register's four
  marks ("late") may hold nothing, or present. `SPEECH_TRIAL_SHEET=2` picks it for both
  `speech:record` and `speech:trial`, and its recordings go to `~/Desktop/Rahat-voice-trial-2/`;
  `SPEECH_RECORD_PARTS=marks,hard,attendance` shows a reader only those parts of a sheet, and a part the sheet has
  not stops the page before it starts. Each reader's `speaker.json` names the sheet they read (none named means the first),
  and because both sheets use the same line ids, the page refuses to record and the trial refuses to play a folder
  that holds any reader of the other sheet, so `SPEECH_TRIAL_DIR` pointed at the wrong folder never scores marks on the wrong children.
  The other readers' recordings stay on the Mac, never in the repository.
- **The ten-second check** (`npm run speech:check`): one short sample spoken by macOS's own voice, sent to Saaras
  v4 in pieces told the forty names (Rahat's way), in pieces told nothing, and live told the names; it reports
  whether each worked, what it wrote and what it billed, and whether the live connection takes the names. Under
  ₹0.25.
- **The trial** (`npm run speech:trial`, scored by `lib/speech/trial.ts`): every recording is sent the way Rahat
  will send a teacher's speech. `pieces-names`, cut into pieces and sent to Saaras v4 told the names, is what Rahat
  ships and hears everything; on the mark lists only, `pieces-plain` does the same told nothing, to show what the
  names add, and `live-names` streams the recording at real speed over the live connection, to show what the
  live way would have given. The delay reported is the one a teacher would see after her last word: the pause
  that ends a piece and Sarvam's answer to it, or the live connection's last words. Each mark line's words are read by the
  spoken-marks reader over an empty sheet and compared with what was read out; remarks and requests are scored on
  words wrong, names spelt as the register does, and every "not" and "no" kept. Each attendance line's words are
  read the way the class attendance page reads them (`hearOnRegister`), piece by piece as Sarvam answered each
  piece (`pieceWords`; an older answer is read as one piece), over a fresh register: a status saved at once, a
  child it asks about left unmarked, "no" and "undo" taking the latest back. A status the page saved that a later
  one replaced counts as a wrong status too, unless the line gives or allows it, since the family was already told
  it (shown as "saved, then replaced"); one taken back with "no" or "undo" does not. Its bars are the marks' own: at least
  95 in 100 statuses saved as said without asking, and never a status on the wrong child or the wrong status on the
  right one, since the page saves each at once and tells the family (a question back is fine). The report also
  gives each reader's marks and statuses and, on the second sheet (its `readerFloor`), whether every reader got at
  least 92 in 100 of each (47 of 51 marks, 24 of 26 statuses), so one voice Rahat hears badly is not hidden by the
  others; there every reader reads every line, so while one has not recorded a line (the attendance lines, say), or
  fewer than the sheet's `readers` (three) have recorded at all, no bar is judged. It states the expected cost first
  and refuses to start above ₹150 (`SPEECH_TRIAL_MAX_RUPEES`), counting whole recordings, so the real cost is
  lower (pieces leave out the pauses); about ₹70 to ₹100 for six speakers. Pieces are sent at most 50 a minute
  across the whole run, under the 60 a minute Sarvam's one-request speech-to-text takes on pay as you go
  (`SPEECH_TRIAL_REQUESTS_PER_MINUTE`), so a full trial takes about twenty minutes. Answers are
  kept in `trial-results.jsonl` as they come, so a stopped run resumes without paying twice (the newest answer for
  a recording counts), and the report is written beside the recordings. A refusal for credit or the key, or five
  failures in a row, stops the run; the report then says how many recordings are missing, and the bars are not
  judged until every recording has an answer.

Both paid commands read `SARVAM_API_KEY` from the shell or `.env.local` (the last line counts) and print only its
length. Neither runs in CI.

## 5. The spoken register

`lib/speech/spoken-register.ts` reads a register called aloud ("Aarav present, Sakshi absent, Riya on leave") into
statuses for the register's rows, with no model, the way the spoken-marks reader reads marks; the register uses it
("Speak the register", below). It matches each name with the spoken-marks reader's `matchChild`, on its stricter
rule (`"strict"`): a name that fits two children or none marks nobody, and the screen asks, but only a one-letter
near miss on a longer name is taken, never a wider slip ("Savik" with only Souvik in the Section marks nobody), and
a name said twice is never cut to one ("Dev, Devansh absent" marks nobody). A heard word that is another name
("Vijay" with only a Vinay) and a name a child of the Section shares written another way (a Riya and a Ria) are asked
about here too (section 3). The class attendance page saves each
status the moment it is heard, with no step where the teacher sees the child's name before it is saved, and a
family's "Waiting for you" can say a child was marked absent as soon as it is; so a slip is not taken there until
it has such a step (the coordinator, 22 December 2026, on #1586). The four statuses are
the register's own: present ("present"), absent ("absent", "not present"), approved leave ("on leave", "leave",
"approved leave") and medical leave ("medical leave", "sick leave", "sick"). A roll number names a child too ("roll
number 8 present", "roll numbers 8 and 21 present", "No. 8 present", "8 present"), as a register is often called by
number; "Harsh and Sakshi absent" marks both, and so does "8, 21 absent". How long a status holds, said straight
after it ("on leave for two days", "absent since Monday"), is left out, so the next child is still read. "Late"
after a name ("Harsh late", "Harsh came late", "Harsh ten minutes late", "Harsh late by ten minutes") saves nothing
for that child, since Rahat has no late mark (`docs/school-architecture.md`, "A school's own attendance marks"): a
`late` call says so, how late is left out ("late ten minutes", "late for 10 minutes" and "late by 5" too; a number
is part of how late only straight before its word of time, so the roll number in "12 half an hour late" stays the
child's), and the child after it is read as usual. Where "late" meets a status, a comma and a full stop read
differently, because a full stop, a colon, a question mark and the gap between two pieces of speech may start a new
list of names, and a comma does not (the second reading of #2000). A "present" straight after the late line, with a
comma or nothing between and a pause after it ("Harsh late, present", "Harsh late present. Sakshi absent"), is that
child's, so nothing is saved for it and the children after it are read as usual; after a full stop or in the next
piece ("Harsh late. Present: Meera"), with a colon or a name straight after it ("Harsh late, present: Meera",
"Harsh late, present Meera"), and any other status anywhere, it may start the names after it, so it is read as a
status said first. How late said straight after a child's status, the same way ("Harsh present, late", "Harsh
present, came late"), is about that child, so the status stands; after a full stop, in the next piece, or with a
colon or a name straight after it ("Harsh present. Late: Riya", "Harsh present, late Riya"), it is a "Late:" said
before the names. Once a "present" or a "late" was taken as the child's before it, names whose status comes only
after a pause ("Harsh late, present, Meera. Absent, Riya") may have been its list, so they are asked about and the
names after them are read as after a status said first. How late said at the start of the next piece ("Harsh late
by" then "5, Riya absent") belongs to the late line, so no roll number comes of it. The words before "late" are
dropped as talk in the room only when every one is an everyday word and none could be a child's name or a roll
number ("the bus is running late", "sorry I'm late"); otherwise they go into the late line ("Harsh is running
late", "Harsh a bit late", a misheard "Rohan late"). "Late" straight after a correction ("Riya absent, no, late")
gives the late line for the corrected child, and the status taken back is not saved for them again. A "late" said
before any name ("Late: Harsh and Riya"), after a full stop with a name waiting ("Harsh. Late: Riya"), or after
talk ("Quiet please. Late: Sakshi") is read as a status said first: the names after it may be late or have the next
status, so they are asked about and never marked. In a register read status first, every name still waiting for
its status goes into the late line, so none is marked and each is named there, and the names after it are asked
about as after a "Late:" (the coordinator, 26 December 2026, after the fresh voice test's lines showed "late"
joined the next child's name; the review of #2000, which showed a "late" before the names could save the wrong
status, and its second reading, which showed a comma and a full stop must read apart). Every child is named: "all present",
"the rest are present" and a bare "present" mark nobody (`docs/school-architecture.md`: there is no "mark everyone
present", a teacher calls each child's name), except a bare status straight after a correction ("Riya absent, no,
present"), which is the corrected child's. A bare status may also mean the register is read status first ("Absent:
Riya and Harsh. Present: Sakshi"), where a name belongs to the status before it, not after. So from then on the
children named between two statuses are marked only when the two are the same, which is right whichever was meant;
otherwise nobody is marked and the screen asks (an `order` call). Saying those children again with the very next
status answers it and goes back to reading the name first, and so does taking back the bare status that started it;
nothing else does, since the words alone never show the teacher has changed order. "No", "sorry", "wrong", "undo"
and "scratch that" take back what was just heard, all of it when several children were named together, also when
one of them is still asked about; each "undo" after that reaches one thing further back. A comma the speech service
writes inside a name does not split it ("Sharma, Priya" is one child), and a name left at the end of one stretch
waits for its status in the next (`leftover`).

**Speak the register** (the voice plan's V5; `app/[school]/sections/[sectionId]/attendance/SpeakRegister.tsx`,
`lib/speech/speak-register.ts`). Where Speak on the class attendance page is switched on (`SPEAK_ATTENDANCE=on` on a
server with Sarvam's key, `speakAttendanceEnabled` in `lib/feature-flags.ts`; off everywhere until its own lines in the
fresh voice test have passed), the register has "Speak"
above its rows. Each piece the teacher says is read over the rows with the reader above, a name left at the end of
one piece is joined to the next (words left over that name no child and hold no roll number are dropped when the
next piece names one; a name left hanging when she stops is not joined to what she says after pressing again), and
each child's status is saved at once through the same `markAttendance` a tap uses, so it meets the same checks and
is put back if refused. A status the register already holds for the child is not saved again, as a tap on it is
not, so a repeated "Riya absent" leaves her mark one that can still be taken back. One child's saves run one after
another, so "Riya absent, no, present" reaches the register in the order said, and what the child held is read from
what the database last confirmed (`held` in `AttendanceRegister.tsx`), never from a row still showing a status on
its way: a refused save puts the row back to it, and "undo" puts back the status the child had before. A name that fits two children
asks "Which child is ...?" with a button for each, a name that fits none says so, names whose status depends on the
order they were read in (an `order` call) ask, to be tapped on the register or said again name first, and "all
present" says Rahat marks each child by name. A child said late gets the line "Rahat has no late mark, so nothing
was saved. Tap the child's row to mark them." "Undo" puts each child named back as Rahat's Undo on a register card
does: an earlier mark is marked again, and a first mark is taken back (`takeBackAttendanceMark`, so the database
allows it only for the teacher's own mark, unchanged and with no note); `markAttendance` returns the mark's id for
that. A spoken status that was never saved has nothing to take back (nor does "undo" of a question reach the child
named before it); one the child already had changed nothing, so "undo" of it says "... already had Present, so there
was nothing to take back." and a further "undo" reaches the status before it; and one changed since (a tap after it)
is left as it is, with "It was changed since. Tap the right mark instead." The row shows the undo at once, and its
line is written once the register has answered, so it never says a mark was taken back that was not. Rahat never
answers aloud: what it heard and did is written above the rows, newest first. On a day of a child's leave
([children's leave](children-leave.md), "The register") the panel names the children the school was told are on
leave and how to say it ("Aarav on leave"); "Aarav absent" is still saved as said, and the list then says the school
was told and how to change the mark, since Rahat changes no mark by itself.

## 6. A name Rahat could not place

The rules of sections 2 and 3 place a name by its spelling, and what they cannot place they leave: "swavik thirty
six" says no child on the sheet matches, and "Prabhbar's attention drifts" stays as heard in Prajwal's remark. Here
one direct call to an Anthropic model works out who the teacher meant, from who she is and what is on her page, and
Rahat **offers** that child for one tap. **It is built and switched off everywhere** (`HEARD_NAMES`,
`heardNamesEnabled` in `lib/feature-flags.ts`) until the owner says to turn it on; with it off both pages are as
sections 2 and 3 say and nothing more is sent. The model is Opus 5.5 at low effort (`HEARD_NAME_MODEL` in
`lib/ai-models.ts`), which the owner chose on 22 December 2026 from the test below.

**What the teacher sees.** On the test sheet, "Did you mean Souvik Das? Rahat heard "swavik thirty six"." with his name
on a button; the tap saves the 36 as a typed mark is saved. With two children it is "Which child is "swavik thirty
six"?" and two buttons. In a remark and in the note beside a mark the line stands under Speak, and the tap writes the name the
school's way in place of the word heard and changes nothing else. Nothing is saved or changed
without the tap. The marks around the name are saved as they always were, and the line "No child on this sheet
matches" is there at once; the offer takes its place when the answer comes. An offer goes away by itself when it no
longer fits: the child has been given a mark since (`stillOffered`), or she has changed the word herself
(`nameOffers`, both in `lib/speech/meant-offers.ts`). No answer, a slow one (8 seconds, `MEANT_WAIT_MS`) or one that
cannot be read leaves the page as it was.

In roll order the place waits after such a name (section 2), so a bare mark said before she taps is asked about too; a
tap with nothing said since moves the place on past that child. Once she has read on, her marks have set the place, and
a late tap leaves it there (`pickedOnSheet`); it steps past the child she taps only when that child was next.

**When a model is asked.** Only about words the rules left in doubt. A name two children share asks "Which child is
...?" as before, with no model. On a sheet it is the name of a mark that fits no child (`nameHeard`). In a box it is a
capitalised word of the new words that no name on the page holds and that is neither a number nor an everyday word
(`everyday-words.ts`, and `common-words.ts` for the words of remarks and school events), unless a name on the page is
written almost the same ("Monsoon" with a Mansoor in the Section, which is changed only where the word stands once in
the box and not after "the" or "in"); a sentence's first word counts only when it is written something like a name on
the page, and at most four words are asked about at once (`doubtfulNames`, all in `lib/speech/doubtful-names.ts`).
**The class attendance page never asks:** it saves at once, with no step where the teacher sees the name first
(section 5). Nor does a notice, whose words are to families the teacher may not have named, nor the bar.

**What the tap changes in a box** (`nameChange`). The word, and the words beside it when together they are nearer to
the child's name: "Subha Shree", "Subha-Shree", "Meena akshi" and "Lal Rin Pui" go whole. A Class number and a number
stay. A rarer everyday word (`MORE_COMMON_WORDS`) with a capital goes when it is part of the name as heard ("Tree
Bhuvan" for Tribhuvan). One of the most everyday words (`everyday-words.ts` and `COMMON_WORDS`), and any everyday
word in small letters, may be half of the name or a word of hers, and the words around the two say which
(`everydayPiece` in `lib/speech/everyday-piece.ts`). Such a word is compared with the name by its sound: "Call" begins
Kalyan and "Zoo" begins Jubin.

| She said | Meant | The tap |
|---|---|---|
| "Today Sat Wik sang", "Jig met sang", "Today Call Yan left early", "Jig met Dorje sang" (his own surname is nobody he met) | Satvik, Jigmet, Kalyan, Jigmet Dorje | both words go |
| "We met Ali", "Har is absent", "Har is talented" (but "Har is organised the fair" may be Haris), "Rosh sang", "On Sports Day Anand sang", "At the Zoo Bin cried", "On 5th May Hesh joined", "At Phoenix Mall Swavik ran" (a place's own name, one word after "at", "in" or "the", or a town's; but "We saw Rohan Mall Kumar", "In Maths Rohan Mall Kumar did well" and "A prize to Bharat Mall Kumar" may be about one person, so nothing is offered) | Mitali, Haris, Haris, Roshan, Dayanand, Jubin, Mahesh, Souvik | her "met", "is", "sang", "Day", "Zoo", "May" and "Phoenix Mall" stay |
| "Meet Ali tomorrow", "Hi Tish, well done", "We praised Roh it for his song", "Our call Yan is ill", "I taught Sid Art", "At the Zonal Meet Ali won", "At Roll Call Yan was absent", "In Class 8 May Hesh sang", "I saw that zoo Naid Sharma sat", "On Phone Call Yan was rude", "At Theme Park Ash ran", "Note for Aarav, Call Yan and Zoya", "Met Ali excited about the trip", "We visited the City Museum" | Meetali or Ali, Hitesh, Rohit, Kalyan, Siddharth, Meetali, Kalyan, Mahesh, Junaid Sharma, Kalyan, Parkash, Kalyan, Mitali, Sita | it may be either, so nothing is offered |
| "We put Kav in Raj House", "Har is Khan's friend", "Let Jas meet Kaur today", "Will our friend Jas meet Kaur?" (his own surname may be a house's or somebody else's) | Kavin Raj, Haris Khan, Jasmeet Kaur, Jasmeet Kaur | it may be either, so nothing is offered |

Each place the word stands in the box is worked out by itself, and one tap changes the places where the change is the
same (`putName`): in "Subha sang. Subha Shree danced." the first tap writes Subhashree in the first sentence, and
Rahat then asks about the second.

**Where it offers nothing**, because the name is somebody else's or half of one would be left standing. Another
capitalised word beside it that is not the child's ("Raj Kumar" when Rajan Verma was meant), also in "the Raj Kumar
trophy"; an initial ("S Kumar", "Raj A. Kumar", "We got B Kumar to help", "The prize went to B. Kumar", "He got B.
Kumar's old seat today", "He got B. Kumar's bag repaired", and not the Section in "Class VI-B" and "XI Science B" or
the grade in "got a B", "improved to B", "I gave Swavik A in Maths" and "Aarav got B. Swavik's work improved"); a
grown-up's post or title before it, or what children call them after it ("Director Kumar", "Mr. Kumar", "his uncle
Kumar", "He went to coach Kumar", "Kumar Sir", and not a post the child holds, "as Librarian Swavik", but "As
Librarian Kumar said", "As Librarian Kumar was away" and "As Coordinator Kumar" are staff, and so is the coach in
"He gave his turn to coach Kumar"; nor a grown-up told about the child, "I told the teacher Swavik was ill"). "Our
librarian Swavik keeps books" may be either, so nothing is offered. A capitalised word counts as a name unless it is
known for an everyday word: one on any of those lists that nobody is called ("Annual Day", "Watching", but not
"Bharat"), one with an English ending ("Shifted", "Musically"), or one after "the" ("the Gurudwara"). A school named
before its meet makes it a place and no event ("At National School Meet Kumar is loved"), so there the word beside
it stays a name. A word Rahat does not know costs the offer there, never a wrong name; it is then added to
`MORE_COMMON_WORDS`, with its sentence in `everyday-sentences.test.ts`.

**What the model is given** (`lib/speech/meant.ts`): her work on that page ("the Class teacher of 3-A", never her name),
the page ("entering marks for Unit Test 2, 3-A Mathematics"), the names of the children there as a numbered list, which
of them have no mark yet, and the words: in a box the sentences the doubtful words stand in, on a sheet the name alone.
Every number in those sentences, in figures or English words, "full", "half", "quarter", "a dozen", "XII marks", "two
A's", "two bs" and every letter by itself but "I" go as "…" (`withoutMarks`), in quotation marks or not, the Hindi names
of the grades ("बी") too, so "Rohaan got 36 in the test." is sent as "Rohaan got … in the test." and "Nine out of ten
for Rohaan." as "… out of … for Rohaan." A small "a" is often a grade the speech service wrote small ("Rohaan got a
twice."), and no list of the ways to say one is ever whole, so the word "a" goes too: "I gave Rohaan a book." is sent as
"I gave Rohaan … book." (#1805), and the word "as", which can be two grades A ("As again for Rohaan."), the same way
(#1862). Only what the model reads is shortened: the box, and the mark Rahat reads on a sheet, keep every word she said.
A small "es" with nothing but a space between it and a name stays, for it can be the end of it ("Ram es"). In a name off
a sheet only the letters that are grades go, a to f and o, for another can be a piece of it ("john v" for Jahnavi), and
a part of a mark but a "quarter" the name begins with, which is how Kartar is heard. A word that is itself a piece of a
mark is never asked about, so the model is never asked who "…" is. Her other words about the child go as she said them,
a place in class ("came first") and a number in Hindi words among them. Never a recording, one of Rahat's ids, a mark or
the teacher's name. **It answers with numbers of that list only,** so it can name nobody else and write no words of its
own; a number that is not on the list, or three children for one word, counts as nobody (`readMeant`).

**The server reads the list itself.** The browser sends her words and which page she is on
(`lib/speech/ask-meant.ts`) to `POST /api/speech/meant`, which reads the children as her, by the pages' own rules
(`lib/speech/meant-page.ts`): a sheet that is hers and still open for marks, a child she may write about and the
classmates that page shows her (`readRemarkNames`). Anyone else is refused, whatever the browser sends, and a child
of another Section is neither sent nor offered. It takes thirty questions a minute from one person. It is a route
and not a server action because Next.js runs a page's actions one after another, so a waiting model would hold up
the marks being saved.

**The test** (`npm run heard-names:bank`; `lib/speech/meant-bank.ts`, `meant.live.test.ts`). 112 names said on a
made-up sheet or in a remark: the ones left over from the owner's own recordings of 22 December 2026, Indian names
as an English word ("Swavik"), as another name or cut in two, two children who fit alike, and 34 where she meant
nobody on the page (a child of another Class, a teacher, a place, a thing). Thirteen of them the rules settle by
themselves and cost nothing; `npm test` checks that the other 99 are really left in doubt. The three models of
`HEARD_NAME_CANDIDATES` are asked the same cases at low effort, with the key in the shell or `.env.local`. It counts
right offers, the right child beside another, a wrong child, no offer, and, on a line of its own, **a child offered
when she meant nobody**; it gives the wait and the cost, costs about US$1.05 and stops at US$1.80.

**What it showed** (22 December 2026, commit b528b5b, US$1.05, no call failed), over the hundred the rules then left in
doubt, 66 of them about a child and 34 about nobody. Two of the hundred hold a number, which this run still sent as
said ("Mohammed Faz scored 18 out of 25 ...", "Her partner Shivani is from 8-C.") and which now goes as "…", and one is
no longer asked ("Olympiad", now known for an everyday word); the other 97 are asked word for word as they were:

| Model, low effort | Right | Two offered, one meant | No offer | Wrong child | Nobody meant, a child offered | Middle wait | US$ a question |
|---|---|---|---|---|---|---|---|
| Opus 5.5 | 98 | 1 | 0 | 0 | 1 | 1.2 s | 0.0063 |
| Sonnet 5.5 | 94 | 2 | 2 | 0 | 2 | 1.8 s | 0.0029 |
| Haiku 5.5 | 94 | 0 | 2 | 2 | 2 | 1.7 s | 0.0002 |

On the owner's own recordings of that day the rules alone land 87 of 91 marks and 21 of 23 names in remarks; with one
tap each on the offers of Opus or Sonnet it is 90 and 23. Only those five offers are real speech: the other cases, and
their expected answers, are made up by the builder.
