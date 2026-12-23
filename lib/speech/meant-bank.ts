/**
 * Names a teacher says and the speech service writes wrongly, with the child
 * she meant, to choose the model of ./meant.ts on (`npm run
 * heard-names:bank`). The "recording" cases are how Sarvam wrote the names in
 * the owner's own 79 recordings of 22 December 2026, on the voice trial's
 * made-up sheet of 8-B; the rest are made up: no real child or school.
 *
 * "nobody" cases are the traps: a child of another class, a teacher, a place,
 * a book, talk in the room. There the right answer is to offer no child.
 *
 * Every case is one Rahat's own rules leave in doubt, as they do for the
 * teacher (./meant-bank.test.ts holds it to that), except those marked `rule`,
 * which the rules already place: they show how the model does on real slips
 * (and "Olympiad", known for an everyday word since the paid run).
 */

import { doubtfulNames, nameHeard } from "./doubtful-names";
import { onMarkSheet, writingAbout, type Meant, type MeantQuestion } from "./meant";
import { spellNamesAsTheSchoolDoes } from "./name-spelling";
import { readSpokenMarks } from "./spoken-marks";
import { trialNames } from "./trial";

const CLASS_3A = [
  "Aanya Kapoor", "Abhinav Rao", "Advait Kulkarni", "Anushka Sen", "Arjun Reddy", "Asmita Deshmukh", "Bhavya Jain", "Chaitanya Murthy",
  "Devansh Mishra", "Divya Nambiar", "Eshaan Khanna", "Gauri Joshi", "Himanshu Yadav", "Ishaan Das", "Jahnavi Pillai", "Kartik Bansal",
  "Kavya Shetty", "Kriti Saxena", "Madhav Iyer", "Manpreet Gill", "Meenakshi Sundaram", "Nandini Bhatt", "Omprakash Jha", "Pranav Hegde",
  "Raghav Chopra", "Rudra Thakur", "Saanvi Agarwal", "Shreya Ghosh", "Souvik Das", "Tanishq Mehra", "Vaibhav Tiwari", "Yashasvi Chauhan",
];
const CLASS_5C = [
  "Abdul Rahman Shaikh", "Aisha Siddiqui", "Angelina Fernandes", "Arshdeep Dhillon", "Bhargavi Naidu", "Chandrika Menon", "Christina Thomas",
  "Dhanush Gounder", "Farheen Ansari", "Gautham Nair", "Harpreet Sandhu", "Ibrahim Qureshi", "Jeevan Prakash", "Jyotsna Mahapatra",
  "Keerthana Ramesh", "Lalrinpuii Sailo", "Mahalakshmi Ganesan", "Mrinalini Baruah", "Nagarjuna Varma", "Nyingma Bhutia", "Parthiban Selvam",
  "Rukmini Acharya", "Saraswati Hembram", "Shubhankar Dutta", "Thejaswini Gowda", "Tribhuvan Negi", "Umar Farooq", "Vignesh Balaji",
  "Wangchuk Lepcha", "Zubeida Mirza",
];

export const BANK_CLASSES = { "8-B": trialNames(), "3-A": CLASS_3A, "5-C": CLASS_5C } as const;

export type BankGroup = "recording" | "split" | "misheard" | "two" | "nobody";

export type BankName = {
  id: string;
  group: BankGroup;
  /** The Section, or the few children of a made-up one. */
  section: keyof typeof BANK_CLASSES;
  names?: readonly string[];
  /** What was heard: for a mark sheet, a name and its mark; for a remark, its words. */
  said: string;
  /** In a remark: the word in doubt, and the child it is about. */
  word?: string;
  about?: string;
  /** The child meant; two when either fits as well; none for nobody. */
  want: readonly string[];
  /** On a mark sheet, the children who have a mark already. */
  done?: readonly string[];
  /** Rahat's rules already settle this one, so the model would not be asked. */
  rule?: true;
};

type More = Partial<Pick<BankName, "names" | "done" | "rule">>;
let n = 0;
const mark = (group: BankGroup, section: BankName["section"], said: string, want: readonly string[], more: More = {}): BankName => ({
  id: `m${++n}`, group, section, said, want, ...more,
});
const remark = (group: BankGroup, section: BankName["section"], about: string, said: string, word: string, want: readonly string[], more: More = {}): BankName => ({
  id: `r${++n}`, group, section, about, said, word, want, ...more,
});

export const MEANT_BANK: BankName[] = [
  // The owner's own recordings, as Sarvam wrote them.
  mark("recording", "8-B", "Bhiksha absent", ["Bikash Gogoi"]),
  mark("recording", "8-B", "Swavik thirty six", ["Souvik Banerjee"]),
  mark("recording", "8-B", "Subhashree for forty three", ["Subhashree Mohanty"]),
  remark("recording", "8-B", "Prajwal Gowda", "Prabhbar's attention drifts after lunch.", "Prabhbar", ["Prajwal Gowda"]),
  remark("recording", "8-B", "Mohammed Faiz", "Mohammad Faz scored 18 out of 25 in the second unit test.", "Faz", ["Mohammed Faiz"]),
  mark("recording", "8-B", "Reeya 40", ["Riya Kaur"], { rule: true }),
  mark("recording", "8-B", "Aadya 42", ["Aadhya Menon"], { rule: true }),
  mark("recording", "8-B", "Kartikeyan 48", ["Karthikeyan Subramanian"], { rule: true }),
  mark("recording", "8-B", "Lalremurata 31", ["Lalremruata Hmar"], { rule: true }),
  mark("recording", "8-B", "Savik 36", ["Souvik Banerjee"], { rule: true }),
  mark("recording", "8-B", "Shri Harsha 27", ["Sri Harsha Reddy"], { rule: true }),
  mark("recording", "8-B", "Pranjwal Prajwal twenty eight", ["Prajwal Gowda"], { rule: true }),

  // One name heard as two words (#1607).
  mark("split", "8-B", "Subha Shree forty three", ["Subhashree Mohanty"]),
  mark("split", "8-B", "Lal Remruata thirty one", ["Lalremruata Hmar"]),
  mark("split", "8-B", "Car thick Ian forty eight", ["Karthikeyan Subramanian"]),
  mark("split", "8-B", "Har Jyot twenty six", ["Harjot Singh"]),
  mark("split", "3-A", "Om Prakaash forty", ["Omprakash Jha"]),
  mark("split", "3-A", "Man Preet forty two", ["Manpreet Gill"]),
  mark("split", "3-A", "Meena Akshi thirty nine", ["Meenakshi Sundaram"]),
  mark("split", "3-A", "Chetan ya twenty eight", ["Chaitanya Murthy"]),
  mark("split", "3-A", "Dev Anshu twenty nine", ["Devansh Mishra"]),
  mark("split", "3-A", "Add wait thirty eight", ["Advait Kulkarni"]),
  mark("split", "5-C", "Angel ina twenty five", ["Angelina Fernandes"]),
  mark("split", "5-C", "Arsh Deep forty four", ["Arshdeep Dhillon"]),
  mark("split", "5-C", "Lal Rin Pui thirty five", ["Lalrinpuii Sailo"]),
  mark("split", "5-C", "Maha Lakshmi forty five", ["Mahalakshmi Ganesan"]),
  mark("split", "5-C", "Naga Arjun twenty seven", ["Nagarjuna Varma"]),
  mark("split", "5-C", "Tejas Vini forty", ["Thejaswini Gowda"]),
  mark("split", "5-C", "Wang Chuck twenty four", ["Wangchuk Lepcha"]),
  remark("split", "8-B", "Subhashree Mohanty", "Subha Shree sang at the assembly.", "Shree", ["Subhashree Mohanty"]),
  remark("split", "3-A", "Omprakash Jha", "Om Prakaash shares his tiffin with everyone.", "Prakaash", ["Omprakash Jha"]),
  remark("split", "3-A", "Gauri Joshi", "She helped Meena Akshi with the chart.", "Akshi", ["Meenakshi Sundaram"]),
  remark("split", "8-B", "Kavin Raj", "In Class VI Raaj led the team.", "Raaj", ["Kavin Raj"], { names: ["Kavin Raj", "Viraj Singh"] }),
  remark("split", "8-B", "Mani Das", "Hi Maani, well done.", "Maani", ["Mani Das"], { names: ["Himani Rao", "Mani Das"] }),
  remark("split", "8-B", "Shan Rao", "In Class II Shaan leads.", "Shaan", ["Shan Rao"], { names: ["Shan Rao", "Ishaan Das"] }),

  // One name heard as another word.
  mark("misheard", "8-B", "Tensing forty four", ["Tenzin Dolma"]),
  mark("misheard", "8-B", "Jewel thirty", ["Joel D'Souza"]),
  mark("misheard", "8-B", "Kneel twelve", ["Neel Joshi"]),
  mark("misheard", "8-B", "Cushy thirty seven", ["Khushi Agarwal"]),
  mark("misheard", "8-B", "Zoey forty one", ["Zoya Khan"]),
  mark("misheard", "8-B", "Be cash absent", ["Bikash Gogoi"]),
  mark("misheard", "8-B", "Sock she twenty", ["Sakshi Iyer"]),
  mark("misheard", "8-B", "Drew thirty three", ["Dhruv Shah"]),
  mark("misheard", "3-A", "Gory thirty three", ["Gauri Joshi"]),
  mark("misheard", "3-A", "John V thirty", ["Jahnavi Pillai"]),
  mark("misheard", "3-A", "Way Bob thirty four", ["Vaibhav Tiwari"]),
  mark("misheard", "3-A", "Rodra twenty two", ["Rudra Thakur"], { rule: true }),
  mark("misheard", "3-A", "Sunway forty four", ["Saanvi Agarwal"]),
  mark("misheard", "3-A", "Nun Dini thirty five", ["Nandini Bhatt"]),
  mark("misheard", "3-A", "Abby now forty six", ["Abhinav Rao"]),
  mark("misheard", "3-A", "Car thick twenty seven", ["Kartik Bansal"]),
  mark("misheard", "3-A", "Tanish forty one", ["Tanishq Mehra"], { rule: true }),
  mark("misheard", "3-A", "Yes a swee nineteen", ["Yashasvi Chauhan"]),
  mark("misheard", "5-C", "Gotham thirty six", ["Gautham Nair"], { rule: true }),
  mark("misheard", "5-C", "Party ban thirty three", ["Parthiban Selvam"]),
  mark("misheard", "5-C", "Harp read forty", ["Harpreet Sandhu"]),
  mark("misheard", "5-C", "Curtain a forty one", ["Keerthana Ramesh"]),
  mark("misheard", "5-C", "Rook mini twenty nine", ["Rukmini Acharya"]),
  mark("misheard", "5-C", "Josna thirty", ["Jyotsna Mahapatra"]),
  mark("misheard", "5-C", "Omar forty four", ["Umar Farooq"]),
  mark("misheard", "5-C", "Big Nash thirty one", ["Vignesh Balaji"]),
  mark("misheard", "5-C", "Tree Bhuvan twenty two", ["Tribhuvan Negi"]),
  mark("misheard", "5-C", "Zoo bead a thirty seven", ["Zubeida Mirza"]),
  mark("misheard", "5-C", "Marina Lini twenty six", ["Mrinalini Baruah"]),
  mark("misheard", "5-C", "Danny sh twenty", ["Dhanush Gounder"]),
  remark("misheard", "3-A", "Souvik Das", "Swavik has started reading aloud in class.", "Swavik", ["Souvik Das"]),
  remark("misheard", "3-A", "Vaibhav Tiwari", "This term Webhav has been more careful with his sums.", "Webhav", ["Vaibhav Tiwari"], { rule: true }),
  remark("misheard", "3-A", "Kriti Saxena", "Please ask Greeti to bring her geometry box.", "Greeti", ["Kriti Saxena"]),
  remark("misheard", "5-C", "Jyotsna Mahapatra", "I am proud of how Jotsana speaks in debate.", "Jotsana", ["Jyotsna Mahapatra"]),
  remark("misheard", "5-C", "Nyingma Bhutia", "Today Ningama finished the whole worksheet.", "Ningama", ["Nyingma Bhutia"]),
  remark("misheard", "5-C", "Wangchuk Lepcha", "He and Gotam built a working model of a bridge.", "Gotam", ["Gautham Nair"], { rule: true }),
  remark("misheard", "8-B", "Hetvi Patel", "She sits with Cushi and both finish early.", "Cushi", ["Khushi Agarwal"]),

  // Two children the word fits about equally, and pairs the page settles.
  mark("two", "3-A", "Shaan forty", ["Eshaan Khanna", "Ishaan Das"]),
  mark("two", "3-A", "Shaan forty", ["Ishaan Das"], { done: ["Eshaan Khanna", "Aanya Kapoor", "Abhinav Rao", "Advait Kulkarni", "Gauri Joshi"] }),
  mark("two", "8-B", "Ishan or thirty", ["Ishaan Malhotra"], { done: ["Aadhya Menon", "Aarav Sharma", "Aarav Gupta", "Ishita Bose"] }),
  remark("two", "8-B", "Ananya Chatterjee", "She and Prea read the story together.", "Prea", ["Priya Sharma"]),
  mark("two", "8-B", "Shakti fifty", ["Sakshi Iyer"], { done: trialNames().filter((c) => c !== "Sakshi Iyer" && c !== "Zoya Khan") }),
  mark("two", "3-A", "Critter thirty", ["Kriti Saxena"], { done: CLASS_3A.filter((c) => c !== "Kriti Saxena" && c !== "Omprakash Jha") }),

  // Nobody on the list: another class's child, a teacher, a place, a book, talk in the room.
  mark("nobody", "3-A", "Zoya forty", []),
  mark("nobody", "3-A", "Farhan twenty", []),
  mark("nobody", "3-A", "Rohit forty", []),
  mark("nobody", "3-A", "Nisha thirty five", []),
  mark("nobody", "3-A", "Sneha thirty one", []),
  mark("nobody", "3-A", "Naveen twenty one", []),
  mark("nobody", "3-A", "Tara twenty two", []),
  mark("nobody", "5-C", "Rohan thirty three", []),
  mark("nobody", "5-C", "Deepika thirty", []),
  mark("nobody", "5-C", "Kabir forty four", []),
  mark("nobody", "5-C", "Lavanya eighteen", []),
  mark("nobody", "8-B", "Meghna thirty nine", []),
  mark("nobody", "8-B", "Rajat twenty five", []),
  mark("nobody", "8-B", "Fatima forty", []),
  mark("nobody", "3-A", "people in the hall thirty", []),
  mark("nobody", "3-A", "give me two", []),
  mark("nobody", "3-A", "turn to page forty two", []),
  mark("nobody", "5-C", "lunch is at one", []),
  mark("nobody", "5-C", "please close the door at ten", []),
  mark("nobody", "8-B", "bring chalk two", []),
  mark("nobody", "8-B", "madam came at eleven", []),
  mark("nobody", "8-B", "bus number twelve", []),
  remark("nobody", "3-A", "Raghav Chopra", "He was praised by Principal Raghunathan at the assembly.", "Raghunathan", []),
  remark("nobody", "3-A", "Kavya Shetty", "She won the Kavita recitation for her house.", "Kavita", []),
  remark("nobody", "3-A", "Abhinav Rao", "Please finish the Abhyas workbook before the holidays.", "Abhyas", []),
  remark("nobody", "3-A", "Bhavya Jain", "She danced at Bhavan last week.", "Bhavan", []),
  remark("nobody", "3-A", "Divya Nambiar", "Her cousin Rahul from another school helped her.", "Rahul", []),
  remark("nobody", "5-C", "Umar Farooq", "He enjoys the Panchatantra stories in the library.", "Panchatantra", []),
  remark("nobody", "5-C", "Saraswati Hembram", "She spoke well about the Ganga and its towns.", "Ganga", []),
  remark("nobody", "5-C", "Jeevan Prakash", "His Olympiad result was the best in the group.", "Olympiad", [], { rule: true }),
  remark("nobody", "8-B", "Dhruv Shah", "He should thank Coach Dhananjay for the extra practice.", "Dhananjay", []),
  remark("nobody", "8-B", "Lakshmi Venkataraman", "She read the Ramayana aloud with feeling.", "Ramayana", []),
  remark("nobody", "8-B", "Neel Joshi", "He was sick after the trip to Nainital.", "Nainital", []),
  remark("nobody", "8-B", "Tanvi Pillai", "Her partner Shivani is from 8-C.", "Shivani", []),
];

export const bankNames = (b: BankName): readonly string[] => b.names ?? BANK_CLASSES[b.section];

/** What Rahat's own rules make of a mark-sheet case. */
export const bankMarks = (b: BankName) =>
  readSpokenMarks(b.said, bankNames(b).map((name, i) => ({ studentId: name, name, rollNo: String(i + 1), hasMark: b.done?.includes(name) ?? false })), 50).entries.flatMap((e) => (e.kind === "mark" ? [e] : []));

/** The names in a remark that Rahat's own rules leave in doubt. */
export const bankDoubt = (b: BankName) => doubtfulNames(spellNamesAsTheSchoolDoes(b.said, bankNames(b)).text, bankNames(b));

/** What the model is asked for a case: the question the teacher's page would send. */
export function bankQuestion(b: BankName): MeantQuestion {
  const children = bankNames(b);
  if (b.word === undefined) {
    const heard = bankMarks(b).flatMap((e) => nameHeard(e.heard) ?? []);
    const noMarkYet = children.flatMap((name, i) => (b.done?.includes(name) ? [] : [i]));
    return { ...onMarkSheet(`Mathematics, ${b.section}`, "Unit Test 2"), said: heard.join(", "), doubtful: heard, children, noMarkYet };
  }
  const doubt = b.rule ? null : bankDoubt(b);
  return {
    ...writingAbout(`the Class teacher of ${b.section}`, "a remark", b.about!),
    said: doubt?.said ?? b.said,
    doubtful: doubt?.words ?? [b.word],
    children,
  };
}

export type BankResult = "right" | "one of two" | "missed" | "wrong child" | "nobody, and a child offered";

/**
 * How an answer did. "one of two": the child meant is offered beside another,
 * or one of two who fit equally is offered alone, so the teacher still decides.
 * A child offered for any other word of the sentence counts too.
 */
export function bankResult(b: BankName, q: MeantQuestion, meant: Meant): BankResult {
  const at = b.word === undefined ? 0 : q.doubtful.indexOf(b.word);
  const picks = (meant[at] ?? []).map((i) => q.children[i]!);
  const others = meant.flatMap((m, i) => (i === at ? [] : m.map((c) => q.children[c]!)));
  if (b.want.length === 0) return picks.length + others.length > 0 ? "nobody, and a child offered" : "right";
  if (others.some((name) => !b.want.includes(name)) || (picks.length > 0 && !picks.some((name) => b.want.includes(name)))) return "wrong child";
  if (picks.length === 0) return "missed";
  return picks.length === b.want.length && picks.every((name) => b.want.includes(name)) ? "right" : "one of two";
}
