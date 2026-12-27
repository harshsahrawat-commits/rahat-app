import { describe, expect, it } from "vitest";
import { NEW_REGISTER_VOICE, hearOnRegister, notSavedOnRegister, pickedOnRegister, type RegisterVoice } from "./speak-register";
import type { RegisterChild, SpokenCall } from "./spoken-register";

const REGISTER: RegisterChild[] = [
  { studentId: "aarav-s", name: "Aarav Sharma", rollNo: "3" },
  { studentId: "harsh", name: "Harsh Verma", rollNo: "8" },
  { studentId: "aarav-g", name: "Aarav Gupta", rollNo: "17" },
  { studentId: "riya", name: "Riya Kaur", rollNo: "19" },
  { studentId: "sakshi", name: "Sakshi Iyer", rollNo: "21" },
];

function short(c: SpokenCall): string {
  if (c.kind === "status") {
    const who = c.match.kind === "one" ? c.match.studentId : c.match.kind === "several" ? `which of ${c.match.studentIds.join("/")}` : "nobody";
    return `${who}: ${c.status}`;
  }
  if (c.kind === "undo") return `undo ${c.studentIds.join("+") || "nothing"}`;
  return c.kind;
}

/** Reads pieces one after another, as the screen does, and gives each piece's calls. */
function pieces(...said: string[]): { calls: string[][]; voice: RegisterVoice; used: boolean[] } {
  let voice = NEW_REGISTER_VOICE;
  const calls: string[][] = [];
  const used: boolean[] = [];
  for (const words of said) {
    const heard = hearOnRegister(voice, words, REGISTER);
    voice = heard.voice;
    calls.push(heard.calls.map(short));
    used.push(heard.used);
  }
  return { calls, voice, used };
}

describe("the register heard piece by piece", () => {
  it("joins a name at the end of one piece to the status at the start of the next", () => {
    expect(pieces("Harsh present, Riya", "absent").calls).toEqual([["harsh: present"], ["riya: absent"]]);
    expect(pieces("Harsh and", "Sakshi absent").calls).toEqual([[], ["harsh: absent", "sakshi: absent"]]);
  });

  it("drops talk left over from one piece when the next names a child, never a name or a roll number", () => {
    // "quiet please" is nobody's name: the next piece is read on its own.
    expect(pieces("quiet please", "Riya absent").calls).toEqual([[], ["riya: absent"]]);
    // "Harsh" could be part of a name: joined, it names nobody, and nothing is guessed.
    expect(pieces("Harsh", "Kaur absent").calls).toEqual([[], ["nobody: absent"]]);
    // A roll number left over stays with the piece after it.
    expect(pieces("17", "Riya absent").calls).toEqual([[], ["nobody: absent"]]);
  });

  it("never reads a bare status on its own after talk, so it cannot land on a corrected child", () => {
    // "present" after the talk is not Riya's, though her absence was just taken back: nobody is marked, and the screen asks.
    expect(pieces("Riya absent, no", "quiet please", "present").calls.at(-1)).toEqual(["nobody: present"]);
  });

  it("asks rather than guess when the register is read status first, also across pauses", () => {
    const read = pieces("Absent:", "Riya and Harsh.", "Present.");
    expect(read.calls).toEqual([["unclear"], [], ["order"]]);
    // The question names children, so the microphone keeps listening for the answer.
    expect(read.used.at(-1)).toBe(true);
    // Riya said again with a status answers it.
    expect(hearOnRegister(read.voice, "Riya absent", REGISTER).calls.map(short)).toEqual(["riya: absent"]);
    // A name left over joins the next piece as one name ("Harsh" | "Kaur absent" must not be Riya Kaur), so
    // "Sakshi" | "Riya absent" asks again; said once more, Riya's status is the same either way and is marked.
    const left = pieces("Absent:", "Riya and Harsh.", "Present: Sakshi.", "Riya absent", "Riya absent");
    expect(left.calls.slice(2)).toEqual([["order"], ["order"], ["riya: absent"]]);
  });

  it("says when the words were for the register, so talk does not keep the microphone listening", () => {
    expect(pieces("Riya absent").used).toEqual([true]);
    expect(pieces("Aarav present").used).toEqual([true]);
    expect(pieces("all present").used).toEqual([true]);
    expect(pieces("undo").used).toEqual([true]);
    expect(pieces("open your books").used).toEqual([false]);
    expect(pieces("Rohan absent").used).toEqual([false]);
  });

  it("counts a child said late as words for the register, and reads the next child across a pause (the coordinator, 26 December 2026)", () => {
    const read = pieces("Harsh", "late. Sakshi absent");
    expect(read.calls).toEqual([[], ["late", "sakshi: absent"]]);
    expect(read.used).toEqual([false, true]);
    expect(pieces("Harsh late.").used).toEqual([true]);
    expect(pieces("The bus is running late").used).toEqual([false]);
    // Talk left over from the piece before is dropped, as before a status.
    expect(pieces("quiet please", "Harsh late").calls).toEqual([[], ["late"]]);
    expect(pieces("quiet please", "Harsh late").used).toEqual([false, true]);
    expect(pieces("quiet please", "Harsh late, Sakshi absent").calls).toEqual([[], ["late", "sakshi: absent"]]);
  });

  it("asks about a 'present' said in the piece after a late line, since a new piece may start the names after it, and takes it as that child's in the same piece (the second reading of #2000)", () => {
    expect(pieces("Harsh late", "present", "Sakshi absent").calls).toEqual([["late"], ["unclear"], ["order"]]);
    const same = pieces("Harsh late, present", "Sakshi absent");
    expect(same.calls).toEqual([["late"], ["sakshi: absent"]]);
    expect(same.used).toEqual([true, true]);
  });

  it("keeps how late said at the start of the next piece out of the names, so no roll number comes of it (the second reading of #2000)", () => {
    expect(pieces("Harsh late by", "5, Riya absent").calls).toEqual([["late"], ["riya: absent"]]);
    expect(pieces("Harsh late", "by ten minutes. Riya absent").calls).toEqual([["late"], ["riya: absent"]]);
    expect(pieces("Harsh late for", "10 minutes, Riya absent").calls).toEqual([["late"], ["riya: absent"]]);
    expect(pieces("Harsh late by ten", "minutes, Riya absent").calls).toEqual([["late"], ["riya: absent"]]);
    // A plain roll number after a late line is still a child's.
    expect(pieces("Riya late", "3 absent").calls).toEqual([["late"], ["aarav-s: absent"]]);
    // A name left at the end of a piece after a taken "present", then a status at the start of the next, may have been that "present"'s list.
    expect(pieces("Harsh came late, present, Sakshi", "Absent, Riya").calls).toEqual([["late"], ["order"]]);
    // The rest of her name, said in the next piece with her status, still saves it.
    expect(pieces("Harsh late, present, Sakshi", "Iyer absent").calls).toEqual([["late"], ["sakshi: absent"]]);
    // Talk at the end of one piece, then "Late:" at the start of the next, asks about the names after it.
    expect(pieces("quiet please", "Late: Sakshi. Absent: Riya").calls).toEqual([[], ["late", "order"]]);
  });

  it("names only the child said late, never the talk left over from the piece before (the review of #2000)", () => {
    const quiet = hearOnRegister(NEW_REGISTER_VOICE, "quiet please", REGISTER);
    expect(hearOnRegister(quiet.voice, "Harsh late", REGISTER).calls).toEqual([{ kind: "late", heard: "harsh late" }]);
    expect(hearOnRegister(quiet.voice, "Harsh came late, Sakshi absent", REGISTER).calls.map(short)).toEqual(["late", "sakshi: absent"]);
    // A "late" said before any name, after talk, may start the names after it, so Sakshi is asked about,
    // never saved absent (the second reading of #2000, comment 5063289160: after a full stop or in a new
    // piece, "late" is said before the names).
    expect(hearOnRegister(quiet.voice, "late. Sakshi absent", REGISTER).calls.map(short)).toEqual(["late", "order"]);
  });

  it("forgets a status the register did not save, so 'undo' does not take it back", () => {
    const { voice } = pieces("Harsh present, Riya and Sakshi absent");
    expect(voice.dictation.saved).toEqual([["harsh"], ["riya", "sakshi"]]);
    const after = notSavedOnRegister(voice, "sakshi");
    expect(after.dictation.saved).toEqual([["harsh"], ["riya"]]);
    expect(notSavedOnRegister(notSavedOnRegister(after, "riya"), "harsh").dictation.saved).toEqual([]);
    expect(notSavedOnRegister(voice, "aarav-g")).toBe(voice);
    // A child named twice: the earlier status failed while the later one stands, so the earlier group loses them.
    const twice = pieces("Riya absent, Harsh present, Riya present").voice;
    expect(notSavedOnRegister(twice, "riya", 1).dictation.saved).toEqual([["harsh"], ["riya"]]);
    expect(notSavedOnRegister(twice, "riya", 5)).toBe(twice);
  });

  it("does not let 'undo' of a question take back an earlier child once the status beside it was not saved", () => {
    // Harsh is placed beside the "Which Aarav?" question; his save is refused, so "undo" only clears the question.
    const { voice } = pieces("Riya present", "Harsh and Aarav absent");
    expect(voice.dictation.saved).toEqual([["riya"], ["harsh"]]);
    const after = notSavedOnRegister(voice, "harsh");
    expect(after.dictation.saved).toEqual([["riya"]]);
    expect(hearOnRegister(after, "undo", REGISTER).calls.map(short)).toEqual(["undo nothing"]);
    // Only part of the group refused: the rest still goes with the question.
    const both = pieces("Riya present", "Harsh and Sakshi and Aarav absent").voice;
    expect(hearOnRegister(notSavedOnRegister(both, "harsh"), "undo", REGISTER).calls.map(short)).toEqual(["undo sakshi"]);
  });

  it("keeps a child chosen for 'Which Aarav?' for 'undo'", () => {
    const { voice } = pieces("Aarav present");
    const picked = pickedOnRegister(voice, "aarav-g");
    expect(hearOnRegister(picked, "undo", REGISTER).calls.map(short)).toEqual(["undo aarav-g"]);
  });
});
