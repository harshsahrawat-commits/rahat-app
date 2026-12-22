import { describe, expect, it } from "vitest";
import { doubtfulNames, nameChange, putName, withoutMarks } from "./doubtful-names";

/**
 * Everyday sentences of a remark or a note, many of each kind at once, because the reviews of #1634 found one more
 * kind each time: words that stand with a capital before a name, marks said before and after a name, and other
 * people's names beside the misheard one. "Swavik" was heard for Souvik Das, and "Kumar" for Kunal Verma.
 */

const BEFORE_A_NAME = [
  // School events, subjects, places and posts.
  "On Annual Day Swavik danced.", "On Sports Day Swavik danced.", "In the Science Fair Swavik won.", "At the Book Fair Swavik bought two books.",
  "On Children's Day Swavik sang.", "On Republic Day Swavik marched.", "On World Environment Day Swavik made a poster.", "On International Yoga Day Swavik led.",
  "At the Prize Distribution Swavik got a book.", "At the Farewell Party Swavik cried.", "In the Spelling Bee Swavik came third.", "In the Maths Olympiad Swavik did well.",
  "In the Hindi Poem Recitation Competition Swavik won.", "In the Poster Making Competition Swavik won.", "In the Swimming Gala Swavik won.", "In the Relay Race Swavik ran last.",
  "In Long Jump Swavik won.", "In the March Past Swavik led.", "In the Tree Plantation Drive Swavik helped.", "At the Blood Donation Camp Swavik helped.",
  "In the Half Yearly Examination Swavik improved.", "In the Pre Board Swavik did well.", "In Term 1 Swavik was shy.", "In the First Unit Test Swavik did well.",
  "In Social Studies Swavik asks good questions.", "In General Knowledge Swavik is the best.", "In Creative Writing Swavik shines.", "In EVS Swavik is attentive.",
  "At the Zoo Swavik asked questions.", "At the Science Museum Swavik asked questions.", "In the Computer Lab Swavik helps others.", "In the Reading Corner Swavik sits quietly.",
  "At the Gurudwara Swavik served food.", "At the Aquarium Swavik drew a shark.",
  "Vice Captain Swavik helped.", "Red House Captain Swavik lifted the cup.", "Head Boy Swavik welcomed the guests.", "Class Monitor Swavik keeps order.",
  // Class, Section and grade.
  "In Class 8-B Swavik leads.", "In 8 B Swavik leads.", "In Class VI B Swavik leads.", "In Section B Swavik leads.", "In Group C Swavik leads.", "Aarav got a B. Swavik got more.",
  // The first word of a sentence, a line or what follows a colon.
  "Watching Swavik dance was a joy.", "Strengths:\nWatching Swavik dance was a joy.", "Strengths: Watching Swavik dance was a joy.", "Homework:\nSwavik forgot his book.", "Sits beside Raj\nSwavik is kind.",
  "Met Swavik's mother today.", "Spoke to Swavik after class.", "Shifted Swavik to the front row.", "Trained Swavik for the race.", "Reminded Swavik about his diary.",
  "Phoned Swavik's mother.", "Please encourage Swavik to read.", "Help Swavik with tables.", "Hope Swavik feels better.", "Let Swavik try by himself first.",
  "When Swavik reads he slows down.", "Although Swavik is shy he tries.", "Unlike Swavik he is quiet.", "Besides Swavik nobody knew.", "Between Swavik and Aarav there is peace.",
  "Yesterday Swavik forgot his book.", "Unfortunately Swavik missed the test.", "Musically Swavik is gifted.", "Overall Swavik has done well.", "Has Swavik brought the form?",
  "Dear Parents, Swavik has been regular.", "Congratulations Swavik on your medal.", "Happy Birthday Swavik.", "Well done Swavik.", "Master Swavik has been regular.",
];

const WITH_A_MARK: [string, string][] = [
  ["Nine out of ten for Rohaan.", "… out of … for Rohaan."], ["Thirty out of fifty for Rohaan.", "… out of … for Rohaan."], ["Eight out of ten.", "… out of …."],
  ["Seven is her mark.", "… is her mark."], ["Ten on ten for Rohaan!", "… on … for Rohaan!"], ["Nil for Rohaan.", "… for Rohaan."], ["Twenty for Rohaan.", "… for Rohaan."],
  ["Thirty Six for Rohaan.", "… for Rohaan."], ["Thirtysix for Rohaan.", "… for Rohaan."], ["Seven and a half for Rohaan.", "… for Rohaan."], ["A hundred for Rohaan.", "… for Rohaan."],
  ["Rohaan: 36/50.", "Rohaan: …/…."], ["Rohaan got 7½.", "Rohaan got …."], ["Rohaan got 100%.", "Rohaan got …%."], ["Rohaan got ൩൬.", "Rohaan got …."], ["Rohaan got 36marks.", "Rohaan got …marks."],
  ["Rohaan got twenty, then thirty.", "Rohaan got …, then …."], ["Rohaan lost Five marks.", "Rohaan lost … marks."], ["Rohaan's marks: 12, 14.", "Rohaan's marks: …, …."],
  ["Full marks for Rohaan.", "… for Rohaan."], ["Half marks for Rohaan.", "… for Rohaan."], ["Rohaan got a full score.", "Rohaan got a …."], ["Rohaan got cent percent.", "Rohaan got …."],
  ["Rohaan got an A in Maths.", "Rohaan got an … in Maths."], ["A+ for Rohaan.", "…+ for Rohaan."], ["B for Rohaan.", "… for Rohaan."], ["Rohaan moved from C to B.", "Rohaan moved from … to …."],
  ["Rohaan got B2 in Science.", "Rohaan got … in Science."], ["A Grade for Rohaan.", "… Grade for Rohaan."],
  ["A in Maths for Rohaan.", "… in Maths for Rohaan."], ["A for Rohaan.", "… for Rohaan."], ["Maths: A in the unit test for Rohaan.", "Maths: … in the unit test for Rohaan."],
  ["A again for Rohaan.", "… again for Rohaan."], ["A on the project, Rohaan.", "… on the project, Rohaan."], ["A was well earned, Rohaan.", "… was well earned, Rohaan."],
  ["Rohaan got two A's and a B.", "Rohaan got … … and a …."], ["Rohaan got three As and two Bs.", "Rohaan got … … and … …."],
  // No mark, so nothing goes.
  ["A quiet child, like Rohaan.", "A quiet child, like Rohaan."], ["I sat with Rohaan.", "I sat with Rohaan."], ["Rohaan and I read Attendance rules.", "Rohaan and I read Attendance rules."],
  ["As Rohaan said, it rained.", "As Rohaan said, it rained."], ["As for Rohaan, he sang.", "As for Rohaan, he sang."], ["A kind, helpful child like Rohaan.", "A kind, helpful child like Rohaan."],
];

/** Children whose names sound like a number, all in one Section. */
const LIKE_NUMBERS = ["Neel Joshi", "Kirti Shah", "Shivan Das", "Naina Roy", "Ayat Khan", "Tanvi Iyer", "Rohan Gupta"];

/** Names of many parts of India and a few beyond, some of them words as well (Bharat, Meet, Happy, More). */
const OTHER_NAMES = (
  "Raj Rahul Aarav Priya Anita Bharat Meet Happy Lovely Karma Kashmir Santa Nil Dash Dev Om Ved Jai Ajay Vijay Amit Sumit Rohit Mohit Asha Usha Lata Rekha Sunny Lucky Honey Prince Joy Ruby Rose Jayanti Utsav " +
  "Ahmed Mohammed Javed Naved Khaled Syed Imran Irfan Zoya Fatima Farhan Gurpreet Harleen Manjeet Simran Jaspreet Fateh Lalrinpuii Zoramthanga Tsering Tshering Tashi Lepcha Longkumer Ningombam Basumatary Soren Murmu " +
  "Thomas George Jacob Mathew Joseph Mary Anna Fernandes Pinto Iyer Nair Menon Pillai Reddy Rao Gowda Hegde Patel Shah Mehta Joshi Desai More Patil Pawar Jadhav Sharma Gupta Agarwal Singh Kaur Gill Yadav Mishra Pandey Tiwari " +
  "Das Dutta Ghosh Bose Sen Roy Banerjee Ganguly Biswas Mahato Borah Gogoi Saikia Khan Sheikh Ansari Qureshi Siddiqui Tara Chand Than"
).split(" ");

describe("everyday sentences around a misheard name", () => {
  it("a word that is no name, beside \"Swavik\", never holds the offer of Souvik back, and nothing else in the box changes", () => {
    const wrong = BEFORE_A_NAME.filter((box) => {
      const change = nameChange(box, "Swavik", "Souvik Das");
      return !change || putName(box, change) !== box.replace(/Swavik/g, "Souvik");
    });
    expect(wrong).toEqual([]);
  });

  it("every mark is taken out, said before the name or after it, and nothing else", () => {
    expect(WITH_A_MARK.map(([said]) => [said, withoutMarks(said)])).toEqual(WITH_A_MARK);
  });

  it("a number is never asked about as a child's name, also with a Neel, a Kirti and a Shivan in the Section", () => {
    for (const [said] of WITH_A_MARK) expect([said, doubtfulNames(said, LIKE_NUMBERS)?.words ?? []]).toEqual([said, said.includes("Rohaan") ? ["Rohaan"] : []]);
  });

  it("somebody else's name beside \"Kumar\" always holds the offer of Kunal back, wherever the two stand", () => {
    const frames = ["% Kumar sang.", "Today % Kumar sang.", "On Annual Day % Kumar sang.", "Strengths: % Kumar sings.", "Note:\n% Kumar sang.", "Watching %-Kumar sing.", "Kumar % sang.", "We saw Kumar % sing."];
    const offered = OTHER_NAMES.flatMap((name) => frames.map((f) => f.replace("%", name))).filter((box) => nameChange(box, "Kumar", "Kunal Verma"));
    expect(offered).toEqual([]);
  });
});
