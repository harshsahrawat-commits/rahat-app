import { describe, expect, it } from "vitest";
import { doubtfulNames, nameChange, nameHeard, putName } from "./doubtful-names";
import { spellNamesAsTheSchoolDoes } from "./name-spelling";
import { trialNames } from "./trial";

const CLASS_8B = trialNames();

describe("which words of a spoken remark may be a child's name heard wrongly", () => {
  it("is Prabhbar in \"Prabhbar's attention drifts after lunch\", and only that sentence is sent", () => {
    expect(doubtfulNames("Prabhbar's attention drifts after lunch. Sitting in the front row has helped.", CLASS_8B)).toEqual({
      said: "Prabhbar's attention drifts after lunch.",
      words: ["Prabhbar"],
    });
  });

  it("is Faz in \"Mohammad Faz scored 18\", once Mohammad is written as the school writes it", () => {
    const { text } = spellNamesAsTheSchoolDoes("Mohammad Faz scored 18 out of 25 in the second unit test.", CLASS_8B);
    expect(doubtfulNames(text, CLASS_8B)).toEqual({ said: "Mohammed Faz scored 18 out of 25 in the second unit test.", words: ["Faz"] });
  });

  // The other remarks of the owner's own recordings (22 December 2026), as the speech service wrote them.
  it.each([
    "Aarav led his group's science model this week and explained it clearly to the visitors.",
    "Ananya finds fractions difficult. Practice at home with simple word problems will help.",
    "Subhashree's English composition shows real imagination and careful spelling.",
    "Neel was absent on Monday and Tuesday and has 2 worksheets to complete.",
    "Riya and Diya worked together on the Hindi play and both spoke clearly.",
    "Siddharth needs to bring his geometry box every day. He has forgotten it 3 times.",
    "Gurpreet has shown steady progress from UT1 to UT2 in science.",
    "Joel was not in class for the PTM rehearsal and missed the instructions.",
    "Vaishnavi represented A to B in the inter-house quizzes and came back with good ideas.",
    "In Class VI she reads well. Homework is late.",
  ])("is no word of \"%s\", so nothing is asked", (remark) => {
    expect(doubtfulNames(remark, CLASS_8B)).toBeNull();
  });

  it("is none when the page knows no names", () => {
    expect(doubtfulNames("Prabhbar reads.", [])).toBeNull();
  });
});

describe("whether a mark that fits no child was said with a name", () => {
  it.each([
    ["swavik thirty six", "swavik"],
    ["bhiksha absent", "bhiksha"],
    ["subhashree for forty three", "subhashree for"],
    ["swavik got forty two", "swavik"],
    ["swavik absentee", "swavik"],
    ["abby now forty six", "abby now"],
    ["om prakaash 38", "om prakaash"],
    ["roll seventeen swavik forty and a half", "swavik"],
  ])("is in \"%s\": %s, without the mark or the roll number", (heard, name) => expect(nameHeard(heard)).toBe(name));
  it.each(["roll 62 40", "roll number sixty two forty", "roll 9 absent", "roll 62 got 40", "roll 62 scored 40 marks", "roll 9 absentee", "roll 62 okay 40"])("is not in \"%s\", so nothing is asked", (heard) => expect(nameHeard(heard)).toBeNull());
});

describe("what one tap on the child changes in the remark", () => {
  it.each([
    ["Prabhbar's attention drifts after lunch.", "Prabhbar", "Prajwal Gowda", "Prajwal's attention drifts after lunch."],
    ["Mohammed Faz scored 18.", "Faz", "Mohammed Faiz", "Mohammed Faiz scored 18."],
    ["Subha Shree sang.", "Subha", "Subhashree Mohanty", "Subhashree sang."],
    ["Subha Shree sang.", "Shree", "Subhashree Mohanty", "Subhashree sang."],
    ["Lal Remruata's kite flew.", "Remruata", "Lalremruata Hmar", "Lalremruata's kite flew."],
    ["Om Prakaash led.", "Prakaash", "Omprakash Jha", "Omprakash led."],
    // Every part of a name written in pieces goes, however the speech service cut it.
    ["Subha-Shree sang.", "Subha", "Subhashree Mohanty", "Subhashree sang."],
    ["Subha-shree's song was lovely.", "Subha", "Subhashree Mohanty", "Subhashree's song was lovely."],
    ["Meena akshi helped with the chart.", "Meena", "Meenakshi Sundaram", "Meenakshi helped with the chart."],
    ["Lal Rin Pui sang.", "Lal", "Lalrinpuii Sailo", "Lalrinpuii sang."],
    ["Lal Rin Pui sang.", "Rin", "Lalrinpuii Sailo", "Lalrinpuii sang."],
    ["Lal Rin Pui sang.", "Pui", "Lalrinpuii Sailo", "Lalrinpuii sang."],
    // A verb after a misheard name stays.
    ["Prabhbar drifts off after lunch.", "Prabhbar", "Prajwal Gowda", "Prajwal drifts off after lunch."],
    ["Prabhbar-led teams win.", "Prabhbar", "Prajwal Gowda", "Prajwal-led teams win."],
    // #1607: no word beside a name is lost.
    ["In Class VI Raaj led the team.", "Raaj", "Viraj Singh", "In Class VI Viraj led the team."],
    ["In Class VI Raaj led the team.", "Raaj", "Kavin Raj", "In Class VI Raj led the team."],
    ["Hi Maani, well done.", "Maani", "Mani Das", "Hi Mani, well done."],
    ["As Meeta said, it rained.", "Meeta", "Mita Roy", "As Mita said, it rained."],
    // Nor an everyday word people are called too (the third review of #1634).
    ["We will meet Ali tomorrow.", "Ali", "Mitali Roy", "We will meet Mitali tomorrow."],
    ["She reads better than Vee.", "Vee", "Thanvi Iyer", "She reads better than Thanvi."],
    // An everyday word goes when it is the first or last part of the name itself.
    ["Tree Bhuvan sang.", "Bhuvan", "Tribhuvan Negi", "Tribhuvan sang."],
    ["Today Party Ban sang.", "Ban", "Parthiban Selvam", "Today Parthiban sang."],
    ["Zoo Bead sang.", "Bead", "Zubeida Khatoon", "Zubeida sang."],
    ["Today Add Wait sang.", "Add", "Advait Kulkarni", "Today Advait sang."],
    ["Add wait sang.", "Add", "Advait Kulkarni", "Advait sang."],
    ["Today tree Bhuvan sang.", "Bhuvan", "Tribhuvan Negi", "Today Tribhuvan sang."],
    ["Sat Vik sang.", "Vik", "Satvik Rao", "Satvik sang."],
    ["Hi Tesh sang.", "Tesh", "Hitesh Shah", "Hitesh sang."],
    ["Today Day Anand sang.", "Anand", "Dayanand Rao", "Today Dayanand sang."],
    ["On Sports Day Anand sang.", "Anand", "Dayanand Rao", "On Sports Day Dayanand sang."],
    ["In Class VI Raj led.", "Raj", "Viraj Shah", "In Class VI Viraj led."],
    ["In Group A Shok danced.", "Shok", "Ashok Rao", "In Group A Ashok danced."],
    ["Har meet sang.", "Har", "Harmeet Kaur", "Harmeet sang."],
    ["Gur Meet sang.", "Gur", "Gurmeet Singh", "Gurmeet sang."],
    ["San Jay sang.", "Jay", "Sanjay Rao", "Sanjay sang."],
    ["Nil Esh sang.", "Esh", "Nilesh Patil", "Nilesh sang."],
    // A word of the sentence that only sounds like a part of the name stays (#1666).
    ["We met Ali today.", "Ali", "Mitali Roy", "We met Mitali today."],
    ["Jas met his mother.", "Jas", "Jasmeet Kaur", "Jasmeet met his mother."],
    ["We saw Rabh today.", "Rabh", "Saurabh Jain", "We saw Saurabh today."],
    ["On Sports Day Ananth sang.", "Ananth", "Dayanand Rao", "On Sports Day Dayanand sang."],
    ["Hi Raaj, well done.", "Raaj", "Viraj Shah", "Hi Viraj, well done."],
    ["At the party Ban sang.", "Ban", "Parthiban Selvam", "At the party Parthiban sang."],
    ["In Section B Haskar danced.", "Haskar", "Bhaskar Rao", "In Section B Bhaskar danced."],
    ["We will meet Ali tomorrow.", "Ali", "Meetali Roy", "We will meet Meetali tomorrow."],
    // Both halves go also when they are not the name letter for letter (the review of #1692).
    ["Today Sat Wik sang.", "Wik", "Satvik Rao", "Today Satvik sang."],
    ["Today Sat Beer sang.", "Beer", "Satbir Singh", "Today Satbir sang."],
    ["Today Sat Naam sang.", "Naam", "Satnam Singh", "Today Satnam sang."],
    ["Today Hi Tish sang.", "Tish", "Hitesh Shah", "Today Hitesh sang."],
    ["Today Day Ananth sang.", "Ananth", "Dayanand Rao", "Today Dayanand sang."],
    ["Aarav and Sat Wik sang.", "Wik", "Satvik Rao", "Aarav and Satvik sang."],
    ["Today Gur Meet sang.", "Gur", "Gurmit Singh", "Today Gurmit sang."],
    // "Day" is an event's in any sentence of the box, and after "Today" or a day of the week it is half of the name.
    ["He was ill. Today Day Anand sang.", "Anand", "Dayanand Rao", "He was ill. Today Dayanand sang."],
    ["On Monday Day Anand sang.", "Anand", "Dayanand Rao", "On Monday Dayanand sang."],
    ["Sports Day Anand sang.", "Anand", "Dayanand Rao", "Sports Day Dayanand sang."],
    ["He was ill. On Sports Day Anand sang.", "Anand", "Dayanand Rao", "He was ill. On Sports Day Dayanand sang."],
    ["At the Sports Meet Ali won.", "Ali", "Meetali Roy", "At the Sports Meet Meetali won."],
    ["One day Anand sang.", "Anand", "Dayanand Rao", "One day Dayanand sang."],
    // Small letters too, where the word can be nothing of hers.
    ["Today hi Tesh sang.", "Tesh", "Hitesh Shah", "Today Hitesh sang."],
    ["Today day Anand sang.", "Anand", "Dayanand Rao", "Today Dayanand sang."],
    ["Rish hi is absent.", "Rish", "Rishi Nair", "Rishi is absent."],
    ["Jig met sang.", "Jig", "Jigmet Dorje", "Jigmet sang."],
    ["He said hi Tesh, how are you.", "Tesh", "Hitesh Shah", "He said hi Hitesh, how are you."],
    // The verb after a name stays.
    ["Today Har is absent.", "Har", "Haris Khan", "Today Haris is absent."],
    ["Har is kind.", "Har", "Haris Khan", "Haris is kind."],
    ["Let Jas meet his mother.", "Jas", "Jasmeet Kaur", "Let Jasmeet meet his mother."],
    ["Will Jas meet Aarav?", "Jas", "Jasmeet Kaur", "Will Jasmeet meet Aarav?"],
    ["Today Har meet is absent.", "Har", "Harmeet Kaur", "Today Harmeet is absent."],
    ["I know who Har is.", "Har", "Haris Khan", "I know who Haris is."],
    ["Pris has improved.", "Pris", "Prisha Jain", "Prisha has improved."],
    ["Anik left early.", "Anik", "Aniket Rao", "Aniket left early."],
    ["On Monday Rosh sang.", "Rosh", "Roshan Das", "On Monday Roshan sang."],
    ["The day Rosh sang was a joy.", "Rosh", "Roshan Das", "The day Roshan sang was a joy."],
    ["We put Kav in the front row.", "Kav", "Kavin Raj", "We put Kavin in the front row."],
    ["Rish hi and Aarav sang.", "Rish", "Rishi Nair", "Rishi and Aarav sang."],
    ["We saw Kav in class.", "Kav", "Kavin Raj", "We saw Kavin in class."],
    ["Tan may not come.", "Tan", "Tanmay Roy", "Tanmay may not come."],
    ["Har is on time.", "Har", "Haris Khan", "Haris is on time."],
    ["We saw Mahe as he ran.", "Mahe", "Mahesh Rao", "We saw Mahesh as he ran."],
    ["Kavi in the front row sang.", "Kavi", "Kavin Raj", "Kavin in the front row sang."],
    ["Kav in need of help asked Zoya.", "Kav", "Kavin Raj", "Kavin in need of help asked Zoya."],
    ["Bis was on time.", "Bis", "Biswas Roy", "Biswas was on time."],
    ["Har is made captain.", "Har", "Harish Rao", "Harish is made captain."],
    ["Chand an sang.", "Chand", "Chandan Rao", "Chandan sang."],
    // So does a word of hers before it.
    ["We put Tel in the front row.", "Tel", "Patel Shah", "We put Patel in the front row."],
    ["Today met Ali at the gate.", "Ali", "Mitali Roy", "Today met Mitali at the gate."],
    ["Last May Hesh joined.", "Hesh", "Mahesh Rao", "Last May Mahesh joined."],
    ["We were glad last May Hesh joined.", "Hesh", "Mahesh Rao", "We were glad last May Mahesh joined."],
    ["Prav In sang.", "Prav", "Pravin Shah", "Pravin sang."],
    ["Jas met Ahmed.", "Jas", "Jasmeet Kaur", "Jasmeet met Ahmed."],
    // The child by the full name: the surname is nobody they met (the third review of #1692).
    ["Today Add wait Rao received a prize.", "Add", "Advait Rao", "Today Advait Rao received a prize."],
    ["Today Jig met Dorje sang.", "Jig", "Jigmet Dorje", "Today Jigmet Dorje sang."],
    ["Aarav and Cha ran Rao danced.", "Cha", "Charan Rao", "Aarav and Charan Rao danced."],
    ["Well done, Add wait Rao.", "Add", "Advait Rao", "Well done, Advait Rao."],
    ["We met Ali Roy today.", "Ali", "Mitali Roy", "We met Mitali Roy today."],
    ["Satya met Rao today.", "Satya", "Satyajit Rao", "Satyajit met Rao today."],
    ["An Kit More rose early.", "Kit", "Ankit More", "Ankit More rose early."],
    // The third list of #1701: said of a child, something done to a child, a place, a surname standing there already.
    ["Har is talented.", "Har", "Haris Khan", "Haris is talented."],
    ["Har is interested in music.", "Har", "Haris Khan", "Haris is interested in music."],
    ["Har is liked by all.", "Har", "Haris Khan", "Haris is liked by all."],
    ["Har is advised to read more.", "Har", "Haris Khan", "Haris is advised to read more."],
    ["Sat Vik organised the fair.", "Vik", "Satvik Rao", "Satvik organised the fair."],
    ["Jig met organised the fair.", "Jig", "Jigmet Dorje", "Jigmet organised the fair."],
    ["Har is organised and neat.", "Har", "Haris Khan", "Haris is organised and neat."],
    ["Har is distracted in class.", "Har", "Haris Khan", "Haris is distracted in class."],
    ["We praised \"Sat Vik\" today.", "Vik", "Satvik Rao", "We praised \"Satvik\" today."],
    ["We call him \"Sat Vik\".", "Vik", "Satvik Rao", "We call him \"Satvik\"."],
    ["Swa to read more at home.", "Swa", "Swati Rao", "Swati to read more at home."],
    ["I told Pin to read a poem.", "Pin", "Pinto Rao", "I told Pinto to read a poem."],
    ["Zoya and Swa to read more.", "Swa", "Swati Rao", "Zoya and Swati to read more."],
    ["Please call Lesh today.", "Lesh", "Kamlesh Rao", "Please call Kamlesh today."],
    ["Here come Lesh and Zoya.", "Lesh", "Kamlesh Rao", "Here come Kamlesh and Zoya."],
    ["At the Zoo Bin cried.", "Bin", "Jubin Shah", "At the Zoo Jubin cried."],
    ["Under the Tree Bhuvan sat.", "Bhuvan", "Tribhuvan Rao", "Under the Tree Tribhuvan sat."],
    ["I saw that Tree Bhuvan sang.", "Bhuvan", "Tribhuvan Rao", "I saw that Tribhuvan sang."],
    ["Our Tree Bhuvan sang.", "Bhuvan", "Tribhuvan Rao", "Our Tribhuvan sang."],
    ["At Assembly Tree Bhuvan sang.", "Bhuvan", "Tribhuvan Rao", "At Assembly Tribhuvan sang."],
    ["In Maths Call Yan helped.", "Yan", "Kalyan Rao", "In Maths Kalyan helped."],
    ["Tree Bhuvan's handwriting is neat.", "Bhuvan", "Tribhuvan Rao", "Tribhuvan's handwriting is neat."],
    ["Tree Bhuvan participates well.", "Bhuvan", "Tribhuvan Rao", "Tribhuvan participates well."],
    ["Sat Vik's mother came.", "Vik", "Satvik Rao", "Satvik's mother came."],
    ["Today Tto Sharma sang.", "Tto", "Bittu Sharma", "Today Bittu Sharma sang."],
    ["On 8 May Hesh sang.", "Hesh", "Mahesh Rao", "On 8 May Mahesh sang."],
    ["We praised Aarav, Tree Bhuvan and Zoya.", "Bhuvan", "Tribhuvan Rao", "We praised Aarav, Tribhuvan and Zoya."],
    ["In the story Bee Kash was a king.", "Kash", "Bikash Rao", "In the story Bikash was a king."],
    ["At the Assembly Raj Eev sang.", "Eev", "Rajeev Rao", "At the Assembly Rajeev sang."],
    ["At the Party, Tree Bhuvan sang.", "Bhuvan", "Tribhuvan Rao", "At the Party, Tribhuvan sang."],
    ["At the Party tree Bhuvan sang.", "Bhuvan", "Tribhuvan Rao", "At the Party Tribhuvan sang."],
    ["An War sang.", "An", "Anwar Khan", "Anwar sang."],
    ["We praised An War today.", "An", "Anwar Khan", "We praised Anwar today."],
    ["In the Ramayana Tree Bhuvan sang.", "Bhuvan", "Tribhuvan Rao", "In the Ramayana Tribhuvan sang."],
    // The rest of the lists of #1701.
    ["On Mother's Day Anand sang.", "Anand", "Dayanand Rao", "On Mother's Day Dayanand sang."],
    ["On Founder's Day Anand sang.", "Anand", "Dayanand Rao", "On Founder's Day Dayanand sang."],
    ["At the Party Ban sang.", "Ban", "Tiban Roy", "At the Party Tiban sang."],
    ["Ahmed met Ali today.", "Ali", "Mitali Roy", "Ahmed met Mitali today."],
    // "This" stands before a name as well, and a list or praise is no request (the review of #1765).
    ["This Call Yan never listens.", "Yan", "Kalyan Rao", "This Kalyan never listens."],
    ["This Tree Bhuvan never listens.", "Bhuvan", "Tribhuvan Rao", "This Tribhuvan never listens."],
    ["This Zoo Bin never listens.", "Bin", "Jubin Shah", "This Jubin never listens."],
    ["Every Tree Bhuvan plants grows.", "Bhuvan", "Tribhuvan Rao", "Every Tree Tribhuvan plants grows."],
    ["Under this Tree Bhuvan sat.", "Bhuvan", "Tribhuvan Rao", "Under this Tree Tribhuvan sat."],
    ["We praised Aarav, Call Yan and Zoya.", "Yan", "Kalyan Rao", "We praised Aarav, Kalyan and Zoya."],
    ["Aarav, Call Yan and Zoya sang.", "Yan", "Kalyan Rao", "Aarav, Kalyan and Zoya sang."],
    ["Well done, Call Yan.", "Yan", "Kalyan Rao", "Well done, Kalyan."],
    ["Today, Call Yan's work was neat.", "Yan", "Kalyan Rao", "Today, Kalyan's work was neat."],
    ["In class, Call Yan always helps.", "Yan", "Kalyan Rao", "In class, Kalyan always helps."],
    ["In Sports Call Yan won.", "Yan", "Kalyan Rao", "In Sports Kalyan won."],
    ["At School Call Yan helped.", "Yan", "Kalyan Rao", "At School Kalyan helped."],
    ["In Singing Call Yan improved.", "Yan", "Kalyan Rao", "In Singing Kalyan improved."],
    ["In Drawing Zoo Bin improved.", "Bin", "Jubin Shah", "In Drawing Jubin improved."],
    ["Today, Call Yan always helped.", "Yan", "Kalyan Rao", "Today, Kalyan always helped."],
    ["Sat Vik organised games for the juniors.", "Vik", "Satvik Rao", "Satvik organised games for the juniors."],
    ["Sat Vik organised two games.", "Vik", "Satvik Rao", "Satvik organised two games."],
    ["Met Ali organised games.", "Ali", "Mitali Roy", "Mitali organised games."],
    ["Sat Vik motivated others.", "Vik", "Satvik Rao", "Satvik motivated others."],
    ["Jas meet Kaur always helps.", "Jas", "Jasmeet Kaur", "Jasmeet Kaur always helps."],
    ["Jas meet Kaur and Zoya sang.", "Jas", "Jasmeet Kaur", "Jasmeet Kaur and Zoya sang."],
    ["Well done, Jas meet Kaur.", "Jas", "Jasmeet Kaur", "Well done, Jasmeet Kaur."],
    ["Gur meet Singh of Class 8 sang.", "Gur", "Gurmeet Singh", "Gurmeet Singh of Class 8 sang."],
    ["Please ask Gur meet Singh to bring the form.", "Gur", "Gurmeet Singh", "Please ask Gurmeet Singh to bring the form."],
    ["We gave a card to Jas meet Kaur.", "Jas", "Jasmeet Kaur", "We gave a card to Jasmeet Kaur."],
    ["Jig met Dorje always helps.", "Jig", "Jigmet Dorje", "Jigmet Dorje always helps."],
    // The surname after both, said of the child: the fourth list of #1701.
    ["Nit in Rao's handwriting improved.", "Nit", "Nitin Rao", "Nitin Rao's handwriting improved."],
    ["We praised Jig met Dorje today.", "Jig", "Jigmet Dorje", "We praised Jigmet Dorje today."],
    ["Well done, Add wait Rao. Class 8 clapped.", "Add", "Advait Rao", "Well done, Advait Rao. Class 8 clapped."],
    ["He believed in Dara.", "Dara", "Indira Rao", "He believed in Indira."],
    ["The song on Kar and Zoya won.", "Kar", "Onkar Singh", "The song on Onkar and Zoya won."],
    ["Ask Dul today.", "Dul", "Abdul Karim", "Ask Abdul today."],
    ["The Award Iti won was big.", "Iti", "Aditi Rao", "The Award Aditi won was big."],
    // Half of the name goes whatever the verb after it (the second review of #1692).
    ["Today Add wait received a prize.", "Add", "Advait Rao", "Today Advait received a prize."],
    ["Jig met showed his work.", "Jig", "Jigmet Dorje", "Jigmet showed his work."],
    ["Jig-met received a prize.", "Jig", "Jigmet Dorje", "Jigmet received a prize."],
    ["Today Add wait kept quiet.", "Add", "Advait Rao", "Today Advait kept quiet."],
    ["Call Yan received a prize.", "Yan", "Kalyan Rao", "Kalyan received a prize."],
    ["Today Jig met Zoya.", "Jig", "Jigmet Dorje", "Today Jigmet met Zoya."],
    ["In Maths Jig met his match.", "Jig", "Jigmet Dorje", "In Maths Jigmet met his match."],
    ["He said Jig met his mother.", "Jig", "Jigmet Dorje", "He said Jigmet met his mother."],
    ["Aarav sang and met Ali at the gate.", "Ali", "Mitali Roy", "Aarav sang and met Mitali at the gate."],
    ["Nit it seems is ill.", "Nit", "Nitin Rao", "Nitin it seems is ill."],
    // The month in a date and the event keep their word, whatever stands before them.
    ["On 5th May Hesh joined.", "Hesh", "Mahesh Rao", "On 5th May Mahesh joined."],
    ["From 3 May Hesh was absent.", "Hesh", "Mahesh Rao", "From 3 May Mahesh was absent."],
    ["On Children's Day Anand sang.", "Anand", "Dayanand Rao", "On Children's Day Dayanand sang."],
    ["On Teachers' Day Anand sang.", "Anand", "Dayanand Rao", "On Teachers' Day Dayanand sang."],
    ["We praised May Uri today.", "Uri", "Mayuri Patil", "We praised Mayuri today."],
    ["Today May Uri sang.", "Uri", "Mayuri Patil", "Today Mayuri sang."],
    // An everyday word begins a name that begins with the same sound, also spelt another way.
    ["Today Call Yan sang.", "Yan", "Kalyan Rao", "Today Kalyan sang."],
    ["We praised Call Pesh today.", "Pesh", "Kalpesh Shah", "We praised Kalpesh today."],
    ["Today Zoo Bin sang.", "Bin", "Jubin Roy", "Today Jubin sang."],
    ["Aarav and Zoo Hi danced.", "Hi", "Juhi Rao", "Aarav and Juhi danced."],
    ["Today Cup Il sang.", "Il", "Kapil Dev", "Today Kapil sang."],
    ["Today Can Ishk sang.", "Ishk", "Kanishk Rao", "Today Kanishk sang."],
    ["Today Come Lesh sang.", "Lesh", "Kamlesh Rao", "Today Kamlesh sang."],
    ["In Maths Come Lesh improved.", "Lesh", "Kamlesh Rao", "In Maths Kamlesh improved."],
    ["Day Enand sang.", "Enand", "Dayanand Rao", "Dayanand sang."],
    ["Mock Sha left early.", "Sha", "Moksha Jain", "Moksha left early."],
    ["Zoya met Ali today.", "Ali", "Mitali Roy", "Zoya met Mitali today."],
    ["We will call Yan tomorrow.", "Yan", "Kalyan Rao", "We will call Kalyan tomorrow."],
    ["The next day Anand sang.", "Anand", "Dayanand Rao", "The next day Dayanand sang."],
    ["Aarav sang and met Ali.", "Ali", "Mitali Roy", "Aarav sang and met Mitali."],
    ["Yesterday, met Ali at the gate.", "Ali", "Mitali Roy", "Yesterday, met Mitali at the gate."],
    ["With clay Mini made a pot.", "Mini", "Kamini Rao", "With clay Kamini made a pot."],
    ["Chess Hav won, and Judo Aarav.", "Hav", "Keshav Rao", "Chess Keshav won, and Judo Aarav."],
    ["On Doctors' Day Anand sang.", "Anand", "Dayanand Rao", "On Doctors' Day Dayanand sang."],
    ["On Yoga Day Anant sang.", "Anant", "Dayanand Rao", "On Yoga Day Dayanand sang."],
    ["She taught May Uri today.", "Uri", "Mayuri Patil", "She taught Mayuri today."],
    ["We heard that yesterday Jig met Zoya.", "Jig", "Jigmet Dorje", "We heard that yesterday Jigmet met Zoya."],
    ["Tell Swa to read.", "Swa", "Swati Rao", "Tell Swati to read."],
    ["Today Ylor sat quietly.", "Ylor", "Taylor Dias", "Today Taylor sat quietly."],
    ["Jig met left early.", "Jig", "Jigmet Dorje", "Jigmet left early."],
    // "City" begins Sitaram, Sita and Sitalakshmi, so it is no everyday word (the third review of #1765).
    ["We praised City Ram.", "Ram", "Sitaram Sharma", "We praised Sitaram."],
    ["Today City Ram sang.", "Ram", "Sitaram Rao", "Today Sitaram sang."],
    ["City Lakshmi sang.", "Lakshmi", "Sitalakshmi Iyer", "Sitalakshmi sang."],
    // A subject after the name can sing nothing.
    ["Today Sid Art sang.", "Sid", "Siddharth Rao", "Today Siddharth sang."],
  ])("\"%s\" with %s meant for %s", (box, word, child, after) => {
    expect(putName(box, nameChange(box, word, child)!)).toBe(after);
  });

  it("changes the words wherever they stand, and never part of another word", () => {
    const box = "Faz ran. Fazil helped Faz. Faz's kite flew.";
    expect(putName(box, nameChange(box, "Faz", "Mohammed Faiz")!)).toBe("Faiz ran. Fazil helped Faiz. Faiz's kite flew.");
  });

  // The word can stand in one box as the whole name and as half of one (review of #1634).
  it.each([
    ["Subha sang. Subha Shree danced.", "Subhashree Mohanty", "Subhashree sang. Subha Shree danced.", "Subhashree sang. Subhashree danced."],
    ["Subha Shree danced. Subha sang.", "Subhashree Mohanty", "Subhashree danced. Subha sang.", "Subhashree danced. Subhashree sang."],
    ["Subha sang. Subha-Shree danced.", "Subhashree Mohanty", "Subhashree sang. Subha-Shree danced.", "Subhashree sang. Subhashree danced."],
    ["Subha sang. Subha shree danced.", "Subhashree Mohanty", "Subhashree sang. Subha shree danced.", "Subhashree sang. Subhashree danced."],
  ])("\"%s\": the first tap leaves no half of a name, and a second question settles the rest", (box, child, once, twice) => {
    const first = putName(box, nameChange(box, "Subha", child)!);
    expect(first).toBe(once);
    expect(putName(first, nameChange(first, "Subha", child)!)).toBe(twice);
  });

  it("leaves \"Raj Kumar\" alone when Raj is meant for Rajan Verma: a surname that is not his would be left standing", () => {
    const box = "Raj helped Raj Kumar.";
    const once = putName(box, nameChange(box, "Raj", "Rajan Verma")!);
    expect(once).toBe("Rajan helped Raj Kumar.");
    expect(nameChange(once, "Raj", "Rajan Verma")).toBeNull();
    expect(nameChange("Raj Kumar sang.", "Raj", "Rajan Verma")).toBeNull();
  });

  it.each([
    ["Watching Swavik dance was a joy.", "Swavik", "Souvik Das", "Watching Souvik dance was a joy."],
    ["Swavik Das led.", "Swavik", "Souvik Das", "Souvik Das led."],
    ["Our House Captain Swavik led.", "Swavik", "Souvik Das", "Our House Captain Souvik led."],
    ["Swavik Das led.", "Swavik", "Souvik Kumar Das", "Souvik Das led."],
  ])("\"%s\": an everyday word, also first in a sentence, and the child's own surname are no half of a wrong name", (box, word, child, after) => {
    expect(putName(box, nameChange(box, word, child)!)).toBe(after);
  });

  it.each([
    "Raj Kumar sang.", "Today Raj Kumar sang.", "On Annual Day Raj Kumar sang.", "Strengths:\nRaj Kumar sings well.",
    "S Kumar sang.", "S. Kumar sang.", "Today S Kumar sang.", "Raj K. Kumar sang.", "Kumar B sang.", "Kumar B. Rao sang.", "S-Kumar sang.",
    "Bharat Kumar sang.", "Meet Kumar sang.", "Kumar Dash sang.",
  ])("\"%s\" is somebody else's name, so no \"Kunal\" is offered for its \"Kumar\" when Kunal Verma was meant", (box) => {
    expect(nameChange(box, "Kumar", "Kunal Verma")).toBeNull();
  });

  it.each([
    ["And Rosh sang.", "Rosh", "Anand Rakesh", "And Rakesh sang."],
    ["She Laa sang.", "Laa", "Sheela Nair", "She Sheela sang."],
  ])("\"%s\": an everyday word beside the name stays, even where the two together sound like it", (box, word, child, after) => {
    expect(putName(box, nameChange(box, word, child)!)).toBe(after);
  });

  it.each([
    ["Meet Ali tomorrow.", "Ali", "Meetali Roy"],
    ["Meet Ali tomorrow.", "Ali", "Mitali Roy"],
    ["Hi Tish, well done.", "Tish", "Hitesh Shah"],
    ["Met Ali today.", "Ali", "Mitali Roy"],
    ["Today Jas meet his mother.", "Jas", "Jasmeet Kaur"],
    ["Let Har meet play.", "Har", "Harmeet Kaur"],
    ["Aarav and Chi ran Rao danced.", "Chi", "Charan Rao"],
    ["I saw that zoo Naid Sharma sat quietly.", "Naid", "Junaid Sharma"],
    ["Our zoo Bin Dorje sang.", "Bin", "Jubin Dorje"],
    ["Our bee Tto Sharma sang.", "Tto", "Bittu Sharma"],
    // A line, a bullet, a number or an opening quotation mark begins a sentence too (#1701).
    ["1) Met Ali today.", "Ali", "Mitali Roy"],
    ["2. Met Ali today.", "Ali", "Mitali Roy"],
    ["Notes:\n- Met Ali today.", "Ali", "Mitali Roy"],
    ["• Met Ali today.", "Ali", "Mitali Roy"],
    ["She said, \"Hi Tish, how are you?\"", "Tish", "Hitesh Shah"],
    ["She said, “Met Ali today.”", "Ali", "Mitali Roy"],
    ["- Call Yan tomorrow.", "Yan", "Kalyan Rao"],
    ["She said, \"Call Yan tomorrow.\"", "Yan", "Kalyan Rao"],
    ["Reminder, Call Yan.", "Yan", "Kalyan Rao"],
    ["Reminder, Call Yan because he left.", "Yan", "Kalyan Rao"],
    ["Call Yan always before lunch.", "Yan", "Kalyan Rao"],
    ["If he is ill, Call Yan and Zoya.", "Yan", "Kalyan Rao"],
    ["Reminder for Aarav, Call Yan tomorrow.", "Yan", "Kalyan Rao"],
    ["Thank you, Call Yan tomorrow.", "Yan", "Kalyan Rao"],
    ["On Monday, Call Yan.", "Yan", "Kalyan Rao"],
    ["If he is ill, Call Yan's mother.", "Yan", "Kalyan Rao"],
    // The third list of #1701: a place or an event of two words, a number that is no date's, somebody described.
    ["At Roll Call Yan was absent.", "Yan", "Kalyan Rao"],
    ["On Phone Call Yan was rude.", "Yan", "Kalyan Rao"],
    ["In Video Call Yan was rude.", "Yan", "Kalyan Rao"],
    ["At National Zoo Bin cried.", "Bin", "Jubin Thomas"],
    ["At State Zoo Bin cried.", "Bin", "Jubin Thomas"],
    ["At City Zoo Bin cried.", "Bin", "Jubin Thomas"],
    ["At the City Zoo Bin cried.", "Bin", "Jubin Thomas"],
    ["At the World Cup Il cheered.", "Il", "Kapil Rao"],
    ["She won the Tree Bhuvan trophy.", "Bhuvan", "Tribhuvan Rao"],
    ["In Class 8 May Hesh sang.", "Hesh", "Mahesh Rao"],
    ["Jig met retired teachers at the fair.", "Jig", "Jigmet Dorje"],
    ["We made Jas meet retired teachers.", "Jas", "Jasmeet Kaur"],
    ["Har is danced well.", "Har", "Haris Khan"],
    ["Har is helped by carrying books.", "Har", "Haris Khan"],
    ["Har is came by bus.", "Har", "Haris Khan"],
    ["Har is went by train.", "Har", "Haris Khan"],
    ["Har is sat by the window.", "Har", "Haris Khan"],
    ["Har is walked by the gate.", "Har", "Haris Khan"],
    ["Har is organised the fair.", "Har", "Haris Khan"],
    ["Har is motivated his team.", "Har", "Haris Khan"],
    ["Har is motivated Zoya.", "Har", "Haris Khan"],
    ["Met Ali's mother today.", "Ali", "Mitali Roy"],
    ["Met Ali's mother came.", "Ali", "Mitali Roy"],
    ["Pin to read a poem.", "Pin", "Pinto Rao"],
    ["Today Pin to read a poem.", "Pin", "Pinto Rao"],
    ["Aarav and Pin to read a poem.", "Pin", "Pinto Rao"],
    ["Har is asked to sing.", "Har", "Haris Khan"],
    ["In Dira's mother came.", "Dira", "Indira Rao"],
    ["At the Assembly Call Yan was absent.", "Yan", "Kalyan Rao"],
    ["Mark Andeya's work today.", "Andeya", "Markandeya Rao"],
    ["Sit Ara and read.", "Ara", "Sitara Khan"],
    // The child's surname that may be a house's, a grown-up's or somebody else's: the fourth list of #1701.
    ["We put Kav in Raj House.", "Kav", "Kavin Raj"],
    ["Put Nit in Rao House.", "Nit", "Nitin Rao"],
    ["Will Jas meet Kaur today?", "Jas", "Jasmeet Kaur"],
    ["Sach in Tagore House ran.", "Sach", "Sachin Tagore"],
    ["Har is Khan's friend.", "Har", "Haris Khan"],
    ["Nit in Rao's class sang.", "Nit", "Nitin Rao"],
    ["Har is Khan Sir's favourite.", "Har", "Haris Khan"],
    ["Let Jas meet Kaur today.", "Jas", "Jasmeet Kaur"],
    ["Today Jig met Dorje's mother.", "Jig", "Jigmet Dorje"],
    ["Today Jig met Dorje Sir.", "Jig", "Jigmet Dorje"],
    ["Then Jig met Dorje at the gate.", "Jig", "Jigmet Dorje"],
    // Accepted as they are: both readings of each are as likely ("Our librarian Kumar gave him a book").
    ["Our librarian Swavik keeps books.", "Swavik", "Souvik Das"],
    ["At the sports meet Ali won.", "Ali", "Meetali Roy"],
    ["Can Chan sang.", "Chan", "Kanchan Rao"],
    ["Today come Lesh sang.", "Lesh", "Kamlesh Rao"],
    ["We Kas sang.", "Kas", "Vikas Shah"],
    ["We Raj received a prize.", "Raj", "Viraj Rao"],
    ["Today Sak hi topped the class.", "Sak", "Sakshi Jain"],
    ["I told Sak hi.", "Sak", "Sakshi Jain"],
    ["We saw Jas meet today.", "Jas", "Jasmeet Kaur"],
    ["We helped Jas meet.", "Jas", "Jasmeet Kaur"],
    ["Today hi Mit sang.", "Mit", "Himmat Singh"],
    ["I told Samrit hi.", "Samrit", "Samriddhi Rao"],
    ["In Art Ika won.", "Ika", "Artika Sen"],
    ["Last May Uri joined.", "Uri", "Mayuri Patil"],
    ["At Assembly Day Anand sang.", "Anand", "Dayanand Rao"],
    ["Today sat Vik sang.", "Vik", "Satvik Rao"],
    ["We praised sat Naam.", "Naam", "Satnam Singh"],
    ["We praised Roh it.", "Roh", "Rohit Sen"],
    ["Aarav, Jig met and Zoya sang.", "Jig", "Jigmet Dorje"],
    ["Aarav, sat Vik and Zoya sang.", "Vik", "Satvik Rao"],
    ["We praised Jig met.", "Jig", "Jigmet Dorje"],
    ["We saw Jig met sing.", "Jig", "Jigmet Dorje"],
    ["He was ill. Hi Tish, well done.", "Tish", "Hitesh Shah"],
    ["We Met Ali today.", "Ali", "Mitali Roy"],
    ["On Sat Vik sang.", "Vik", "Satvik Rao"],
    ["Today in Art Ika won.", "Ika", "Artika Sen"],
    ["Today in Dira sang.", "Dira", "Indira Rao"],
    ["At Assembly Day Ananth sang.", "Ananth", "Dayanand Rao"],
    ["As Meeta said, it rained.", "Meeta", "Asmita Sen"],
    ["Today Har Is absent.", "Har", "Haris Khan"],
    ["A dance by Raj And her friend.", "Raj", "Rajan Pillai"],
    ["We praised Roh it for his song.", "Roh", "Rohit Sen"],
    ["We saw Nit in sing.", "Nit", "Nitin Rao"],
    ["Abhij it helped Zoya.", "Abhij", "Abhijit Das"],
    ["Prav in helped Zoya.", "Prav", "Praveen Nair"],
    ["We saw Prav in.", "Prav", "Praveen Nair"],
    ["We saw Tan may today.", "Tan", "Tanmay Roy"],
    ["We saw Tan may.", "Tan", "Tanmay Roy"],
    ["Tan may sang.", "Tan", "Tanmay Roy"],
    ["Today Har is sang.", "Har", "Haris Khan"],
    ["We praised Har is.", "Har", "Haris Khan"],
    ["Aarav, Har is and Zoya sang.", "Har", "Haris Khan"],
    ["We saw Har is sing.", "Har", "Haris Khan"],
    ["He sat with in Dira.", "Dira", "Indira Rao"],
    ["Aarav, as Hwin and Zoya sang.", "Hwin", "Ashwin Nair"],
    ["Rosh sang spoke well.", "Rosh", "Roshan Das"],
    ["Anik left is absent.", "Anik", "Aniket Rao"],
    // The second review of #1692: a half that could be hers, with a verb or nothing of hers after it.
    ["Today sat Vik received a prize.", "Vik", "Satvik Rao"],
    ["Aarav and sat Vik got a prize.", "Vik", "Satvik Rao"],
    ["Today sat Vik never cried.", "Vik", "Satvik Rao"],
    ["Her friend sat Vik cried.", "Vik", "Satvik Rao"],
    ["Well done sat Vik.", "Vik", "Satvik Rao"],
    ["Please help sat Vik with tables.", "Vik", "Satvik Rao"],
    ["Zoya sits beside sat Vik in class.", "Vik", "Satvik Rao"],
    ["Today Jig met quickly finished.", "Jig", "Jigmet Dorje"],
    ["We thanked Jig met for the card.", "Jig", "Jigmet Dorje"],
    ["Zoya sits beside Jig met in class.", "Jig", "Jigmet Dorje"],
    ["Today Roh it sleeps well.", "Roh", "Rohit Sen"],
    ["Call Yan tomorrow.", "Yan", "Kalyan Rao"],
    ["In April and May Hesh improved.", "Hesh", "Mahesh Rao"],
    ["Till the 10th of May Hesh was ill.", "Hesh", "Mahesh Rao"],
    ["Since 1st May Uri comes on time.", "Uri", "Mayuri Patil"],
    ["On 5 May Ank sang.", "Ank", "Mayank Shah"],
    ["At the Zonal Meet Ali won.", "Ali", "Meetali Roy"],
    ["At the CBSE Meet Ali won.", "Ali", "Meetali Roy"],
    ["At the Regional Meet Ali won.", "Ali", "Meetali Roy"],
    ["On Flag Day Anand sang.", "Anand", "Dayanand Rao"],
    ["In Maths Day Anand improved.", "Anand", "Dayanand Rao"],
    ["In Music and Art Ika improved.", "Ika", "Artika Sen"],
    ["I taught Sid Art today.", "Sid", "Siddharth Rao"],
    ["Sid Art marks improved.", "Sid", "Siddharth Rao"],
    ["We gave Sam Art homework.", "Sam", "Samarth Jain"],
    ["She teaches Sid Art and Craft.", "Sid", "Siddharth Rao"],
    // The two together are the name, or one letter from it, and nothing shows the everyday word to be hers.
    ["This week call Yan spelt every word.", "Yan", "Kalyan Rao"],
    ["When call Yan and Zoya sang, we clapped.", "Yan", "Kalyan Rao"],
    ["Thank you call Yan for this.", "Yan", "Kalyan Rao"],
    ["Today call Yan came.", "Yan", "Kalyan Rao"],
    ["We call Yan spelt every word.", "Yan", "Kalyan Rao"],
    ["I saw that fell Ix always sings.", "Ix", "Felix Dias"],
    ["I saw that day Anand always sings.", "Anand", "Dayanand Rao"],
    ["Our bee Kash sat quietly.", "Kash", "Bikash Sen"],
    ["Our bee Kesh sat quietly.", "Kesh", "Bikash Sen"],
    ["He said hi Ra read well.", "Ra", "Heera Nair"],
    ["He said hi Mma read well.", "Mma", "Himmat Singh"],
    ["Today ran Ver in Class 8 sang.", "Ver", "Ranvir Singh"],
    ["Yesterday, Cha ran in Class 8 sang.", "Cha", "Charan Rao"],
    ["Ask Cha ran to read.", "Cha", "Charan Rao"],
    ["Then Che ran topped the class.", "Che", "Charan Rao"],
    ["We praised Che ran.", "Che", "Charan Rao"],
    ["Har is spelt every word.", "Har", "Haris Khan"],
    ["Har is hasn't come.", "Har", "Haris Khan"],
    ["I saw that mock Sha left.", "Sha", "Moksha Jain"],
    ["When met Ali in Class 8 sang, we clapped.", "Ali", "Mitali Roy"],
    ["Today met Ali quickly finished.", "Ali", "Mitali Roy"],
    ["Today call Yan at home.", "Yan", "Kalyan Rao"],
    ["Then Pin to always sings.", "Pin", "Pinto Dias"],
    ["Because at Arva never forgets.", "Arva", "Atharva Joshi"],
    ["Roh it then sang.", "Roh", "Rohit Sen"],
    ["We praised Prav in for his song.", "Prav", "Praveen Nair"],
    ["In Maths Back Ul improved.", "Ul", "Bakul Shah"],
    ["Roh it always sings.", "Roh", "Rohit Sen"],
    ["Roh it seems is ill.", "Roh", "Rohit Sen"],
    ["We told Jig met her marks.", "Jig", "Jigmet Dorje"],
    ["Give this to Gen gully.", "Gen", "Ganguly Sen"],
    ["Today Sak Hi topped the class.", "Sak", "Sakshi Jain"],
  ])("\"%s\" may be a word and a name or one name in two halves, so nothing is offered for \"%s\" (%s)", (box, word, child) => {
    expect(nameChange(box, word, child)).toBeNull();
  });

  it("is nothing rather than half a name: \"Subha-Zqxtr\" is never made \"Subhashree-Zqxtr\"", () => {
    expect(nameChange("Subha-Zqxtr sang.", "Subha", "Subhashree Mohanty")).toBeNull();
  });

  it("is nothing when the word is not there, or is the child's name already", () => {
    expect(nameChange("He reads well.", "Prabhbar", "Prajwal Gowda")).toBeNull();
    expect(nameChange("Prajwal reads well.", "Prajwal", "Prajwal Gowda")).toBeNull();
  });
});
