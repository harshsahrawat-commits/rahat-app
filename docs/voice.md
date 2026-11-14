---
purpose: Rahat's voice as built so far, namely the speech service it listens through (Sarvam), the spoken-marks reader, the voice trial and how to run it, and the decisions behind them
read_when: Changing anything that listens to a teacher, the speech service or its key, the spoken-marks reader, or the voice trial
kind: living
verified: 2026-11-14 at 6130ce7
---
# Rahat's voice

A teacher talks to Rahat the way they would talk to a colleague typing for them: "Aarav Sharma forty-two,
Bikash absent", "open 8-B's register", a remark spoken into its box. A speech service only writes down what was
said; Claude does all the thinking, and plain code puts a spoken mark on a child. Rahat never talks back: answers
appear on the screen. This file describes what is built. What comes next is in the voice plan in the project files
(`step-6/voice-plan.md`), and the build plan's decision 4a.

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

## 2. The speech door and Sarvam

`lib/speech/door.ts` is the one shape every speech service takes, so nothing else in Rahat names a vendor. It has
two ways in, both with 16 kHz, 16-bit mono samples: **a piece at a time** (`Transcriber`: one stretch of speech in,
its words and the seconds billed back), which Rahat's screens use, and **live** (`SpeechService`: samples fed
100 ms at a time, partial and final words back), which the trial compares it with. `lib/speech/stand-in.ts` has a
scripted service of each kind for tests. Today only the voice trial listens; no screen listens yet.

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
as the register has it. A piece goes to Sarvam's one-request speech-to-text (`https://api.sarvam.ai/speech-to-text`,
under 30 seconds of audio each), which lists keyterms for Saaras v4; the live way goes to its realtime WebSocket
(`wss://api.sarvam.ai/speech-to-text-realtime/ws`), where Sarvam's own pages disagree on whether keyterms work, and
`npm run speech:check` settles it. Either way the key goes in a header from Rahat's server and never reaches a
browser: Sarvam has no short-lived pass for one, and its live connection would take the whole key from the
browser, which is why the screens send pieces through Rahat's server instead.

The microphone settings Rahat asks the browser for (one channel, the browser's echo cancelling, noise suppression
and level control) are in `lib/speech/microphone.json`, read by both Rahat and the trial's recording page.

## 3. The spoken-marks reader

`lib/speech/spoken-marks.ts` turns the words of a stretch of speech into marks for the rows of an open mark
sheet, with no model: the child named (in any order of first name and surname, with spellings smoothed, a
roll number allowed), the mark as the sheet would take it typed (`parseMark` in `lib/marks/sheet.ts`), "absent",
"full marks", halves and quarters. It never guesses: two Aaravs, a name not on the sheet, or a near miss shared
by two children is asked about, and a mark the sheet would refuse is shown as refused. "No", "sorry", "undo" and
"scratch that" take back the mark just heard, and a bare mark straight after a correction is the corrected
child's. After "roll order", bare marks fill the next child in the sheet's order who has no mark yet; a name
moves the place, and a correction of an earlier child leaves the place where it was. A word that is both a name
and a number ("nil", with a Neel in the Section) is read from what is around it, and guessed neither way when
it could be both. Where a dictation stands is carried from one stretch to the next (`Dictation`).

## 4. The voice trial

Before voice is built into a screen, the trial checks Sarvam against the two bars set on 30 October 2026: on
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
  recording), sends nothing anywhere, and keeps two people apart: a label already taken asks for another.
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
  words wrong, names spelt as the register does, and every "not" and "no" kept. It states the expected cost first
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
