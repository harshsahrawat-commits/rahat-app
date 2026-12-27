import { describe, expect, it } from "vitest";
import { NEW_REGISTER_DICTATION, readSpokenRegister, statusSaved, type RegisterChild, type RegisterDictation, type SpokenCall } from "./spoken-register";

// The same hard Section the spoken-marks reader is tested on: two Aaravs, a
// surname two children share, names with several spellings, Riya beside Diya.
const REGISTER: RegisterChild[] = [
  { studentId: "aarav-s", name: "Aarav Sharma", rollNo: "3" },
  { studentId: "harsh", name: "Harsh Verma", rollNo: "8" },
  { studentId: "lakshmi", name: "Lakshmi Venkataraman", rollNo: "11" },
  { studentId: "mohammed", name: "Mohammed Faiz", rollNo: "12" },
  { studentId: "priya-s", name: "Priya Sharma", rollNo: "14" },
  { studentId: "aarav-g", name: "Aarav Gupta", rollNo: "17" },
  { studentId: "riya", name: "Riya Kaur", rollNo: "19" },
  { studentId: "diya", name: "Diya Nair", rollNo: "20" },
  { studentId: "sakshi", name: "Sakshi Iyer", rollNo: "21" },
  { studentId: "siddharth", name: "Siddharth Rao", rollNo: "07" },
];

function short(c: SpokenCall): string {
  if (c.kind === "status") {
    const who = c.match.kind === "one" ? c.match.studentId : c.match.kind === "several" ? `which of ${c.match.studentIds.join("/")}` : "nobody";
    return `${who}: ${c.status}${c.byCorrection ? " (corrected)" : ""}`;
  }
  if (c.kind === "undo") return `undo ${c.studentIds.join("+") || "nothing"}${c.clearsQuestion ? " and the question" : ""}`;
  if (c.kind === "late") return `late: ${c.heard}`;
  return c.kind;
}

const said = (transcript: string, d: RegisterDictation = NEW_REGISTER_DICTATION) => readSpokenRegister(transcript, REGISTER, d).calls.map(short);

describe("attendance spoken over a register", () => {
  it("reads a name and a status at a time, with or without commas", () => {
    expect(said("Harsh present, Sakshi absent, Riya on leave, Diya medical leave")).toEqual([
      "harsh: present",
      "sakshi: absent",
      "riya: approved_leave",
      "diya: medical_leave",
    ]);
    expect(said("harsh present sakshi absent riya on leave diya sick")).toEqual(["harsh: present", "sakshi: absent", "riya: approved_leave", "diya: medical_leave"]);
  });

  it("reads the four statuses as a teacher says them", () => {
    expect(said("Harsh is present")).toEqual(["harsh: present"]);
    expect(said("Harsh is not present")).toEqual(["harsh: absent"]);
    expect(said("Harsh was absent today")).toEqual(["harsh: absent"]);
    expect(said("Harsh is on approved leave. Sakshi, leave.")).toEqual(["harsh: approved_leave", "sakshi: approved_leave"]);
    expect(said("Harsh is on medical leave, Sakshi sick leave, Riya is on sick leave")).toEqual(["harsh: medical_leave", "sakshi: medical_leave", "riya: medical_leave"]);
  });

  it("matches names as the spoken-marks reader does: spellings, surname first, a near miss only when one child fits", () => {
    expect(said("Laxmi present, Sharma Priya absent, Sidharth Rao present, Mohammad present")).toEqual([
      "lakshmi: present",
      "priya-s: absent",
      "siddharth: present",
      "mohammed: present",
    ]);
  });

  it("never guesses a child: two Aaravs, a name not on the register, or a near miss shared by two are asked about", () => {
    expect(said("Aarav present")).toEqual(["which of aarav-s/aarav-g: present"]);
    expect(said("Sharma absent")).toEqual(["which of aarav-s/priya-s: absent"]);
    expect(said("Rohan absent")).toEqual(["nobody: absent"]);
    expect(said("Aarav Gupta present")).toEqual(["aarav-g: present"]);
    // Riya and Diya are one letter apart and too short for a near miss: Ria is nobody's.
    expect(said("Ria absent")).toEqual(["nobody: absent"]);
  });

  it("asks which child when a Ria and a Riya are both on the register, because the speech service chose the spelling (the coordinator, 22 December 2026)", () => {
    const withRia: RegisterChild[] = [...REGISTER, { studentId: "ria", name: "Ria Das", rollNo: "22" }];
    const heard = (transcript: string) => readSpokenRegister(transcript, withRia, NEW_REGISTER_DICTATION).calls.map(short);
    expect(heard("Riya absent")).toEqual(["which of riya/ria: absent"]);
    expect(heard("Ria absent")).toEqual(["which of ria/riya: absent"]);
    expect(heard("Riya Kaur absent")).toEqual(["riya: absent"]);
  });

  // The class attendance page saves each status the moment it is heard, and a family sees an absence at once, so it
  // keeps the stricter rule the marks sheet left behind (the coordinator, 22 December 2026, on #1586).
  it("keeps the stricter rule: a small slip or a name said twice marks nobody, so the teacher is asked", () => {
    const on = (names: string[]) => (t: string) =>
      readSpokenRegister(t, names.map((name, i) => ({ studentId: name.split(" ")[0]!.toLowerCase(), name, rollNo: String(i + 1) })), NEW_REGISTER_DICTATION).calls.map(short);
    expect(on(["Souvik Banerjee"])("Savik absent")).toEqual(["nobody: absent"]);
    expect(on(["Rohit Sharma", "Mohit Verma"])("Rohit, Mohit absent")).toEqual(["nobody: absent"]);
    expect(on(["Dev Patel", "Devansh Rao"])("Dev, Devansh absent")).toEqual(["nobody: absent"]);
    expect(on(["Devansh Rao"])("Dev, Devansh absent")).toEqual(["nobody: absent"]);
    expect(on(["Prajwal Gowda"])("Pranjwal Prajwal absent")).toEqual(["nobody: absent"]);
    // A common spelling of the same name is no slip, and still finds the child.
    expect(on(["Mohammed Faiz"])("Mohammad absent")).toEqual(["mohammed: absent"]);
  });

  it("names a child by roll number, as a register is often called", () => {
    expect(said("Roll number 8 present, roll 21 absent")).toEqual(["harsh: present", "sakshi: absent"]);
    expect(said("8 present, 21 absent, seven present")).toEqual(["harsh: present", "sakshi: absent", "siddharth: present"]);
    expect(said("Aarav 17 absent")).toEqual(["aarav-g: absent"]);
    // A roll number no child has, or one that does not fit the name said, marks nobody.
    expect(said("roll number 40 present")).toEqual(["nobody: present"]);
    expect(said("Aarav 8 absent")).toEqual(["nobody: absent"]);
  });

  it("marks each child called by number before one status", () => {
    expect(said("17, 21 absent")).toEqual(["aarav-g: absent", "sakshi: absent"]);
    expect(said("roll number 8, 19, 20 present")).toEqual(["harsh: present", "riya: present", "diya: present"]);
    expect(said("roll 8, roll 21 absent")).toEqual(["harsh: absent", "sakshi: absent"]);
  });

  it("reads 'No. 8' as a roll number, not as a correction", () => {
    expect(said("Sakshi present. No. 8 absent")).toEqual(["sakshi: present", "harsh: absent"]);
    expect(said("Number 8 present")).toEqual(["harsh: present"]);
  });

  it("leaves out how long a status holds, so the next child is still read", () => {
    expect(said("Riya on leave for two days, Sakshi present")).toEqual(["riya: approved_leave", "sakshi: present"]);
    expect(said("Riya absent since Monday Sakshi present")).toEqual(["riya: absent", "sakshi: present"]);
    expect(said("Riya on leave till next week, Harsh present")).toEqual(["riya: approved_leave", "harsh: present"]);
    // Words after a status that are not a time are a name, never swallowed.
    expect(said("Riya absent for Sakshi present")).toEqual(["riya: absent", "nobody: present"]);
  });

  it("reads 'roll numbers' as 'roll number', so the first child called is not lost (the coordinator, 26 December 2026)", () => {
    expect(said("Roll numbers 17, 21 and 8 absent")).toEqual(["aarav-g: absent", "sakshi: absent", "harsh: absent"]);
    expect(said("Roll numbers seventeen and twenty one present")).toEqual(["aarav-g: present", "sakshi: present"]);
    expect(said("Role numbers 8 and 19 on leave")).toEqual(["harsh: approved_leave", "riya: approved_leave"]);
  });

  it("saves nothing for a child said late, says Rahat has no late mark, and still reads the next child (the coordinator, 26 December 2026)", () => {
    expect(said("Harsh late. Sakshi absent, Riya absent")).toEqual(["late: harsh late", "sakshi: absent", "riya: absent"]);
    expect(said("Harsh is late, Sakshi present")).toEqual(["late: harsh late", "sakshi: present"]);
    expect(said("Harsh came late Sakshi present")).toEqual(["late: harsh came late", "sakshi: present"]);
    expect(said("Roll 8 late, 21 absent")).toEqual(["late: roll 8 late", "sakshi: absent"]);
    // Two Aaravs: nothing is saved for either, so the line only says there is no late mark.
    expect(said("Aarav late, Harsh present")).toEqual(["late: aarav late", "harsh: present"]);
    // Words before "late" that name no child are talk in the room: nothing is said, and the next child counts.
    expect(said("The bus is running late. Sakshi present")).toEqual(["sakshi: present"]);
    // A roll number said late is the child of that roll number, not how late.
    expect(said("12 late, 8 absent")).toEqual(["late: 12 late", "harsh: absent"]);
    const read = readSpokenRegister("Harsh late", REGISTER);
    expect(read.dictation.saved).toEqual([]);
    expect(read.dictation.open).toBe(true);
  });

  it("leaves out how late a child is, before or after 'late', so neither that child nor the next is lost", () => {
    expect(said("Harsh late by ten minutes, Sakshi absent")).toEqual(["late: harsh late by ten minutes", "sakshi: absent"]);
    expect(said("Harsh late again. Sakshi absent")).toEqual(["late: harsh late again", "sakshi: absent"]);
    expect(said("Harsh 10 minutes late, Sakshi absent")).toEqual(["late: harsh 10 minutes late", "sakshi: absent"]);
    expect(said("Harsh came five minutes late Sakshi present")).toEqual(["late: harsh came five minutes late", "sakshi: present"]);
    expect(said("Harsh came half an hour late, Riya on leave")).toEqual(["late: harsh came half an hour late", "riya: approved_leave"]);
    // A pause the speech service writes inside the words.
    expect(said("Harsh came, late. Sakshi absent")).toEqual(["late: harsh came late", "sakshi: absent"]);
  });

  it("keeps reading status first after a late line is taken back, since the status that started it still stands", () => {
    const first = readSpokenRegister("Absent:", REGISTER);
    const late = readSpokenRegister("Harsh late", REGISTER, first.dictation);
    const undone = readSpokenRegister("undo", REGISTER, late.dictation);
    expect(undone.calls.map(short)).toEqual(["undo nothing and the question"]);
    // Riya and Sakshi could still be absent, as said first, or present: nobody is marked, and the screen asks.
    expect(readSpokenRegister("Riya and Sakshi. Present: Diya", REGISTER, undone.dictation).calls.map(short)).toEqual(["order"]);
  });

  it("takes back a late line as it takes back a question: 'no' or 'undo' straight after it", () => {
    expect(said("Harsh late, no, Harsh present")).toEqual(["harsh: present"]);
    expect(said("Harsh late. Undo")).toEqual([]);
    // In the next stretch the line still showing is cleared, and no child's status is taken back.
    const late = readSpokenRegister("Riya absent, Harsh late", REGISTER);
    expect(readSpokenRegister("undo", REGISTER, late.dictation).calls.map(short)).toEqual(["undo nothing and the question"]);
  });

  it("never saves a status for children named after a 'Late:' said before any name: they are asked about, as after a status said first (the review of #2000)", () => {
    expect(said("Late: Harsh. Absent: Riya")).toEqual(["late: late", "order"]);
    expect(said("Absent: Riya. Late: Harsh. Absent: Diya")).toEqual(["unclear", "late: riya late", "order"]);
    expect(said("Late: Harsh and Sakshi. Present: Diya")).toEqual(["late: late", "order"]);
    // Taken back at once, it ends reading status first, as a status said first does.
    const late = readSpokenRegister("Late:", REGISTER);
    expect(late.dictation.statusFirst).not.toBeNull();
    const undone = readSpokenRegister("undo", REGISTER, late.dictation);
    expect(undone.calls.map(short)).toEqual(["undo nothing and the question"]);
    expect(undone.dictation.statusFirst).toBeNull();
    // How late, said after a child's status, is about that child: the status stands and the next child is read.
    expect(said("Harsh present, came late, Riya absent")).toEqual(["harsh: present", "riya: absent"]);
    expect(said("Harsh present, late by ten minutes. Riya absent")).toEqual(["harsh: present", "riya: absent"]);
  });

  it("gives the late line for the child whose status was just taken back, and never saves that status for them again (the review of #2000)", () => {
    expect(said("Riya absent, no, late. Absent: Harsh")).toEqual(["riya: absent", "undo riya", "late: riya kaur late", "unclear"]);
    expect(said("Riya absent, no, late. Harsh absent")).toEqual(["riya: absent", "undo riya", "late: riya kaur late", "harsh: absent"]);
    // After a full stop, or in the next piece of speech, a "late" may start
    // the names after it ("Late: Harsh"), so it is read as said before them
    // and nothing is saved for Riya (the second reading of #2000, comment
    // 5063289151: a full stop or a new piece asks).
    expect(said("Riya absent, no. Late: Harsh. Absent: Diya")).toEqual(["riya: absent", "undo riya", "late: late", "order"]);
    const taken = readSpokenRegister("Riya absent, no", REGISTER);
    const late = readSpokenRegister("late", REGISTER, taken.dictation);
    expect(late.calls.map(short)).toEqual(["late: late"]);
    expect(readSpokenRegister("present", REGISTER, late.dictation).calls.map(short)).toEqual(["unclear"]);
  });

  it("takes a 'present' said straight after a late line as that child's, so nothing is saved for them and the children after it are read as usual (the review of #2000)", () => {
    expect(said("Harsh late, present. Sakshi absent, Riya present")).toEqual(["late: harsh late", "sakshi: absent", "riya: present"]);
    expect(said("Harsh is not late, present. Sakshi absent")).toEqual(["late: harsh not late", "sakshi: absent"]);
    expect(said("Harsh late present. Sakshi absent")).toEqual(["late: harsh late", "sakshi: absent"]);
    // Any other status straight after a late line may start the names after it, so it is read as a status said first.
    expect(said("Harsh late. Absent: Sakshi and Riya. Present: Diya")).toEqual(["late: harsh late", "unclear", "order"]);
  });

  it("takes that 'present' as the late child's only straight after the late line, with a comma or nothing between, and asks after a full stop or in the next piece (the second reading of #2000)", () => {
    // "Present: Meera" may start the names after it: Diya was said late and Riya absent, and nothing is saved.
    expect(said("Harsh late. Present: Meera. Late: Diya. Absent: Riya")).toEqual(["late: harsh late", "unclear", "late: meera late", "order"]);
    // #2033: Sakshi and Riya were said present, so they are asked about, never saved absent.
    expect(said("Harsh late. Present: Sakshi and Riya. Absent: Diya")).toEqual(["late: harsh late", "unclear", "order"]);
    expect(said("Harsh late! Present: Sakshi. Absent: Diya")).toEqual(["late: harsh late", "unclear", "order"]);
    // A colon or a name straight after "present" says the names after it are the present ones, even with a comma before it.
    expect(said("Harsh late, present: Sakshi. Absent: Diya")).toEqual(["late: harsh late", "unclear", "order"]);
    expect(said("Harsh late, present Sakshi and Riya. Absent, Diya")).toEqual(["late: harsh late", "unclear", "order"]);
    expect(said("Harsh late, present, Sakshi absent")).toEqual(["late: harsh late", "sakshi: absent"]);
    // Once that "present" is taken as Harsh's, names whose status comes only after a pause may have been its
    // list ("Present, Sakshi. Absent, Riya"), so they are asked about, and the names after are read as after a
    // status said first.
    expect(said("Harsh late, present, Sakshi. Absent, Riya")).toEqual(["late: harsh late", "order"]);
    expect(said("Harsh late, present, Sakshi and Riya, absent, Diya")).toEqual(["late: harsh late", "order"]);
    expect(said("Harsh late, present, Sakshi. Absent, Riya. Present, Diya")).toEqual(["late: harsh late", "order", "order"]);
    expect(said("Harsh late, present, Sakshi, late Riya. Absent, Diya")).toEqual(["late: harsh late", "late: sakshi late", "order"]);
    // The next status ends it: Riya, named after Sakshi's, is read as usual.
    expect(said("Harsh late, present, Sakshi absent, Riya, absent")).toEqual(["late: harsh late", "sakshi: absent", "riya: absent"]);
    // The next piece of speech is read as after a full stop.
    const late = readSpokenRegister("Harsh late", REGISTER);
    expect(readSpokenRegister("present. Sakshi absent", REGISTER, late.dictation).calls.map(short)).toEqual(["unclear", "order"]);
  });

  it("takes a 'late' straight after a child's status, with a comma or nothing between, as how that child came, and after a full stop as said before the names (the second reading of #2000)", () => {
    expect(said("Harsh present, late. Riya absent. Diya present. Sakshi absent")).toEqual(["harsh: present", "riya: absent", "diya: present", "sakshi: absent"]);
    expect(said("Harsh present late. Riya absent")).toEqual(["harsh: present", "riya: absent"]);
    expect(said("Harsh present. Late: Riya. Absent: Diya")).toEqual(["harsh: present", "late: late", "order"]);
    expect(said("Harsh present. Came late: Riya. Absent: Diya")).toEqual(["harsh: present", "late: came late", "order"]);
    // A colon or a name straight after "late" says the names after it are the late ones, even with a comma before it.
    expect(said("Harsh present, late: Riya. Absent: Diya")).toEqual(["harsh: present", "late: late", "order"]);
    expect(said("Harsh present, late Riya and Sakshi. Absent, Diya")).toEqual(["harsh: present", "late: late", "order"]);
    expect(said("Harsh present, late, Riya absent")).toEqual(["harsh: present", "riya: absent"]);
    // Once that "late" is taken as Harsh's, names whose status comes only after a pause may have been its list.
    expect(said("Harsh present, late, Riya. Absent, Diya")).toEqual(["harsh: present", "order"]);
    // Across a pause in the speech too: the next piece reads as after a full stop.
    const present = readSpokenRegister("Harsh present", REGISTER);
    expect(readSpokenRegister("late. Riya absent", REGISTER, present.dictation).calls.map(short)).toEqual(["late: late", "order"]);
  });

  it("reads a 'late' after a full stop as said before the names, even with a name waiting before it, so the names after it are asked about (the second reading of #2000)", () => {
    expect(said("Harsh. Late: Riya. Absent: Diya")).toEqual(["late: harsh late", "order"]);
    // Words that lead into "late" ("came") do not reach across a full stop to make it Harsh's.
    expect(said("Harsh came. Late, Riya absent")).toEqual(["late: harsh came late", "order"]);
    // A colon after "late" says the names after it are the late ones, so they are asked about too.
    expect(said("Harsh, late: Riya. Absent: Diya")).toEqual(["late: harsh late", "order"]);
    expect(said("Harsh, late, Riya absent")).toEqual(["late: harsh late", "riya: absent"]);
    // Talk in the room before it is dropped, and the "late" still asks about the names after it.
    expect(said("Quiet please. Late: Sakshi. Absent: Riya")).toEqual(["late: late", "order"]);
  });

  it("catches each mistake the second reading planted, none of which any test noticed (the second reading of #2000)", () => {
    // 1. The late line forgotten after the next status.
    expect(said("Harsh late. Riya absent. Present: Diya and Sakshi. Absent: Aarav Gupta")).toEqual(["late: harsh late", "riya: absent", "unclear", "order"]);
    expect(said("Harsh late, Riya absent, present: Diya and Sakshi. Absent: Aarav Gupta")).toEqual(["late: harsh late", "riya: absent", "unclear", "order"]);
    // 2. The late line forgotten after its own "present".
    expect(said("Harsh late, present. Present: Diya. Absent: Aarav Gupta")).toEqual(["late: harsh late", "unclear", "order"]);
    expect(said("Harsh late, present, present: Diya. Absent: Aarav Gupta")).toEqual(["late: harsh late", "unclear", "order"]);
    // 3. How late, said before any name.
    expect(said("Late by ten minutes: Harsh and Riya. Absent: Diya")).toEqual(["late: late by ten minutes", "order"]);
    // 4. A "late" after a full stop taken as the child before it.
    expect(said("Harsh present. Late: Riya. Absent: Diya")).toEqual(["harsh: present", "late: late", "order"]);
  });

  it("reads a question mark or an exclamation mark like a full stop where 'late' meets a status, so Rahat asks who was late instead of saving the wrong child (the third reading of #2000)", () => {
    // Mrs Rao calls "Harsh?" with a rising voice, and the speech service writes
    // a question mark. Riya may be the one said late, so nothing is saved for
    // her and Rahat asks; read as a comma, Riya would be saved absent.
    for (const mark of ["?", "!", ";"]) {
      const read = readSpokenRegister(`Harsh${mark} Late, Riya, absent, Diya`, REGISTER, NEW_REGISTER_DICTATION);
      expect(read.calls.map(short)).toEqual(["late: harsh late", "order"]);
      expect(read.dictation.statusFirst?.asked).toEqual(["riya"]);
    }
  });

  it("saves the child a teacher names again in answer to Rahat's question, also straight after a late child's 'present' (the third reading of #2000)", () => {
    // Rahat asked about Riya; "Riya, absent" after "Harsh late, present" is
    // the teacher's answer, so it is saved and not asked again. The late line
    // saves nothing either way, so it is left out here.
    const calls = said("Absent: Riya. Present: Diya. Harsh late, present, Riya, absent").filter((c) => !c.startsWith("late: "));
    expect(calls).toEqual(["unclear", "order", "riya: absent"]);
  });

  it("leaves out how late a child is however it is said, and keeps a roll number said before it (the review of #2000)", () => {
    expect(said("Harsh late ten minutes, Sakshi absent")).toEqual(["late: harsh late ten minutes", "sakshi: absent"]);
    expect(said("Harsh late for 10 minutes, Sakshi absent")).toEqual(["late: harsh late for 10 minutes", "sakshi: absent"]);
    expect(said("Harsh late by 5, Riya absent")).toEqual(["late: harsh late by 5", "riya: absent"]);
    expect(said("Harsh late by 5 Riya absent")).toEqual(["late: harsh late by 5", "riya: absent"]);
    expect(said("12 half an hour late, 8 absent")).toEqual(["late: 12 half an hour late", "harsh: absent"]);
    expect(said("12 10 minutes late, 8 absent")).toEqual(["late: 12 10 minutes late", "harsh: absent"]);
  });

  it("shows the late line whenever the words before 'late' could name a child, and drops them as talk only when every one is an everyday word (the review of #2000)", () => {
    expect(said("Harsh is running late. Sakshi absent")).toEqual(["late: harsh running late", "sakshi: absent"]);
    expect(said("Harsh will be late. Sakshi absent")).toEqual(["late: harsh will be late", "sakshi: absent"]);
    expect(said("Harsh reached late. Sakshi absent")).toEqual(["late: harsh reached late", "sakshi: absent"]);
    expect(said("Harsh a bit late. Sakshi absent")).toEqual(["late: harsh a bit late", "sakshi: absent"]);
    expect(said("Absent: Riya, Harsh late, Diya. Present: Sakshi")).toEqual(["unclear", "late: riya harsh late", "order"]);
    // A name the page misheard, or one not on the register, as for a status: "Rohan absent" says no child has that name.
    expect(said("Rohan late. Sakshi absent")).toEqual(["late: rohan late", "sakshi: absent"]);
    expect(said("99 late. Sakshi absent")).toEqual(["late: 99 late", "sakshi: absent"]);
    // Talk in the room.
    expect(said("The bus is running late. Sakshi present")).toEqual(["sakshi: present"]);
    expect(said("It is getting late, Riya absent")).toEqual(["riya: absent"]);
    expect(said("Sorry I'm late. Riya absent")).toEqual(["riya: absent"]);
  });

  it("names every child said late together in the one late line (the review of #2000)", () => {
    expect(said("Harsh and Riya late, Diya absent")).toEqual(["late: harsh and riya late", "diya: absent"]);
  });

  it("lets a 'no' after talk in the room take nothing back (the review of #2000)", () => {
    expect(said("Riya absent. The bus is running late. No, Sakshi absent")).toEqual(["riya: absent", "sakshi: absent"]);
  });

  it("never reads a word of a child's name as part of how late (the review of #2000)", () => {
    // "Has" is how the speech service may write Kabir Haas's surname, and also a word said before "late".
    const register = [...REGISTER, { studentId: "haas", name: "Kabir Haas", rollNo: "30" }];
    expect(readSpokenRegister("Has late, Riya absent", register).calls.map(short)).toEqual(["late: has late", "riya: absent"]);
    // A surname that is the word itself.
    const withLate = [...REGISTER, { studentId: "sunil", name: "Sunil Late", rollNo: "31" }];
    expect(readSpokenRegister("Sunil Late absent, Riya present", withLate).calls.map(short)).toEqual(["sunil: absent", "riya: present"]);
  });

  it("marks each child named together, and asks about any it cannot place", () => {
    expect(said("Harsh and Sakshi absent")).toEqual(["harsh: absent", "sakshi: absent"]);
    expect(said("Harsh and Aarav absent")).toEqual(["harsh: absent", "which of aarav-s/aarav-g: absent"]);
    // A comma inside a name does not split it: "Sharma, Priya" is one child.
    expect(said("Sharma, Priya absent")).toEqual(["priya-s: absent"]);
  });

  it("never marks a whole class at once (docs/school-architecture.md: a teacher calls each child's name)", () => {
    expect(said("All present")).toEqual(["everyone"]);
    expect(said("everyone is present")).toEqual(["everyone"]);
    expect(said("Sakshi absent, the rest are present")).toEqual(["sakshi: absent", "everyone"]);
    expect(said("Harsh and all others present")).toEqual(["harsh: present", "everyone"]);
    const read = readSpokenRegister("all present", REGISTER);
    expect(read.dictation.saved).toEqual([]);
    expect(read.dictation.open).toBe(true);
  });

  it("marks nobody for a status said with no name", () => {
    expect(said("present")).toEqual(["unclear"]);
    expect(said("Harsh present, present")).toEqual(["harsh: present", "unclear"]);
  });

  it("asks rather than guess when a status comes before the names, as a register read status first does", () => {
    // "Absent" names nobody; Riya and Harsh could be its or the next status's, which differs, so nobody is marked.
    expect(said("Absent: Riya and Harsh. Present: Sakshi.")).toEqual(["unclear", "order"]);
    expect(said("Absent today, Riya and Harsh, rest present")).toEqual(["unclear", "order"]);
    expect(said("On leave Riya, present Harsh")).toEqual(["unclear", "order"]);
    const read = readSpokenRegister("Absent: Riya and Harsh. Present: Sakshi.", REGISTER);
    expect(read.calls[1]).toEqual({ kind: "order", heard: "riya and harsh present" });
    // Sakshi waits for the next stretch, where the same question holds for her.
    expect(read.leftover).toBe("sakshi");
    expect(said(`${read.leftover} absent`, read.dictation)).toEqual(["order"]);
    // A child between two statuses that are the same has that status either way.
    expect(said(`${read.leftover} present`, read.dictation)).toEqual(["sakshi: present"]);
    expect(said("Absent: Riya. Absent: Harsh. Present: Sakshi. Present: Diya.")).toEqual(["unclear", "riya: absent", "order", "sakshi: present"]);
    // Pauses between the pieces change nothing.
    const bare = readSpokenRegister("Absent", REGISTER);
    const names = readSpokenRegister("Riya and Harsh", REGISTER, bare.dictation);
    expect(said(`${names.leftover} present Sakshi`, names.dictation)).toEqual(["order"]);
    // A bare status straight after a correction is still the corrected child's, and starts nothing.
    const corrected = readSpokenRegister("Harsh absent, no, present", REGISTER);
    expect(corrected.dictation.statusFirst).toBeNull();
    expect(said("Riya absent", corrected.dictation)).toEqual(["riya: absent"]);
  });

  it("reads the name first again once the teacher answers the question, or takes back the status that started it", () => {
    const asked = readSpokenRegister("Absent: Riya and Harsh. Present", REGISTER);
    expect(asked.calls.map(short)).toEqual(["unclear", "order"]);
    // Children it asked about, said again each with a status, are her answer.
    const answered = readSpokenRegister("Riya absent, Harsh absent", REGISTER, asked.dictation);
    expect(answered.calls.map(short)).toEqual(["riya: absent", "harsh: absent"]);
    expect(said("Sakshi absent, Diya present", answered.dictation)).toEqual(["sakshi: absent", "diya: present"]);
    // A child it did not ask about, with a different status, is not an answer.
    expect(said("Sakshi absent", asked.dictation)).toEqual(["order"]);
    // Nor is the same speech said again: its bare status comes first and clears the question, in one stretch or two.
    expect(said("Absent: Riya and Harsh. Present: Sakshi.", asked.dictation)).toEqual(["unclear", "order"]);
    const again = readSpokenRegister("Absent, Riya and Harsh.", REGISTER, asked.dictation);
    expect(said(`${again.leftover} present, Sakshi`, again.dictation)).toEqual(["order"]);
    // Only the status straight after the question can answer it.
    const between = readSpokenRegister("Sakshi present", REGISTER, asked.dictation);
    expect(between.calls.map(short)).toEqual(["sakshi: present"]);
    expect(said("Riya and Harsh absent", between.dictation)).toEqual(["order"]);
    // "Undo" after the status that started it, in the same stretch or the next.
    expect(said("Absent, undo, Riya present")).toEqual(["riya: present"]);
    const bare = readSpokenRegister("Absent", REGISTER);
    const undone = readSpokenRegister("undo", REGISTER, bare.dictation);
    expect(undone.calls.map(short)).toEqual(["undo nothing and the question"]);
    expect(said("Riya present", undone.dictation)).toEqual(["riya: present"]);
    // Taking back a later question leaves it reading status first.
    const later = readSpokenRegister("undo", REGISTER, asked.dictation);
    expect(said("Sakshi absent", later.dictation)).toEqual(["order"]);
  });

  it("takes back what was just heard: 'no', 'sorry', 'undo', 'scratch that'", () => {
    expect(said("Harsh absent, no, present")).toEqual(["harsh: absent", "undo harsh", "harsh: present (corrected)"]);
    expect(said("Diya absent, sorry, Riya absent")).toEqual(["diya: absent", "undo diya", "riya: absent"]);
    expect(said("Harsh absent undo")).toEqual(["harsh: absent", "undo harsh"]);
    expect(said("Harsh and Sakshi absent, scratch that")).toEqual(["harsh: absent", "sakshi: absent", "undo harsh+sakshi"]);
    // Nothing saved yet: nothing to take back.
    expect(said("undo")).toEqual(["undo nothing"]);
  });

  it("leaves out 'no', 'sorry' and 'wrong' that follow no status", () => {
    expect(said("Sorry, Riya absent")).toEqual(["riya: absent"]);
    expect(said("No, Riya absent")).toEqual(["riya: absent"]);
    expect(said("Harsh absent, no, sorry, Riya absent")).toEqual(["harsh: absent", "undo harsh", "riya: absent"]);
  });

  it("drops a question it just asked when taken back, and asks again rather than guess after it", () => {
    // "Aarav absent" with two Aaravs was never saved: the "no" drops it, and the bare status after names nobody.
    expect(said("Aarav absent, no, present")).toEqual(["unclear"]);
    expect(said("Aarav absent, no, Aarav Gupta present")).toEqual(["aarav-g: present"]);
    // Taken back with a child it could place: neither is saved, and a later "undo" does not reach for it.
    const read = readSpokenRegister("Sakshi present, Harsh and Aarav absent, no", REGISTER);
    expect(read.calls.map(short)).toEqual(["sakshi: present"]);
    expect(read.dictation.saved).toEqual([["sakshi"]]);
    expect(said("undo", read.dictation)).toEqual(["undo sakshi"]);
    expect(said("Harsh and all present, undo")).toEqual([]);
  });

  it("carries a dictation from one stretch to the next", () => {
    const first = readSpokenRegister("Harsh absent", REGISTER);
    expect(first.dictation.saved).toEqual([["harsh"]]);
    expect(first.dictation.lastWasCall).toBe(true);
    // "No" opening the next stretch takes back the last status of the one before.
    expect(said("no, present", first.dictation)).toEqual(["undo harsh", "harsh: present (corrected)"]);
    // A question still showing from the stretch before is what "undo" clears.
    const asked = readSpokenRegister("Aarav present", REGISTER);
    expect(said("undo", asked.dictation)).toEqual(["undo nothing and the question"]);
  });

  it("takes back every child named together, also when the question came last or in the stretch before", () => {
    // In one stretch: the child it placed is dropped with the question, so neither reaches the screen.
    const read = readSpokenRegister("Aarav and Harsh absent, no", REGISTER);
    expect(read.calls).toEqual([]);
    expect(read.dictation.saved).toEqual([]);
    expect(said("all and Harsh present, undo")).toEqual([]);
    // In the stretch before: "no" takes Harsh back and clears the question about Aarav.
    const before = readSpokenRegister("Harsh and Aarav absent", REGISTER);
    expect(before.dictation.saved).toEqual([["harsh"]]);
    expect(said("no", before.dictation)).toEqual(["undo harsh and the question"]);
    const after = readSpokenRegister("no", REGISTER, before.dictation).dictation;
    expect(after.saved).toEqual([]);
    expect(said("undo", after)).toEqual(["undo nothing"]);
  });

  it("goes back one thing at a time, leaving an earlier question showing until its turn", () => {
    // Rohan is dropped; the question about Aarav is the latest thing again, so the next "undo" clears it, not Harsh.
    const read = readSpokenRegister("Harsh present, Aarav present, Rohan absent, no", REGISTER);
    expect(read.calls.map(short)).toEqual(["harsh: present", "which of aarav-s/aarav-g: present"]);
    expect(read.dictation.open).toBe(true);
    expect(said("undo", read.dictation)).toEqual(["undo nothing and the question"]);
    // In one stretch, each "undo" reaches one further back: Sakshi, then the question about Aarav, then Harsh.
    // Dropping the question drops what came after it too (Sakshi and her undo), as none of it reached the screen.
    expect(said("Harsh present, Aarav present, Sakshi absent, undo, undo, undo")).toEqual(["harsh: present", "undo harsh"]);
    expect(said("Harsh present, Aarav present, Sakshi absent, undo, undo")).toEqual(["harsh: present"]);
    // A status taken back leaves the question asked before it showing.
    const asked = readSpokenRegister("Aarav present, Harsh absent, undo", REGISTER);
    expect(asked.calls.map(short)).toEqual(["which of aarav-s/aarav-g: present", "harsh: absent", "undo harsh"]);
    expect(asked.dictation.open).toBe(true);
  });

  it("leaves a name with no status yet for the next stretch", () => {
    const read = readSpokenRegister("Harsh present, Sakshi", REGISTER);
    expect(read.calls.map(short)).toEqual(["harsh: present"]);
    expect(read.leftover).toBe("sakshi");
    expect(readSpokenRegister("Harsh and Riya", REGISTER).leftover).toBe("harsh and riya");
    expect(readSpokenRegister("roll number 8", REGISTER).leftover).toBe("roll number 8");
    // A stretch that ends on "and" keeps it, so the next name is a second child.
    const joined = readSpokenRegister("Harsh and", REGISTER);
    expect(joined.leftover).toBe("harsh and");
    expect(said(`${joined.leftover} Sakshi absent`, joined.dictation)).toEqual(["harsh: absent", "sakshi: absent"]);
    expect(said(`${read.leftover} absent`, read.dictation)).toEqual(["sakshi: absent"]);
  });

  it("counts a child chosen from 'Which Aarav?' for undo", () => {
    const asked = readSpokenRegister("Aarav present", REGISTER);
    const chosen = statusSaved(asked.dictation, "aarav-g");
    expect(chosen.open).toBe(false);
    expect(said("undo", chosen)).toEqual(["undo aarav-g"]);
  });

  it("keeps the words as heard for each child", () => {
    const calls = readSpokenRegister("Roll number 8 is present, Harsh and Sakshi absent", REGISTER).calls;
    expect(calls.map((c) => c.heard)).toEqual(["roll number 8 present", "harsh absent", "sakshi absent"]);
  });
});
