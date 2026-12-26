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
  "In Class VI-B Swavik leads.", "In UKG B Swavik leads.", "Aarav got B. Swavik got more.", "Aarav got an A. Swavik got more.", "Aarav moved from B to C. Swavik stayed.",
  // Somebody else's initial, in the next sentence.
  "Today we praised Swavik. S Kumar helped him.", "We clapped for Swavik. A. Kumar helped him.",
  // A word people are called too, where it is an event, a place or a subject.
  "In Tamil Swavik reads well.", "At the Gala Swavik sang.", "The Swimming Gala Swavik won was his first.", "In Skating Swavik won.", "In Clay Modelling Swavik shines.",
  "During Tamil Swavik was quiet.", "For Tamil Swavik needs help.", "I teach Swavik Tamil and Hindi.", "At Swimming Gala Swavik won.",
  // The end of a sentence about a grade, and a Section after a pre-primary Class.
  "Aarav scored A. Swavik got more.", "Aarav's grade is A. Swavik did well.", "Aarav improved to A. Swavik stayed.", "Aarav got O. Swavik got more.", "In NUR B Swavik leads.", "In PREP B Swavik leads.", "In Class V B Swavik leads.",
  // A child's own post, and a relative.
  "As class librarian Swavik keeps the books tidy.", "As coordinator Swavik did well.", "As Librarian Swavik did well.", "With his uncle Swavik went to the zoo.",
  "We miss Swavik in class.", "We saw Swavik miss the catch.",
  // A grade given to the child, and a grade or a Section that ends the sentence before (#1701).
  "I gave Swavik A in Maths.", "I gave Swavik B for his project.", "I gave Swavik A.", "I gave Swavik A. He smiled.", "Aarav's grade was A. Swavik did well.", "Aarav was given A. Swavik got more.",
  "Aarav is in A. Swavik is in B.", "Aarav got B. Swavik's marks improved too.",
  "I gave Swavik A in the unit test.", "I gave Swavik A for English.", "I gave Swavik B on his project.", "I gave Swavik A in Class 8 Maths.", "Aarav got B. Swavik's old notebook was lost.", "I gave Swavik A for his project in the exhibition.", "I gave Swavik A in Maths and B in Hindi.", "I gave Swavik A in Maths this term.", "I gave Swavik A in Maths because the work was neat.", "I gave Swavik A for his role in the play.", "I gave Swavik A for being first in the race.",
  "Aarav got B. Swavik's is A.", "Aarav got B. Swavik's handwriting needs work.", "Aarav got B. Swavik's mother is happy.", "Aarav got B. Swavik's father visited school.", "Aarav got B. Swavik 45.", "Aarav got B. Swavik as usual got A.",
  "I gave young Swavik A in Maths.", "I gave Swavik A+ in Maths.", "I gave Swavik A on Monday.", "I gave Swavik A+.", "Aarav is in B, Swavik is in A.",
  "In Std. 8 B Swavik leads.", "Today, 8 B Swavik led.", "Strengths: 8 B Swavik leads.", "He smiled. 8 B Swavik led.", "In Class VI-S Swavik leads.", "In UKG-S Swavik leads.",
  "Aarav got B. Swavik and Zoya got A.", "Aarav got B. Swavik in Section C got A.", "Aarav scored B. Swavik with more effort can improve.", "Aarav got B. Swavik, on the other hand, got A.", "Aarav was given B. Swavik and Zoya got A.", "Her grade is B. Swavik and Zoya got A.", "Aarav is in A. Swavik organised the fair.", "He got B. Swavik and Zoya got A.", "She got B. Swavik in Section C got A.",
  // A child's own post, a phrase about a grown-up before the child's sentence, and what a teacher was told.
  "Class Librarian Swavik led.", "Our class librarian Swavik keeps books.", "As the class librarian Swavik keeps books.", "Student Coordinator Swavik led.", "As health minister Swavik spoke well.", "For his teacher Swavik made a card.", "With uncle Swavik went to the zoo.",
  "Being Librarian Swavik kept the books tidy.", "As director Swavik led the class play.",
  "I told the teacher Swavik was ill.", "We told the class teacher Swavik was ill.", "He told his teacher Swavik was ill.", "Every teacher Swavik meets likes him.",
  "Thanks to his teacher Swavik improved.", "Because of his teacher Swavik improved.", "Under his coach Swavik improved.", "Thanks to his music teacher Swavik sings well.",
  "By his teacher Swavik was praised.", "Guided by his coach Swavik won the race.", "Taught by his uncle Swavik sings well.", "Along with his uncle Swavik planted a tree.", "In front of his teacher Swavik sang.", "With his coach Swavik organised games.", "Today with his uncle Swavik went to the zoo.", "With his uncle Swavik went to the zoo, and sang.", "We praised Aarav. With his uncle Swavik went to the zoo.", "As class librarian Swavik keeps the books tidy. Today, he smiled.", "Yesterday, thanks to his teacher Swavik improved.", "As Incharge Swavik did well.",
  "He has to coach Swavik.", "I was asked to coach Swavik.", "Will coach Swavik for the race.", "You coach Swavik well.", "I will coach Swavik well.",
  // The same five kinds in the wordings of the second review of #1765: a comma after "As", a school's meet, what follows a
  // "Swavik's marks improved", who is asked to coach, and "a teacher".
  "As Librarian Swavik did well in Hindi, Maths and Science.", "As class librarian Swavik keeps the books tidy, and he smiles.", "As class librarian Swavik helped Zoya, Aarav and Kabir.", "As class librarian Swavik helped parents, children and staff.", "As class librarian Swavik keeps order, always helps others.",
  "At School Meet Swavik won.", "At the Annual School Meet Swavik won.", "At the Inter School Meet Swavik won.", "At Inter House Meet Swavik won.", "At our School Meet Swavik won.", "During our School Meet Swavik ran.", "At Teacher Meet Swavik spoke.", "At Parent Meet Swavik sang.", "At Grandparent Meet Swavik sang.", "At Founder Meet Swavik sang.",
  "At my School Meet Swavik won.", "At his School Meet Swavik won.", "At her School Meet Swavik won.", "At their School Meet Swavik won.", "At this School Meet Swavik won.", "At last School Meet Swavik won.", "At a School Meet Swavik won.", "At that School Meet Swavik won.", "At every School Meet Swavik wins.", "At each School Meet Swavik sings.", "At our Science Meet Swavik won.",
  "Aarav got B. Swavik's marks improved because he worked.", "Aarav got B. Swavik's father asked about it.", "Aarav got B. Swavik's marks improved so he smiled.", "Aarav got B. Swavik's mother called after school.", "Aarav got B. Swavik's marks improved as he worked.", "Aarav got B. Swavik's mother helped all morning.", "Aarav got B. Swavik's mother asked why.",
  ...["twice", "every week", "each week", "both days", "next week", "tomorrow", "then", "there", "here", "during class", "without a word", "over the week", "up here", "still more"].map((when) => `Aarav got B. Swavik's mother helped ${when}.`),
  "We asked him to coach Swavik.", "We want her to coach Swavik.", "I told them to coach Swavik.", "The principal asked me to coach Swavik.", "He told us to nurse Swavik.", "We asked Zoya to coach Swavik.", "We want you to coach Swavik.", "Happy to coach Swavik.",
  "I stayed back to coach Swavik.", "I stayed late to coach Swavik.", "I forgot to coach Swavik.", "I learned to coach Swavik.", "I learnt to coach Swavik.", "I volunteered to coach Swavik.", "He refused to coach Swavik.", "Zoya stayed back to coach Swavik.", "We came early to coach Swavik.", "It is important to coach Swavik.", "It is easy to coach Swavik.", "It was hard to coach Swavik.", "It is difficult to coach Swavik.", "It is my turn to coach Swavik.", "I got a chance to coach Swavik.",
  "With a teacher Swavik reads well.", "Without a coach Swavik ran well.", "With an uncle Swavik went to the zoo.", "With no teacher Swavik read alone.", "With a music teacher Swavik sings well.", "I told a teacher Swavik was ill.",
  // Beside the sentences of #1780 about somebody else.
  "As Librarian Swavik was helpful to all.", "As Librarian Swavik was careful with books.", "As Librarian Swavik was busy with books.", "I stay back to coach Swavik.", "We held back to coach Swavik.", "It is very hard to coach Swavik.", "We worked hard to coach Swavik.", "We gave him a chance to coach Swavik.", "It is her turn to coach Swavik.", "He got his turn to coach Swavik.",
  "At the National School Meet Swavik won.", "At the State School Meet Swavik won.", "At National Meet Swavik won.", "At our Maths Meet Swavik won.",
  "Aarav got B. Swavik's notebook needed more care.", "Aarav got B. Swavik's marks dropped again.", "Aarav got B. Swavik's mother signed the form.", "Aarav got B. Swavik's father checked again.", "Aarav got B. Swavik's old friend visited today.", "Aarav got B. Swavik's drawing pleased us.", "Aarav got B. Swavik's project made us proud.", "Aarav got B. Swavik's project won.", "Aarav got B. Swavik's story touched the class.", "Aarav got B. Swavik's group visited the zoo.", "Aarav got B. Swavik's drawing included a map.", "Aarav got B. Swavik's confidence developed well.",
  // A town or a place by its own name.
  "In Mexico City Swavik won.", "At Phoenix Mall Swavik ran.", "We went to New York City. Swavik stayed.",
  // "Miss", "coach" and "nurse" as something that is done.
  "The children miss Swavik.", "His friends miss Swavik.", "Her classmates miss Swavik a lot.", "We coach Swavik after school.", "I will coach Swavik for the race.", "We need to coach Swavik.", "Please nurse Swavik back to health.",
  // Other Classes a Section stands after, and the streams of Class XI and XII.
  "In JKG B Swavik leads.", "In SKG B Swavik leads.", "In NURSERY B Swavik leads.", "In Nursery B Swavik leads.", "In XI MPC B Swavik leads.", "In XI Science B Swavik leads.", "In 11 Commerce B Swavik leads.", "In 8-S Swavik leads.", "In 8S Swavik leads.",
  "In Prep B Swavik leads.", "In XI BIPC B Swavik leads.", "In XI CEC B Swavik leads.", "In XI PCM B Swavik leads.", "In XI PCMB B Swavik leads.",
  // An event the list does not know, after "the".
  "At the Fashion Gala Swavik sang.", "At the Zonal Meet Swavik won.", "At the Junior Meet Swavik won.", "At the Senior Meet Swavik won.", "During the House Meet Swavik ran.", "At the Yoga Meet Swavik won.", "At the Parent Teacher Meet Swavik spoke.",
  // Tamil, the subject.
  "I taught Swavik Tamil today.", "Swavik Tamil marks improved.", "Swavik Tamil handwriting is neat.",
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
  ["Full marks for Rohaan.", "… for Rohaan."], ["Half marks for Rohaan.", "… for Rohaan."], ["Rohaan got a full score.", "Rohaan got … …."], ["Rohaan got cent percent.", "Rohaan got …."],
  ["Rohaan got an A in Maths.", "Rohaan got an … in Maths."], ["A+ for Rohaan.", "…+ for Rohaan."], ["B for Rohaan.", "… for Rohaan."], ["Rohaan moved from C to B.", "Rohaan moved from … to …."],
  ["Rohaan got B2 in Science.", "Rohaan got … in Science."], ["A Grade for Rohaan.", "… Grade for Rohaan."],
  ["A in Maths for Rohaan.", "… in Maths for Rohaan."], ["A for Rohaan.", "… for Rohaan."], ["Maths: A in the unit test for Rohaan.", "Maths: … in the unit test for Rohaan."],
  ["A again for Rohaan.", "… again for Rohaan."], ["A on the project, Rohaan.", "… on the project, Rohaan."], ["A was well earned, Rohaan.", "… was well earned, Rohaan."],
  ["Rohaan got two A's and a B.", "Rohaan got … … and … …."], ["Rohaan got three As and two Bs.", "Rohaan got … … and … …."],
  ["A went to Rohaan.", "… went to Rohaan."], ["A given to Rohaan.", "… given to Rohaan."], ["As in Maths for Rohaan.", "… in Maths for Rohaan."], ["As and Bs for Rohaan.", "… and … for Rohaan."],
  ["Rohaan got two Os.", "Rohaan got … …."],
  // A small letter, other words for a number, and a number in Roman letters.
  ["Rohaan got a c in Maths.", "Rohaan got … … in Maths."], ["Rohaan got b in Maths.", "Rohaan got … in Maths."], ["Rohaan got a in Maths.", "Rohaan got … in Maths."],
  ["Rohaan got a dozen right.", "Rohaan got … … right."], ["Rohaan got two dozens.", "Rohaan got … …."], ["Rohaan got centum.", "Rohaan got …."], ["Rohaan got XII marks.", "Rohaan got … marks."],
  ["Rohaan got XII out of XX.", "Rohaan got … out of …."],
  // A small "a" that is the grade (the review of #1692).
  ["Rohaan got an a in Maths.", "Rohaan got an … in Maths."], ["Rohaan got an a.", "Rohaan got an …."], ["Rohaan's grade is a.", "Rohaan's grade is …."], ["Rohaan got two a's.", "Rohaan got … …."],
  ["Rohaan got a plus in Maths.", "Rohaan got … plus in Maths."], ["Rohaan got a minus.", "Rohaan got … minus."], ["Rohaan got a+ in Maths.", "Rohaan got …+ in Maths."], ["Rohaan got a.", "Rohaan got …."],
  ["Rohaan's grade is a in Maths.", "Rohaan's grade is … in Maths."], ["Rohaan moved from b to a.", "Rohaan moved from … to …."], ["Rohaan got three b's and an o.", "Rohaan got … … and an …."],
  // A small "a" after other verbs, before "today" and "grade", and right after the name (#1701).
  ["Rohaan secured a in Maths.", "Rohaan secured … in Maths."], ["Rohaan received a in Maths.", "Rohaan received … in Maths."], ["Rohaan earned a in Maths.", "Rohaan earned … in Maths."],
  ["Rohaan improved to a in Maths.", "Rohaan improved to … in Maths."], ["Rohaan got a today.", "Rohaan got … today."], ["Rohaan secured a grade in Maths.", "Rohaan secured … grade in Maths."],
  ["Rohaan a in Maths, b in Hindi.", "Rohaan … in Maths, … in Hindi."], ["I gave Rohaan a for his project.", "I gave Rohaan … for his project."],
  ["Her grade is a plus.", "Her grade is … plus."], ["Rohaan's marks were a minus.", "Rohaan's marks were … minus."], ["Rohaan went from b to a plus in Maths.", "Rohaan went from … to … plus in Maths."], ["Rohaan improved to a plus.", "Rohaan improved to … plus."], ["Rohaan improved to a in the end.", "Rohaan improved to … in the end."], ["Rohaan came to a in Maths.", "Rohaan came to … in Maths."],
  ["Rohaan moved to a in Maths.", "Rohaan moved to … in Maths."], ["Rohaan rose to a in Maths.", "Rohaan rose to … in Maths."], ["Rohaan moved up to a in Maths.", "Rohaan moved up to … in Maths."],
  ["Rohaan got a or b in Maths.", "Rohaan got … or … in Maths."], ["Rohaan got a because he worked hard.", "Rohaan got … because he worked hard."], ["Rohaan got a overall.", "Rohaan got … overall."], ["Rohaan's grade is a now.", "Rohaan's grade is … now."], ["Rohaan got a while others got b.", "Rohaan got … while others got …."],
  ["Rohaan got a too.", "Rohaan got … too."], ["Rohaan sat for a while.", "Rohaan sat for … while."], ["It is a plus for Rohaan.", "It is … plus for Rohaan."],
  ["Rohaan went from c to a in Hindi.", "Rohaan went from … to … in Hindi."], ["Grade a for Rohaan.", "Grade … for Rohaan."],
  // A small "a" as a grade after other words (#1769).
  ["I gave Rohaan a plus.", "I gave Rohaan … plus."], ["I gave Rohaan Gupta a minus in Maths.", "I gave Rohaan Gupta … minus in Maths."],
  ["Rohaan was given a plus in Maths.", "Rohaan was given … plus in Maths."], ["Rohaan has a plus in Maths.", "Rohaan has … plus in Maths."],
  ["Rohaan passed with a plus.", "Rohaan passed with … plus."], ["Rohaan got a plus-minus grade.", "Rohaan got … plus-minus grade."], ["Rohaan's a plus in Maths made us proud.", "Rohaan's … plus in Maths made us proud."],
  ["Rohaan got a as well.", "Rohaan got … … well."], ["Rohaan has a as his grade.", "Rohaan has … … his grade."], ["Rohaan got a so he smiled.", "Rohaan got … so he smiled."],
  ["Rohaan got a last term.", "Rohaan got … last term."], ["I gave Rohaan a last time.", "I gave Rohaan … last time."], ["His grade was a last year.", "His grade was … last year."],
  ["Rohaan was given a next term as well.", "Rohaan was given … next term … well."], ["Rohaan got a twice.", "Rohaan got … twice."], ["Rohaan got a once more.", "Rohaan got … once more."],
  ["Rohaan got a three times.", "Rohaan got … … times."], ["Rohaan got a second time.", "Rohaan got … second time."], ["Rohaan got a every time.", "Rohaan got … every time."],
  ["Rohaan got a both times.", "Rohaan got … both times."], ["Rohaan got a each term.", "Rohaan got … each term."], ["Rohaan got a when he tried.", "Rohaan got … when he tried."],
  ["Rohaan got a after the retest.", "Rohaan got … after the retest."], ["Rohaan got a despite his fever.", "Rohaan got … despite his fever."], ["Rohaan got a he smiled.", "Rohaan got … he smiled."],
  ["Rohaan got straight a grades.", "Rohaan got straight … grades."], ["Rohaan is a straight a student.", "Rohaan is … straight … student."], ["Rohaan got all a grades.", "Rohaan got all … grades."],
  ["I gave Rohaan a grade in Maths.", "I gave Rohaan … grade in Maths."], ["A as well for Rohaan.", "… … well for Rohaan."],
  ["Rohaan managed a last Monday.", "Rohaan managed … last Monday."], ["His a last term made us proud.", "His … last term made us proud."], ["Rohaan got the a grade.", "Rohaan got the … grade."],
  ["Rohaan got his a back.", "Rohaan got his … back."], ["Rohaan's a made him happy.", "Rohaan's … made him happy."], ["Rohaan got a even though he was ill.", "Rohaan got … even though he was ill."],
  ["Rohaan got a easily.", "Rohaan got … easily."], ["Rohaan got a like his sister.", "Rohaan got … like his sister."], ["Rohaan got a instead of b.", "Rohaan got … instead of …."],
  ["Rohaan got a 3 times.", "Rohaan got … … times."], ["Rohaan got a thanks to his mother.", "Rohaan got … thanks to his mother."], ["Rohaan got a straight away.", "Rohaan got … straight away."],
  ["Rohaan is a plus student.", "Rohaan is … plus student."], ["Rohaan has a grade in Maths.", "Rohaan has … grade in Maths."],
  ["I gave Rohaan a both terms.", "I gave Rohaan … both terms."], ["Rohaan got a she smiled.", "Rohaan got … she smiled."], ["Rohaan got a they said.", "Rohaan got … they said."],
  ["Rohaan got a we are proud.", "Rohaan got … we are proud."], ["Rohaan got a his best so far.", "Rohaan got … his best so far."], ["Rohaan gets a if he tries.", "Rohaan gets … if he tries."],
  ["Rohaan gets a unless he is ill.", "Rohaan gets … unless he is ill."], ["Rohaan got a until last year.", "Rohaan got … until last year."],
  ["Rohaan got a till last year.", "Rohaan got … till last year."], ["Rohaan got a during the term.", "Rohaan got … during the term."], ["Rohaan got a without help.", "Rohaan got … without help."],
  ["Rohaan got a throughout.", "Rohaan got … throughout."], ["Rohaan got a already.", "Rohaan got … already."], ["Rohaan's a makes us proud.", "Rohaan's … makes us proud."],
  ["Rohaan got a thrice.", "Rohaan got … thrice."], ["Rohaan got a before the break.", "Rohaan got … before the break."], ["Rohaan got a all year.", "Rohaan got … all year."],
  ["Rohaan got a here.", "Rohaan got … here."], ["Rohaan got a there.", "Rohaan got … there."], ["Rohaan got a then.", "Rohaan got … then."],
  ["Rohaan got a only in Maths.", "Rohaan got … only in Maths."], ["Rohaan got a finally.", "Rohaan got … finally."], ["Rohaan got a most of the time.", "Rohaan got … most of the time."],
  ["Rohaan got a first time round.", "Rohaan got … first time round."], ["Rohaan got a third time.", "Rohaan got … third time."], ["Rohaan got a fourth time.", "Rohaan got … fourth time."], ["Rohaan got a last month.", "Rohaan got … last month."],
  ["Rohaan got a last week.", "Rohaan got … last week."], ["Rohaan got a last night.", "Rohaan got … last night."], ["Rohaan got a last semester.", "Rohaan got … last semester."],
  ["Rohaan was given a twice.", "Rohaan was given … twice."], ["I gave Rohaan Gupta a twice.", "I gave Rohaan Gupta … twice."], ["Rohaan's grade was a twice.", "Rohaan's grade was … twice."],
  ["Rohaan rose to a before the break.", "Rohaan rose to … before the break."], ["Rohaan got a not b.", "Rohaan got … not …."],
  ["Rohaan gets a now-a-days.", "Rohaan gets … now-…-days."], ["Rohaan got a to-day.", "Rohaan got … to-day."], ["Rohaan got a in-spite of his fever.", "Rohaan got … in-spite of his fever."],
  ["Rohaan got a her teacher is proud.", "Rohaan got … her teacher is proud."], ["Rohaan got a it was well earned.", "Rohaan got … it was well earned."],
  ["Rohaan got a my best pupil.", "Rohaan got … my best pupil."], ["Rohaan got a our class cheered.", "Rohaan got … our class cheered."], ["Rohaan got a their first.", "Rohaan got … their first."],
  ["Rohaan is a straight-a-student.", "Rohaan is … straight-…-student."], ["Rohaan got straight-a-grades.", "Rohaan got straight-…-grades."], ["Rohaan is an all-a-student.", "Rohaan is an all-…-student."], ["Rohaan is now-a-plus.", "Rohaan is now-…-plus."], ["Rohaan had a straight-a-day.", "Rohaan had … straight-…-day."],
  ["Rohaan and his friend got their a stars.", "Rohaan and his friend got their … stars."], ["Rohaan got my a star.", "Rohaan got my … star."], ["Rohaan got our a grade.", "Rohaan got our … grade."],
  ["Rohaan got a I am proud.", "Rohaan got … I am proud."], ["Rohaan got a you see.", "Rohaan got … you see."], ["Rohaan's friend got her a back.", "Rohaan's friend got her … back."],
  // Every letter by itself goes, whatever the words around it (#1805), so an "a" that is no grade goes with the grades.
  ["Rohaan obtained a twice.", "Rohaan obtained … twice."], ["Rohaan scores a twice.", "Rohaan scores … twice."], ["Rohaan passed with a grade.", "Rohaan passed with … grade."],
  ["Rohaan's grade is always a plus.", "Rohaan's grade is always … plus."], ["Rohaan's grade has been a plus.", "Rohaan's grade has been … plus."], ["Rohaan was graded as a plus.", "Rohaan was graded … … plus."],
  ["Rohaan was a minus.", "Rohaan was … minus."], ["Rohaan got a last session.", "Rohaan got … last session."], ["Rohaan got a last exams.", "Rohaan got … last exams."],
  ["Rohaan got a last unit test.", "Rohaan got … last unit test."], ["Rohaan got a first term and b second term.", "Rohaan got … first term and … second term."], ["A last term for Rohaan.", "… last term for Rohaan."],
  ["A twice for Rohaan.", "… twice for Rohaan."], ["I gave Rohaan a while others got b.", "I gave Rohaan … while others got …."],
  ["Rohaan went from b-to-a-plus.", "Rohaan went from …-to-…-plus."], ["Rohaan went from e-to-d.", "Rohaan went from …-to-…."], ["Rohaan went from d-to-e.", "Rohaan went from …-to-…."], ["Rohaan got g in Art.", "Rohaan got … in Art."], ["Rohaan got s's and o's.", "Rohaan got … and …."],
  ["Rohaan got As this term.", "Rohaan got … this term."], ["Rohaan’s A’s and b’s came.", "Rohaan’s … and … came."], ["Rohaan got ए in Maths.", "Rohaan got … in Maths."], ["Rohaan and i read rules.", "Rohaan and i read rules."],
  // "As", small plurals, the Hindi names of the letters, and a part of a mark (#1862).
  ["As again for Rohaan.", "… again for Rohaan."], ["As this term for Rohaan.", "… this term for Rohaan."], ["Rohaan got two bs in Maths.", "Rohaan got … … in Maths."], ["Rohaan got as and bs.", "Rohaan got … and …."],
  ["Rohaan got बी in Maths.", "Rohaan got … in Maths."], ["Rohaan got सी.", "Rohaan got …."], ["Rohaan got एफ and डी.", "Rohaan got … and …."],
  ["Rohaan got half a mark in the test.", "Rohaan got … … mark in the test."], ["Rohaan got a quarter mark.", "Rohaan got … …."], ["Rohaan got half of the marks.", "Rohaan got … of the marks."], ["Rohaan got three quarters.", "Rohaan got … …."], ["Rohaan got full in Maths.", "Rohaan got … in Maths."], ["Quarter marks for Rohaan.", "… for Rohaan."],
  ["Rohaan got जी, एच and एस.", "Rohaan got …, … and …."], ["Rohaan got two halves of a mark.", "Rohaan got … … of … mark."], ["Rohaan got two thirds of the marks.", "Rohaan got … … of the marks."], ["Rohaan came third in Class 3.", "Rohaan came third in Class …."],
  ["As Rohaan said, it rained.", "… Rohaan said, it rained."], ["As for Rohaan, he sang.", "… for Rohaan, he sang."],
  // F in Hindi with its dot under it, in both ways of writing that, and a Hindi letter with an "'s".
  ["Rohaan got \u090f\u092b\u093c in Maths.", "Rohaan got … in Maths."], ["Rohaan got \u090f\u095e.", "Rohaan got …."], ["Rohaan got two बी's.", "Rohaan got … …."], ["Rohaan got एफ’s and ए's.", "Rohaan got … and …."],
  ["Rohaan got two es and three ds.", "Rohaan got … … and … …."], ["Rohaan got es in Hindi.", "Rohaan got … in Hindi."],
  // In single quotation marks as well, which look like the apostrophe a word can hold.
  ["Rohaan got an 'A' in Maths.", "Rohaan got an '…' in Maths."], ["Rohaan got ‘a’ in Maths.", "Rohaan got ‘…’ in Maths."], ["Rohaan got 'As' and ‘Bs’.", "Rohaan got '…' and ‘…’."], ["Rohaan got the 'A's.", "Rohaan got the '…."],
  ["Rohaan got 'thirty' in Maths.", "Rohaan got '…' in Maths."], ["Rohaan got ‘thirty-six’.", "Rohaan got ‘…’."], ["Rohaan got 'full marks' today.", "Rohaan got '…' today."], ["Rohaan got ‘XII marks’.", "Rohaan got ‘… marks’."],
  ["The parents' visit cheered Rohaan.", "The parents' visit cheered Rohaan."], ["Rohaan said ‘thank you’ and 'I' smiled.", "Rohaan said ‘thank you’ and 'I' smiled."],
  ["As, Bs and a C for Rohaan.", "…, … and … … for Rohaan."], ["Rohaan's grades: As.", "Rohaan's grades: …."], ["Rohaan's grades: As, mostly.", "Rohaan's grades: …, mostly."],
  ["It is also a plus for Rohaan.", "It is also … plus for Rohaan."], ["It is really a plus for Rohaan.", "It is really … plus for Rohaan."], ["Rohaan works hard now-a-days.", "Rohaan works hard now-…-days."], ["Now-a-days Rohaan reads more.", "Now-…-days Rohaan reads more."], ["His help is always a plus, Rohaan.", "His help is always … plus, Rohaan."],
  ["Rohaan wants to be a IT teacher.", "Rohaan wants to be … IT teacher."], ["Rohaan got a so-so result.", "Rohaan got … so-so result."],
  ["Rohaan had a first time on stage.", "Rohaan had … first time on stage."], ["Rohaan has a last wish.", "Rohaan has … last wish."], ["Rohaan is a all rounder.", "Rohaan is … all rounder."],
  ["She has a before school club.", "She has … before school club."], ["Rohaan had a last birthday with us.", "Rohaan had … last birthday with us."],
  ["Rohaan has a plus point, he listens.", "Rohaan has … plus point, he listens."], ["It's a plus that Rohaan reads.", "It's … plus that Rohaan reads."],
  ["His help was a plus for the team.", "His help was … plus for the team."], ["Rohaan got a last chance.", "Rohaan got … last chance."],
  ["I gave Rohaan a last chance.", "I gave Rohaan … last chance."], ["Rohaan got a second chance.", "Rohaan got … second chance."],
  ["I gave Rohaan a while to think.", "I gave Rohaan … while to think."], ["That is all a teacher can ask of Rohaan.", "That is all … teacher can ask of Rohaan."],
  ["I gave Rohaan a book.", "I gave Rohaan … book."], ["I gave her a card.", "I gave her … card."], ["Rohaan made a to-do list.", "Rohaan made … to-do list."],
  ["Rohaan had a so-so day.", "Rohaan had … so-so day."], ["Rohaan was given a part in the play.", "Rohaan was given … part in the play."],
  ["Rohaan of Class XII got a star for neat work.", "Rohaan of Class XII got … star for neat work."], ["Rohaan did e-learning, e.g. on Monday.", "Rohaan did …-learning, ….…. on Monday."], ["Rohaan got a book. I mark his work.", "Rohaan got … book. I mark his work."],
  ["A quiet child, like Rohaan.", "… quiet child, like Rohaan."], ["A kind, helpful child like Rohaan.", "… kind, helpful child like Rohaan."],
  ["Rohaan's result is a surprise, and he got a star.", "Rohaan's result is … surprise, and he got … star."], ["Rohaan got a \"well done\" from me.", "Rohaan got … \"well done\" from me."],
  ["Rohaan went from c to a better mark.", "Rohaan went from … to … better mark."], ["Rohaan came to a in the end.", "Rohaan came to … in the end."],
  // No mark and no letter by itself, so nothing goes.
  ["I sat with Rohaan.", "I sat with Rohaan."], ["Rohaan and I read Attendance rules.", "Rohaan and I read Attendance rules."],
];

/** Children whose names sound like a number, all in one Section. */
const LIKE_NUMBERS = ["Neel Joshi", "Kirti Shah", "Shivan Das", "Naina Roy", "Ayat Khan", "Tanvi Iyer", "Rohan Gupta"];

/** Names of many parts of India and a few beyond, some of them words as well (Bharat, Meet, Happy, More). */
const OTHER_NAMES = (
  "Raj Rahul Aarav Priya Anita Bharat Meet Happy Lovely Karma Kashmir Santa Nil Dash Dev Om Ved Jai Ajay Vijay Amit Sumit Rohit Mohit Asha Usha Lata Rekha Sunny Lucky Honey Prince Joy Ruby Rose Jayanti Utsav " +
  "Ahmed Mohammed Javed Naved Khaled Syed Imran Irfan Zoya Fatima Farhan Gurpreet Harleen Manjeet Simran Jaspreet Fateh Lalrinpuii Zoramthanga Tsering Tshering Tashi Lepcha Longkumer Ningombam Basumatary Soren Murmu " +
  "Thomas George Jacob Mathew Joseph Mary Anna Fernandes Pinto Iyer Nair Menon Pillai Reddy Rao Gowda Hegde Patel Shah Mehta Joshi Desai More Patil Pawar Jadhav Sharma Gupta Agarwal Singh Kaur Gill Yadav Mishra Pandey Tiwari " +
  "Das Dutta Ghosh Bose Sen Roy Banerjee Ganguly Biswas Mahato Borah Gogoi Saikia Khan Sheikh Ansari Qureshi Siddiqui Tara Chand Than " +
  "Gala Tamil Paidipally Kompally Keishing Hangsing Khating"
).split(" ");

describe("everyday sentences around a misheard name", () => {
  it("a word that is no name, beside \"Swavik\", never holds the offer of Souvik back, and nothing else in the box changes", () => {
    const wrong = BEFORE_A_NAME.filter((box) => {
      const change = nameChange(box, "Swavik", "Souvik Das");
      return !change || putName(box, change) !== box.replace(/Swavik/g, "Souvik");
    });
    expect(wrong).toEqual([]);
  });

  it("every mark and every letter by itself but \"I\" is taken out, said before the name or after it, and nothing else", () => {
    expect(WITH_A_MARK.map(([said]) => [said, withoutMarks(said)])).toEqual(WITH_A_MARK);
  });

  it("a grade is taken out also after a name of three words", () => {
    expect(withoutMarks("I gave Lal Rin Pui a twice.")).toBe("I gave Lal Rin Pui … twice.");
  });

  it.each(["Today Ram es sang.", "Rohaan and Dev es sang."])("a small \"es\" after a name can be the end of it (Ramesh, Devesh), and stays: \"%s\"", (said) => {
    expect(withoutMarks(said)).toBe(said);
  });

  it.each([
    ["Rohaan got bs in Hindi, es in Maths.", "Rohaan got … in Hindi, … in Maths."], ["For Rohaan, es in Hindi.", "For Rohaan, … in Hindi."], ["Rohaan got bs in Hindi es in Maths.", "Rohaan got … in Hindi … in Maths."],
    ["Rohaan's es made us proud.", "Rohaan's … made us proud."], ["In EVS es for Rohaan.", "In EVS … for Rohaan."], ["Es in Hindi and es in Maths for Rohaan.", "… in Hindi and … in Maths for Rohaan."], ["Rohaan ko es mile.", "Rohaan ko … mile."],
  ])("a small \"es\" that no name can end in is two grades E, and goes: \"%s\"", (said, sent) => {
    expect(withoutMarks(said)).toBe(sent);
  });

  it.each([..."abcdefghos"])("the plural of the grade \"%s\" goes, small or with a capital", (letter) => {
    for (const grades of [`${letter}s`, `${letter.toUpperCase()}s`, `${letter}'s`]) expect(withoutMarks(`Rohaan got two ${grades} in Maths.`)).toBe("Rohaan got … … in Maths.");
  });

  it("a number is never asked about as a child's name, also with a Neel, a Kirti and a Shivan in the Section", () => {
    for (const [said] of WITH_A_MARK) expect([said, doubtfulNames(said, LIKE_NUMBERS)?.words ?? []]).toEqual([said, said.includes("Rohaan") ? ["Rohaan"] : []]);
  });

  it.each([
    // An initial, A too, also after "got" and after a subject in capitals.
    "A. Kumar sang.", "Raj A. Kumar sang.", "Raj A Kumar sang.", "Kumar A sang.", "Kumar A. Rao sang.", "Kumar A Rao sang.", "We met A. Kumar.", "We got S Kumar to help.", "We got B Kumar to help.", "We got S. Kumar to help.", "In EVS S Kumar did well.",
    "We got a letter from S Kumar.", "This is from K. Kumar.", "His helper is B. Kumar.", "V S Kumar sang.", "Today X B Kumar sang.", "Kumar.S sang.", "In Bharat Kumar's class he sang.", "In Kashmir Kumar's class he sang.",
    // A thing named after a person.
    "She won the Raj Kumar trophy.", "He got the Raj Kumar Memorial Cup.", "We sat in the Raj Kumar hall.",
    // A grown-up, by the post or the way of speaking to them.
    "Our Director Kumar gave the prizes.", "our director Kumar gave the prizes.", "Principal Kumar came.", "Chief Guest Kumar spoke.", "Coach Kumar trained them.", "Mr Kumar came.", "Mr. Kumar came.", "Dr. Kumar came.", "Mrs Kumar called.",
    "Kumar Sir taught him.", "Kumar sir taught him.", "Kumar Madam taught him.", "Kumar Ma'am taught him.", "Kumar Uncle drove him.", "Kumar ma’am taught him.",
    // Surnames that end like an English word.
    "Kumar Luiting sang.", "Kumar Paidipally sang.", "Kompally Kumar sang.",
    // A grown-up again, with more words before the post or none (#1701).
    "our vice principal Kumar came.", "the class teacher Kumar came.", "Class Teacher Kumar came.", "Student Counsellor Kumar came.", "His teacher Kumar said so.", "his uncle Kumar came.", "He came with his uncle Kumar.", "Today uncle Kumar drove him.",
    "his music teacher Kumar said so.", "After our director Kumar spoke, he sang.", "As our director Kumar spoke, he slept.", "As Director Kumar spoke, he slept.", "As Inspector Kumar came, all stood.", "The teacher Kumar was ill.", "I told the teacher Kumar about it.", "With his uncle Kumar he went home.",
    "Miss Kumar came.", "our miss Kumar came.", "With our teacher Kumar came two guests.", "He came with his uncle Kumar drove him.", "With his uncle Kumar came his aunt.", "With our teacher Kumar went two guests.", "He came with his old uncle Kumar drove him.", "With his uncle Kumar, sang a song.", "Zoya and teacher Kumar sang.", "Aarav got B. Kumar to help him.",
    // An initial after a name that something was given to, a child called Meet, and a post in capitals after "As".
    "We gave Kumar S. a prize.", "We awarded Kumar S. the cup.", "We gave Kumar S for the team.", "We gave Kumar B. a prize.", "We gave Kumar B. the cup.",
    "The winner Meet Kumar sang.", "The Captain Meet Kumar led.", "At the party Meet Kumar sang.", "At the Party Meet Kumar sang.", "The winner Gala Kumar sang.",
    "As Chief Minister Kumar arrived, we stood.", "As Education Minister Kumar spoke, all listened.", "As Vice Chairman Kumar spoke, all listened.", "As Chief Coordinator Kumar arrived, we stood.", "As Minister Kumar spoke, all listened.",
    // Got or found with an initial, which is no grade: "Aarav got B. Swavik got more" goes on with a new sentence.
    "We got B. Kumar to help.", "The school got B. Kumar to speak.", "The school got B. Kumar and S. Rao to speak.", "We got B. Kumar up on stage.", "He got B. Kumar's seat.", "He was given B. Kumar's seat.", "He is in B. Kumar's class.", "He is in B. Kumar's class now.",
    "We got B. Kumar here today.", "In Science B Kumar did well.", "In Class VI S Kumar helped him.", "In Class 6 S Kumar helped him.", "He got 8. B. Kumar helped him.", "In Nursery S Kumar helped him.", "In MPC K. Kumar teaches Maths.", "We gave Kumar A a book.", "We gave Kumar B informal lessons.", "We saw Kumar B in the hall.", "We got B. Kumar spoke well.", "He came in S. Kumar drove him.", "He sat in B Kumar sang.", "He believes in B. Kumar. Called him twice.", "The school got K. Kumar spoke first.", "The school got B. Kumar.", "The school got B Kumar to speak.", "He scored 8. Science B Kumar taught him.", "In XI Science S Kumar came.", "In 8 days Science B Kumar came.", "Our class coordinator Kumar came.", "As such, teacher Kumar spoke first.", "I gave Raj A. Kumar's book.", "Kumar Tamil sang.",
    // A member of staff, by what they said, and by a post after "to" or "and" (the review of #1765).
    "As Coordinator Kumar said, the trip is on Friday.", "As Coordinator Kumar informed us, he was absent.", "As Coordinator Kumar spoke, he slept.", "Being Coordinator Kumar was busy.", "Being Incharge Kumar was busy.",
    "As Librarian Kumar said, books are due.", "As Incharge Kumar asked, he stayed.", "As class teacher Kumar said, he is shy.", "As coach Kumar says, he runs well.",
    "As Librarian Kumar said books are due.", "As class librarian Kumar was away, he waited.",
    "He went to coach Kumar for help.", "We spoke to coach Kumar.", "He went to nurse Kumar with a cut.", "He was ill and nurse Kumar helped him.", "He ran well and coach Kumar praised him.",
    "He was rude to coach Kumar.", "He gave the ball to coach Kumar.", "Thank you coach Kumar for helping.", "Will coach Kumar come today?", "We thanked Zoya and nurse Kumar.", "Zoya sang, and with her uncle Kumar went home.", "Another teacher Kumar helped him.", "Today miss Kumar came.", "Today with his uncle Kumar he went home.",
    "Aarav, with his uncle Kumar went home.", "Aarav, guided by his coach Kumar won.",
    // And the grown-ups and the child called Meet beside those wordings (the second review of #1765).
    "As class librarian Kumar was away, Aarav waited.",
    ...["he", "she", "they", "we", "I quietly", "you", "it", "children", "students", "parents", "class", "nobody", "everybody", "all", "everyone", "the class", "his class", "her class", "our class", "my class", "their class"].map((who) => `As class librarian Kumar was away, ${who} waited.`),
    "We took him to nurse Kumar.", "We sent her to nurse Kumar.", "He went back to coach Kumar.", "He gave the ball back to coach Kumar.", "He ran early to nurse Kumar.", "He told it to coach Kumar.", "We sent Zoya to nurse Kumar.",
    "He sat with a teacher Kumar.", "He came with a teacher Kumar helped him.", "With a teacher Kumar came two guests.",
    "At school Meet Kumar did well.", "At our school Meet Kumar did well.", "At Maths Meet Kumar did well.", "At his House Meet Kumar won.", "At Junior Meet Kumar won.", "At last Senior Meet Kumar won.", "In our School Meet Kumar is the tallest.", "In this School Meet Kumar is loved.", "The star of our School Meet Kumar sang.", "At Modern School Meet Kumar is loved.",
    // The same people where the sentence can be read both ways, so nobody is offered (#1780).
    "As Librarian Kumar was absent, no books were issued.", "As class librarian Kumar was away, Zoya and Aarav waited.", "As Librarian Kumar was on leave, the library stayed shut.", "As Librarian Kumar is ill, there is no reading hour.", "No books were issued as Librarian Kumar was absent.", "As class librarian Kumar was busy, Zoya, Aarav and Kabir waited.", "As Librarian Kumar came, there was silence.",
    "I went back to nurse Kumar.", "We came back to coach Kumar.", "I ran back to nurse Kumar.", "He listened hard to coach Kumar.", "He listens hard to coach Kumar.", "He gave his turn to coach Kumar.", "She gave her time to coach Kumar.", "Zoya left her chance to coach Kumar.",
    "At National School Meet Kumar is loved.", "At State School Meet Kumar is loved.", "At District School Meet Kumar sang.", "During our Maths Meet Kumar slept.", "During our Science Meet Kumar slept.", "Before our Hindi Meet Kumar sang.",
    "He got B. Kumar's notebook signed when he came.", "He got B. Kumar's old bag repaired twice.", "He was given B. Kumar's notebook signed when he came.", "He was given B. Kumar's old bag repaired twice.", "He got B. Kumar's diary checked again.", "He got B. Kumar's shirt washed and ironed.", "She got B. Kumar's essay corrected by the teacher.", "He got B. Kumar's form signed the next day.", "He got B. Kumar's work done there.", "He got B. Kumar's bag sent home today.",
    // Something of somebody else's, or somebody else as a partner, with more words after it.
    "He was given B. Kumar's old seat.", "He was given B. Kumar's seat today.", "He was given B. Kumar's seat because he was late.", "He got B. Kumar's old seat today.", "She got B. Kumar's notebook by mistake.", "The school got B. Kumar's old seat.", "He got B. Kumar's used books.", "He got B. Kumar's chess set.", "He got B. Kumar's old coloured pencils.", "He got B. Kumar's coloured and ruled notebook.", "He was given B. Kumar's seat and he was happy.",
    "He was given B. Kumar's role as Raj was ill.", "He was given B. Kumar's role once Raj left.", "He got B. Kumar's bag with sketches.",
    "Aarav was given B. Kumar as a partner.", "He got B. Kumar as his partner.", "He got B. Kumar in his team.", "He got B. Kumar and S. Rao in his team.", "He got B. Kumar as he was late.", "He got B. Kumar in the hall to read.", "He got B. Kumar to say he was ill.", "He got B. Kumar and was happy.",
    // An initial after the name, where no subject or test follows the letter.
    "We gave Kumar B for the team.", "I gave Kumar D on Friday his book.", "We gave Kumar B in Class 8 a book.", "We gave Kumar B on the stage a prize.", "We gave Kumar B for two days.", "We gave Kumar B in Class 8 extra work.",
    // A child called Meet, after a word that is a kind of meet as well.
    "The junior Meet Kumar won the race.", "The Junior Meet Kumar won.", "The senior Meet Kumar led.", "The house Meet Kumar led.", "This prize is for the junior Meet Kumar.", "The School Meet Kumar attends is far.", "In Maths Meet Kumar did well.", "His father Meet Kumar came.", "In our house Meet Kumar is the tallest.",
    // A word people are called too, after a post.
    "The Captain Bharat Kumar led.", "We gave the book to B. Kumar.",
    // Given, moved or sent back to somebody, which is no grade (the review of #1692).
    "The prize went to B. Kumar.", "He moved to B. Kumar's bench.", "The duty went back to D. Kumar.", "The cup went to A. Kumar.", "He went up to B. Kumar.", "The duty fell to B. Kumar.", "The cup went from S. Kumar to B. Kumar.", "The cup went from Raj to B. Kumar.",
  ])("\"%s\" is about somebody else, so no \"Kunal\" is offered for its \"Kumar\"", (box) => {
    expect(nameChange(box, "Kumar", "Kunal Verma")).toBeNull();
  });

  it("a misheard name that is an everyday word as written is asked about when a child's name is very near it, and only then", () => {
    expect(doubtfulNames("Today Monsoon helped his friend.", ["Mansoor Ali", "Aarav Test"])?.words).toEqual(["Monsoon"]);
    expect(doubtfulNames("Monsoon helped his friend.", ["Mansoor Ali", "Aarav Test"])?.words).toEqual(["Monsoon"]);
    expect(doubtfulNames("Today City sang.", ["Sita Rao", "Aarav Test"])?.words).toEqual(["City"]);
    expect(doubtfulNames("Today Monsoon began.", ["Souvik Das", "Mohini Rao"])).toBeNull();
    expect(doubtfulNames("On Founders Day he sang.", ["Gounder Selvam", "Aarav Test"])).toBeNull();
    // Of five letters or fewer too many are near a name.
    expect(doubtfulNames("At the Party he sang.", ["Parth Shah", "Aarav Test"])).toBeNull();
    expect(putName("Today Monsoon helped his friend.", nameChange("Today Monsoon helped his friend.", "Monsoon", "Mansoor Ali")!)).toBe("Today Mansoor helped his friend.");
  });

  it("the season stays the season: \"Monsoon\" is changed to Mansoor only where it stands once, and not after \"the\"", () => {
    for (const box of ["He read an essay on the Monsoon. Today Monsoon helped his friend.", "Monsoon came. Today Monsoon helped his friend.", "He read an essay on the Monsoon.", "He sang in the Monsoon show.", "In Monsoon he falls ill."])
      expect([box, nameChange(box, "Monsoon", "Mansoor Ali")]).toEqual([box, null]);
    const box = "He believed in that. Monsoon helped his friend.";
    expect(putName(box, nameChange(box, "Monsoon", "Mansoor Ali")!)).toBe("He believed in that. Mansoor helped his friend.");
  });

  it("somebody else's name beside \"Kumar\" always holds the offer of Kunal back, wherever the two stand", () => {
    const frames = ["% Kumar sang.", "Today % Kumar sang.", "On Annual Day % Kumar sang.", "Strengths: % Kumar sings.", "Note:\n% Kumar sang.", "Watching %-Kumar sing.", "Kumar % sang.", "We saw Kumar % sing."];
    const offered = OTHER_NAMES.flatMap((name) => frames.map((f) => f.replace("%", name))).filter((box) => nameChange(box, "Kumar", "Kunal Verma"));
    expect(offered).toEqual([]);
  });
});
