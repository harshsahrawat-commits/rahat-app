/**
 * Whether an everyday word right beside a misheard name is a word of the teacher's own or a piece of the name: "Sat" in
 * "Today Sat Wik sang" is half of Satvik, and "met" in "We met Ali" is hers, with a Mitali meant. ./doubtful-names.ts
 * asks only where the two together are nearer to the child's name than the heard word alone, so a wrong answer here
 * would leave half of a name standing ("Today Sat Satvik sang") or take a word out of her sentence ("Today Haris
 * absent"). Where the sentence does not settle it the answer is "unsure", and nothing is offered (the review of #1692,
 * 22 December 2026).
 *
 * Pure: words in, one of three answers out.
 */

export type Piece = "name" | "word" | "unsure";

const set = (words: string) => new Set(words.split(" "));

/** No teacher's word stands between a greeting and a name but these: "Today hi Tesh sang" is Hitesh. */
const GREETING = /^(?:hi|hey)$/;
const SAID = /^(?:say|says|said|saying)$/;
/** Days, after which a "Day" is no event's: "On Monday Day Anand sang", "Today Day Anand sang", "On Sports Day Day Anand sang". */
const DAYS = set("day today yesterday tomorrow monday tuesday wednesday thursday friday saturday sunday");
/** Words that may be a thing with a capital, and not half of a name: "On 5th May", "At the Zonal Meet", "I taught Sid Art". */
const THINGS = set("may march april june july august day meet art");
/** Subjects, said right after a child's name: "I taught Sid Art today", with a Siddharth meant. */
const SUBJECTS = set("art craft music dance drama yoga karate judo chess maths math science hindi english urdu marathi history civics biology computer computers lab library games gym");
/** What makes the next word an event's: "On Sports Day", "At the Swimming Gala", "At the Annual Sports Meet". */
export const EVENTS = set(
  "sports annual republic independence environment yoga science children childrens teacher teachers founder founders mother mothers father fathers parent parents women grandparent grandparents " +
    "constitution farewell graduation literacy earth water colour color green red yellow blue white orange pink fancy book pet picnic result results field activity cultural culture heritage tree " +
    "plantation kite market career library maths mathematics hindi sanskrit road safety health hygiene army navy national international investiture orientation foundation school friendship " +
    "swimming swim athletic athletics music dance winter summer spring christmas diwali",
);
/** After one of these a capital says little: "In Art Ika won", "Last May Uri joined". */
const BEFORE_A_THING = set("in on at during for after before since until till from through the a an our his her their my your this that every each last next early late mid");
/** Verbs that stand before another verb, and before the name in a question: "Pris has improved", "Has Rmeet improved?". */
const AUXILIARY = "is are was were has have had do does did will would can could may might should must";
/** Words that lead into a name at the start of a sentence: "As Meeta said", "She Laa sang". */
const LEADS = set(
  AUXILIARY +
    " a about after all also although and any as at because before but by during for from her his how if in its like my near no nor not of on or our over since so some than that the their then there these this " +
    "those to under until up us when where whether which while who why with without your i he she we they you it",
);
/** Of these, the ones a verb can follow all the same: "As Meeta said, it rained", with an Asmeeta meant. */
const JOINS = set(AUXILIARY + " as if so and but when where while that than then like since because before after");
/** Words with a capital inside a sentence only when they were heard as a name; any other may be an event, a month or a subject there. */
const NEVER_CAPITAL = new Set([...LEADS, ...set("sat sit hi hey am be met saw got gets let lets set led tell told gave took sent warn greet tried shall trust come came call see go run put say ask add give take")]);
NEVER_CAPITAL.delete("may");
/** What somebody did or does: after one of these words, what stands before it is a person ("Har meet sang", "Sat Vik reads well"). */
export const DOES = set(
  "said sang danced ran spoke went won led came helped played drew wrote recited performed scored fell cried laughed smiled forgot finished completed improved missed brought took gave got made asked " +
    "answered participated joined shared submitted behaved tried worked learnt learned studied listened slept walked jumped sings dances runs speaks reads writes plays helps needs likes loves wants " +
    "works tries asks answers listens draws paints comes goes gets keeps leads shines sits stands talks studies shares behaves enjoys improves " +
    "kept found felt knew knows threw caught hid hurt wore told taught sold ate eats drank drinks swam rode grew fought became began broke understood understands remembers forgets follows " +
    "stood brings carries looks seems feels respects deserves lost beat hit cut tore chose built held paid thought bowed called",
);
/** What a teacher asks for with a name after it: "Call Yan tomorrow", "Please help Zoya". */
export const ASKS = set("call ask help wish thank remind phone watch trust bring send carry praise");
/** With these somebody does something to a person: "Today met Ali at the gate", and not "Today ran Vir at the gate". */
const WITH_A_PERSON = new Set([...ASKS, ...set("met saw told asked taught heard helped called sent knew missed watched thanked praised")]);
const VERBS = new Set([...set(AUXILIARY), ...DOES]);
/** Done by a child, and by no "ed" at the end: "Sat Vik left early", "Har is spelt every word". */
const PAST = set(
  "left read put met saw sat set let told sent heard rose drove spelt spent spoilt split spread lent bent dealt fed fled flew froze hung laid lay lit meant rang shook shone shot shut sank slid stole stuck struck " +
    "swept swung woke wept blew bled burst dug dreamt knelt leant quit slept spilt withdrew bought tied lied used bowls bats swims rides eats drinks sees says takes gives makes sleeps practises practices obeys finishes completes",
);
/** What a remark says a child does, in the present: "Tree Bhuvan participates well", with a Tribhuvan meant. */
const PRESENT = set(
  "participates cooperates concentrates demonstrates contributes communicates appreciates completes solves behaves excels performs respects remembers struggles speaks shows tries learns " +
    "expresses displays interacts responds understands recites sketches dances sings plays attends arrives submits revises listens cares grasps thinks waits smiles laughs gets",
);
/** Words in -ed that say how somebody is, and nothing they did: "Har is talented", "Jig met retired teachers". */
const DESCRIBED = set("talented gifted tired retired disciplined experienced skilled advanced spirited mannered natured hearted minded beloved naked");
/** The same where nothing is said that it was done to: "Har is organised and neat", and not "Sat Vik organised the fair". */
const DESCRIBED_OR_DONE = set(
  "interested excited dedicated motivated organised organized determined committed devoted reserved relaxed bored scared delighted confused blessed distracted attached inclined admired united",
);
const DONE_TO_IT = /^(?:the|an?|his|her|their|our|my|your|its|us|me|him|them|it|all|everyone|everybody|many|some|\p{Lu}.*)$/u;
/** How somebody was, with no "is" said: "Met Ali excited about the trip", and not "Met Ali excited the class". */
const HOW_THEY_WERE = set(
  "excited interested scared bored delighted confused distracted disappointed dedicated devoted determined motivated inclined attached blessed reserved admired seated injured hurt accompanied " +
    "surrounded pleased surprised annoyed puzzled frightened shocked exhausted worried concerned stressed tensed frustrated irritated agitated troubled disturbed alarmed terrified " +
    "embarrassed ashamed depressed overwhelmed discouraged demotivated relieved satisfied amused thrilled fascinated inspired impressed convinced obsessed addicted absorbed engrossed immersed " +
    "engaged involved occupied prepared unprepared dressed drenched soaked bruised wounded trapped stuck isolated bullied",
);
const AFTER_HOW = set("about by with of to at in on for as after before near from and but because when while today yesterday again outside inside");
/** Something done to a child, after which an "is" is hers: "Har is liked by all", "Har is advised to read more". "Haris helped by carrying books" is not. */
const DONE_TO =
  /^(?:(?:liked|loved|helped|praised|admired|respected|appreciated|guided|supported|taught|coached|trained|chosen|selected|picked|elected|nominated|known|encouraged|inspired|motivated|assisted|rewarded)[^\S\n]+by(?![^\S\n]+\p{L}+ing(?!\p{L}))|(?:advised|allowed|encouraged|expected|motivated|permitted|reminded|requested|required|supposed)[^\S\n]+to)(?!\p{L})/u;
/** "received", "showed", "stopped" and "hasn't": something done, by the ending. `after` is the word that follows. */
export const isVerb = (word: string, after = "") =>
  VERBS.has(word) || PAST.has(word) || PRESENT.has(word) || (/^\p{L}{3,}ed$/u.test(word) && !DESCRIBED.has(word) && (!DESCRIBED_OR_DONE.has(word) || DONE_TO_IT.test(after))) || /n['’]t$/.test(word);
/** Said right before a verb, so what stands before it is a person: "Pin to always sings", "Because at Arva never forgets". */
export const HOW_OFTEN = set("always never often usually sometimes also really quickly");
/** With one of these before the name, a "meet" after it is the verb ("Let Jas meet his mother"), if somebody follows. */
const HELPERS = set("let lets will would did does do can could may might shall should must to saw see watched made make helped help");
/** Whom or what somebody met, sang or won: "Jas met his mother". */
const WHOM = set("his her their the a an my our your this that him them me us you everyone someone");
/** What follows a verb of hers: "Today met Ali at the gate". */
const AFTER_MEETING = set([...WHOM].join(" ") + " with at in on near outside about for from to after before again today tomorrow yesterday");
/** After one of these words an "it", an "in" or an "at" before it has no thing of its own: "We praised Roh it for his song". */
const NOTHING_AFTER = set("and or but with for in on at of by from to as after before since until when where while who because so if without about today yesterday tomorrow again well too");
/** Who does it: after "We" the "met" of "We met Ali" is the verb. */
export const DOERS = set("i we he she they you it who will");
/** After one of these, or after another verb, nobody has been named who could do it: "with sat Bir", "We praised sat Nam". */
const NOBODY = set("in on at for with by of from about like near beside behind between than dear done met saw see watched made help helped let make");
/** After one of these a new sentence begins, so the name may be who does what follows: "He said Jig met his mother". */
const CLAUSE = set("and but so or then that if when while where because since as after before until day said says");
const A_DAY = /^(?:one|this|the|every|each|some|next|first|last|same|whole|other)$/;
const nobodyIn = (previous: string) => NOBODY.has(previous) || DOES.has(previous) || /ed$/.test(previous);

export type Around = {
  /** The everyday word, in small letters. */
  word: string;
  capital: boolean;
  /** Whether it stands before the heard word or after it. */
  before: boolean;
  /** Whether it begins its sentence. */
  begins: boolean;
  /** The word right before it, in small letters; "" when a sentence, a line or a comma parts them. */
  previous: string;
  /** Whether that word is an everyday one with a capital: "At Assembly Day". */
  previousIsWord: boolean;
  /** Whether it is another word with a capital: "Zoya met Ali". */
  previousIsUnknown: boolean;
  /** Whether a figure stands between, or that word owns what follows: "On 5 May", "On Doctors' Day". */
  figure: boolean;
  owner: boolean;
  /** The word right before both, and whether it has a capital. */
  lead: string;
  leadCapital: boolean;
  /** The word right after both, or after this one where it stands after the name, and whether it has a capital; "" when nothing follows directly. */
  next: string;
  nextCapital: boolean;
  /** The rest of the text from that word on. */
  rest: string;
  /** Whether something of the child's follows and does something: "Sat Vik's mother came". */
  ownerActs: boolean;
  /** Whether both together sound exactly like the name, or like it but for one letter. */
  same: boolean;
  near: boolean;
};

export function everydayPiece(at: Around): Piece {
  // Only after an "is" or a "met" may "organised" say how somebody is: "Har is organised", and "Sat Vik organised two games".
  const then = /^\p{L}+[^\S\n]+(\p{L}+)/u.exec(at.rest)?.[1] ?? "";
  const verb = !at.nextCapital && (isVerb(at.next, !at.before && /^(?:is|met|meet)$/.test(at.word) ? then : "the") || (HOW_OFTEN.has(at.next) && at.before && isVerb(then, "the")));
  if (!at.before) return pieceAfter(at, verb);
  // "Met Ali excited about the trip" and "Saw Mya helped by her mother" may be somebody met or seen so.
  const metSo = WITH_A_PERSON.has(at.word) && !ASKS.has(at.word) && ((HOW_THEY_WERE.has(at.next) && (then === "" || AFTER_HOW.has(then))) || DONE_TO.test(at.rest));
  if (!at.capital) return smallPieceBefore(at, verb);
  if (at.begins) {
    // "She Laa sang" is Sheela after a "She", and "Today Ylor sang" Taylor after a "Today".
    // "We Kas sang" says that nobody sang, or that Vikas did.
    if ((LEADS.has(at.word) || (DAYS.has(at.word) && at.word !== "day")) && !at.same) return at.word === "we" && at.near && verb ? "unsure" : "word";
    return (verb && !metSo && !JOINS.has(at.word)) || (at.ownerActs && !LEADS.has(at.word) && (!WITH_A_PERSON.has(at.word) || ASKS.has(at.word))) ? "name" : "unsure";
  }
  if (NEVER_CAPITAL.has(at.word)) return DOERS.has(at.previous) || (at.word === "sat" && at.previous === "on") ? "unsure" : "name";
  const event = /^(?:day|meet)$/.test(at.word);
  // "In Maths Day Anand improved" may be Dayanand in Maths.
  if (event && (EVENTS.has(at.previous) || at.owner)) return at.same && SUBJECTS.has(at.previous) ? "unsure" : "word";
  if (DAYS.has(at.previous)) return "name";
  // "Last May Uri joined" may be Mayuri, and "Last May Hesh joined" is Mahesh after a month.
  if (at.figure || at.previousIsWord || BEFORE_A_THING.has(at.previous)) return at.same || event ? "unsure" : "word";
  // "We praised May Uri" is Mayuri, and "In April and May Hesh improved" or "the 10th of May Hesh was ill" is not told.
  return THINGS.has(at.word) && !DOES.has(at.previous) && !/ed$/.test(at.previous) ? "unsure" : "name";
}

function smallPieceBefore(at: Around, verb: boolean): Piece {
  if (GREETING.test(at.word)) return SAID.test(at.previous) ? (at.near && at.next !== "" ? "unsure" : "word") : at.same ? "name" : "unsure";
  if (at.word === "day" && DAYS.has(at.previous)) return "name";
  // "He sat with in Dira" and "Today in Dira sang" are Indira in two halves, or may be: no "in" of hers stands there.
  if (LEADS.has(at.word)) return at.same && (verb || HOW_OFTEN.has(at.next) || nobodyIn(at.previous) || (at.previous === "" && at.next === "and")) ? "unsure" : "word";
  // "One day Anand sang" is a day, and "We met Ali" and "Zoya met Ali" are her words, unless he goes on to do something.
  if (at.word === "day" && A_DAY.test(at.previous)) return "word";
  if (!verb && ((DOERS.has(at.previous) && at.previous !== "you") || at.previousIsUnknown)) return "word";
  // "Today met Ali at the gate" is hers too, with a Mitali meant. "Today met Ali sang", "Aarav and sat Vik got a prize" and
  // "Our call Yan is ill" may be Mitali, Satvik and Kalyan.
  const opens = at.previous === "" || at.previous === "and" || DAYS.has(at.previous);
  return opens && !at.same && WITH_A_PERSON.has(at.word) && (at.next === "" || AFTER_MEETING.has(at.next)) ? "word" : "unsure";
}

function pieceAfter(at: Around, verb: boolean): Piece {
  if (at.capital) return at.word === "is" || (LEADS.has(at.word) && !at.same) || (SUBJECTS.has(at.word) && !DOES.has(at.next)) ? "unsure" : "name";
  if (GREETING.test(at.word)) return at.same ? "name" : "unsure";
  // "Let Jas meet his mother" keeps her "meet", and "We saw Jas meet today" is Jasmeet, or may be.
  if (at.word === "meet") return verb ? "name" : HELPERS.has(at.lead) && (at.nextCapital || WHOM.has(at.next)) ? "word" : "unsure";
  // "Har is kind", "Pris has improved" and "We put Kav in the front row" keep their word. "Har is sang", "We praised Roh it" and
  // "Prav in helped Zoya" may be the name in two halves: nothing follows that her "is", "it" or "in" could belong to.
  const alone = verb || at.next === "and" || (HELPERS.has(at.lead) && DOES.has(`${at.next}s`));
  if (at.word === "is") return at.same && !DONE_TO.test(at.rest) && (alone || (at.next === "" && nobodyIn(at.lead))) ? "unsure" : "word";
  if (VERBS.has(at.word) && LEADS.has(at.word)) return at.same && (alone || at.next === "" || (at.word === "may" && NOTHING_AFTER.has(at.next))) ? "unsure" : "word";
  // "Tell Swa to read" is not Swati who read, and "Pin to read a poem" may be Pinto.
  if (at.word === "to" && /^(?:read|put|set|let|hit|hurt|cut|beat|shut|split|spread|quit|lay)$/.test(at.next)) return at.same && (at.lead === "" || DAYS.has(at.lead) || at.lead === "and") ? "unsure" : "word";
  if (at.word === "it" && !at.same && /^(?:seems|looks|feels|was|is|has)$/.test(at.next)) return "word";
  if (LEADS.has(at.word)) return alone || at.next === "" || HOW_OFTEN.has(at.next) || (at.word === "it" && at.same) || NOTHING_AFTER.has(at.next) ? "unsure" : "word";
  // "Jas met his mother" and "Rosh sang", but "Jig met sang" is Jigmet, and "We praised Jig met" may be. In "The day Rosh sang was
  // a joy" the two are not the name.
  if (verb && !at.near) return DOES.has(at.word) && !DOES.has(at.next) ? "word" : "unsure";
  if (verb) return at.same ? "name" : "unsure";
  if (!at.near) return "word";
  // "Jig met his mother" and "Today Jig met Zoya", but nobody in "We met Jig met at the gate" has met anybody.
  return (at.nextCapital || WHOM.has(at.next)) && (at.lead === "" || at.leadCapital || DAYS.has(at.lead) || CLAUSE.has(at.lead)) ? "word" : "unsure";
}

/** Whether a "meet" after this word is something done: "Let Jas meet Kaur", "Please have Jas meet Kaur", and not "We have Jas meet Kaur in class". */
export const canMeet = (lead: string, before: string) =>
  (HELPERS.has(lead) && lead !== "to") || lead === "had" || (lead === "have" && !/^(?:i|we|you|they)$/.test(before)) || /n['’]t$/.test(lead);

/** After the child's own surname these make it a place's or a grown-up's: "Raj House", "Khan Sir", "Rao's class". */
const NOT_THE_CHILD = set("house hall group team class section road nagar colony sir madam ma'am mam miss teacher uncle aunty");

/**
 * The same for a small word between the heard word and the child's own surname: "Today Jig met Dorje sang" is Jigmet
 * Dorje said in full. "We put Kav in Raj House", "Har is Khan's friend" and "Let Jas meet Kaur today" may be Kavin Raj,
 * Haris Khan and Jasmeet Kaur, or a child beside somebody else of that name.
 */
export function pieceBeforeSurname(at: { word: string; lead: string; helped: boolean; then: string; owned: boolean; acts: boolean; same: boolean }): Piece {
  if (!at.same || NOT_THE_CHILD.has(at.then) || (at.owned && !at.acts)) return "unsure";
  // "Today Jig met Dorje at the gate" may be a Jig who met a Dorje, and "Let Jas meet Kaur" a Jas who is to meet a Kaur. By
  // itself "meet" is said of nobody: "We gave a card to Jas meet Kaur".
  return !at.acts && ((/^mee?t$/.test(at.word) && at.helped) || (at.word === "met" && !nobodyIn(at.lead))) ? "unsure" : "name";
}
