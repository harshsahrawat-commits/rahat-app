// Common words that begin a sentence in a teacher's remark or stand in it with a capital letter ("Homework", "She",
// "Please", "Unit Test"), so they are not taken for a child's name heard wrongly (./doubtful-names.ts). This list only
// saves needless questions to the model: a word missing from it costs one question answered "nobody", and a word on it
// that is also a child's name keeps its place as the school writes it. Lower case. Pure data.

export const COMMON_WORDS: ReadonlySet<string> = new Set(
  (
    "a about above according across active activities actually after afterwards again all almost along already also although always am among an and another any anyone " +
    "appreciate are around art as ask asked asking assembly assignment assignments at attendance attention attentive away back be because before behaviour being below " +
    "besides best better between book books both break bring bus but by calm came can careful caring certainly chapter check checking child children class classes " +
    "classmates classwork clear come communication complete completed concentration confident congratulations consider continue copy could creative curious daily " +
    "days despite diary did dictation discipline discuss do does doing done due during each early easily effort efforts either encourage encouraging enjoy enjoys " +
    "enthusiastic especially even evening ever every everyone everything exam examination examinations excellent except extra family fantastic few final finally find first five " +
    "focus following for four fractions friday friend friends friendly from further game gentle get gets getting give given giving go going good grade great group had half handwriting " +
    "happy hard has have having he health hello help helpful helping helps her here high him his hold home homework honest hope how however i if improve improved improvement " +
    "improving in indeed instead interest interval is it its just keep keeping keeps kind kindly knows language last lately later learning less lesson lessons let library " +
    "like likes listening listens little lovely lunch made make makes making many mark marks may maybe meanwhile meeting mental might mister miss missed missus more morning most mostly " +
    "mr mrs ms much must my near needs neat needs neither never new next nice no nobody none nor not note notebook notebooks nothing now number obedient often ok okay old on once one only open " +
    "or oral other others our out outside over overall own parent parents participation particularly paper papers patient perhaps period physical play playing please pleased pleasure points " +
    "polite practice practise practising praise prepared present presentation problem problems progress project projects punctual question questions quick quiet quite read reading " +
    "ready really recently regards regular regularly remember reminders report respect respectful responsible rest result results revise revision right roll row same saturday say school " +
    "second section see seems send sentences sharing she should show shows shy sincere since sir six skills slow so some someone sometimes soon speak speaking speech spelling spellings " +
    "sport staff stay steady still story student students study studying subject such sums sunday support sure table tables take taken takes taking talent talented talk talking task teacher teachers " +
    "team ten term test tests than thank thanks that the their them then there therefore these they things third this those though three through throughout thus till time times to today together tomorrow " +
    "too towards truly try trying two uncle under understanding unfortunately uniform unit unless until up upon us use usually very waiting want wants was watch water we weak week weekend well went were " +
    "what whatever when whenever where whether which while who whole why will wishing with within without wonderful work worked working worksheet worksheets would write writes writing year yearly yes " +
    "yesterday yet you young sitting standing walking running singing dancing drawing painting bringing coming finishing starting solving speaks sings draws paints dances runs completes submits submitted finishes answers answered listens listened shown shared learnt learned finished started joined your aunty auntie bhaiya didi headmistress headmaster counsellor nurse coach librarian " +
    "captain monitor house master dr annual republic independence cricket kabaddi chess drama"
  ).split(" "),
);
