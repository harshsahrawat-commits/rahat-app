// Common words that begin a sentence in a teacher's remark or stand in it with a capital letter ("Homework", "She",
// "Please", "Unit Test", "Annual Day"). ./doubtful-names.ts reads the list twice: a word on it is not taken for a
// child's name heard wrongly, and beside such a name it is a word of its own, not half of the name or a surname. A
// word missing from it costs one question answered "nobody", or an offer not made; a word on it that is also a
// child's name keeps its place as the school writes it. So no word that is also a common Indian name is listed
// (Jayanti, Utsav, Joy); the few that ./everyday-words.ts or this list needs all the same are in ALSO_NAMES. Lower
// case. Pure data.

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
    // What stands with a capital beside a name in a remark: "On Annual Day Swavik danced", "Our House Captain Swavik led".
    "accounting activity addition annual anthem archery arithmetic assessment assessments athletics auditorium autumn award awards badminton band baseball " +
    "basketball bee bench bhangra black blue boy boys buddy bulletin business cabinet cadet cadets cafeteria camp camps canteen carnival carrom carroms " +
    "celebration celebrations ceremonies ceremony certificate certificates champion champions championship chess childrens choir classmate club clubs " +
    "coding committee competition competitions comprehension concert constitution contest contests council cousin cousins craft crafts cultural cup " +
    "cycling dancer day debate debates demonstration director display distribution district division drill earth education electronics elocution enrichment environment " +
    "environmental essay essays evaluation event events excursion exhibition exhibitions expo extension fair fairs farewell fathers felicitation fest " +
    "festival festivals fete field finals fitness flag football formative fortnightly foundation foundational founders freshers function functions garba " +
    "garden gate general girl girls golden graduation grandparents green ground grounds guide guides gymnastics hall handball handwritten head heritage " +
    "higher hockey hoisting holiday holidays homeroom hostel house houses hygiene inauguration incharge independence induction instructor inter " +
    "international investiture junior karate kathak kho kindergarten knowledge lab laboratory labs leader leaders lecture literacy lower magazine marathon " +
    "match matches medal medals mela mentor middle monsoon month monthly months moral mothers multiplication national neighbour neighbours newsletter " +
    "novel nursery office olympiad olympiads orange orchestra orientation painter parade party partner partners performer periodic picnic player players " +
    "playground plays poetry practical practicals prayer prayers prefect prefects preparatory president primary prize prizes punctuation purple quarter " +
    "quarterly quiz quizzes race races ranger rangoli reader recital recitation red relay remedial representative republic robotics room rooms round " +
    "rounds runner scout scouts secondary secretary seminar senior sibling siblings silver singer skating skit skits social society softball song songs " +
    "speaker spring stage state stories storytelling studies subtraction summative supervisor swimmer swimming tennis terminal textbook throw throwball " +
    "title topper toppers tour tournament tournaments tours trainer trip trips trophy twin twins unity upper vacation vacations vice vocabulary volleyball " +
    "volunteer volunteers warden weekly white winner winners winter workshop workshops world writer yellow " +
      "aerobics anniversary aquarium arts badge badges balloon banner belt belts birthday board bonfire bookmark booth bulb cafe cake calculation calligraphy " +
      "candle canvas caption card cards cartoon cello chapters chart charts cinema circle circletime clay clean cleanliness cluster collage collection " +
      "color colors colour colours concept concepts conference corner corridor crisis crossword culture cursive decoration demo desk diagram diagrams " +
      "dictionary digital document donation doodle dress drive drum drums easter eve experiment experiments extempore factory fancy farm fashion figure fire " +
      "flowers flute folk food freedom freestyle fruit fruits gala gallery governor graph graphs grid guitar gully gym habit habits halloween handicraft " +
      "highlights hike hopscotch hour hundred hunt icebreaker idea ideas innovation instrument instruments interclass interhouse interschool intraschool jump " +
      "keyboard kindness kitchen kite kites languages lantern lemon letter letters lifeskills line list literary logic lunchtime maker makers manner map maps " +
      "mask memory metre midterm mime mock model models monument morals mosque mountain movie mural museum nature neatness numbers nutrition object objects " +
      "orals origami orphanage palace park passage past pattern patterns pen pencil percussion pets phonics photo photos phrase pianist piano picture pictures " +
      "pitch plan planet planetarium planets plant plantation plants plastic playtime pledge poem poems pollution pool portfolio post poster posters pottery " +
      "pre preamble prelims preparation programme promise pronunciation prop puppet puppetry puzzle puzzles pyramid qualifier quotes readers recess recorder " +
      "reflection rehearsal rehearsals relief reports research revue rhyme rhymes rhythm riddle road rocket role roller rope rule rules safety salad salute " +
      "sanitation scene scrapbook script semifinal semifinals sentence session shapes sharpener shelf shot sketch slogan slogans solar space spell spoon squad " +
      "stall stars station stationery storybook storytime street style subjects sudoku surprise survey swachh swim syllabus symmetry synopsis system tablet " +
      "taekwondo tales talks technology temple theater theatre theme tiffin timetable token toy toys track tradition traditional traffic transport treasure " +
      "tree trees trek tug tuition value values vegetable vegetables video violin virtual visit visitor visits voice vote war wheel wildlife wisdom woodwork " +
      "word words workbook yard yearbook zone zoo zumba " +
    // What a sentence of a remark or a note begins with, straight before a name: "Watching Swavik dance", "Met Swavik's mother".
    "academically achievement achievements acting additional additionally admire admiring advise advised afternoon against aim aims allow allowed allowing " +
    "amazing amongst answer anybody anything anyway apparently applaud appreciated appreciating assign assigning assist assisting attitude aunt average " +
    "awarded awesome basically behavior behavioural behind believe believing beside beyond brave bravo bright brilliant brought call called calling " +
    "captain caught celebrating chairman chairperson chairwoman checked cheers choose choosing chose clearly clever collecting college comforting commend " +
    "comment comments community completing concerned concerning conclusion confidence congrats congratulate congratulated congratulating considering " +
    "consistently constantly cooking cooperation corrected correcting counselled cricket current currently dear debating definitely delighted different " +
    "doctor dr drama eighth elder eldest elect emotionally encouraged enjoyed entire eventually everybody example exceptional excited excluding excused " +
    "exercise expect expecting feedback feeling fifth finding firstly form formerly found fourth frequently furthermore gardening gave generally glad " +
    "goodbye got grades grading gradually grandma grandpa grateful groups guiding happily hardly heard hearing helped hence hey hi honestly honor honour " +
    "hopefully hoping imagine impressed impressive including inform informed initially inside interestingly into invite inviting involve involving job " +
    "kabaddi kept know knowing kudos lastly leadership leading led lets letting level liked likewise listen look looking lost loved luckily ma'am main " +
    "mainly manners marking marvellous marvelous master mentally met monitor moreover motivate motivating move moved moving namaskar namaste name " +
    "naturally naughty nearly need needing nevertheless night ninth nominate nonetheless noon notice noticed noticing nowadays observation observations " +
    "observe observed observing obviously occasionally older onto originally otherwise outstanding page pair paired pairing people perfect performance " +
    "permit personally physically pick picked place placing possibly praised praising presently previous previously probably prof professor program proud " +
    "pupil pupils push put putting quickly rarely recall reciting recognise recognize recommend regarding remark remarkable remarks remind reminded " +
    "reminder reminding request respected reward rewarded rewarding sadly saw schools seat seated secondly sections seen seldom select sending sent set " +
    "seventh several shall showing similarly sixth skill slowly smart socially somebody something sorry special specifically splendid spoke spotted " +
    "stopped strength strengths suddenly suggestion suggestions summary superb supporting surely surprised surprisingly sweet talkative tall target " +
    "targets taught teach teaching teams teamwork tell telling tenth terrific thanked thankful thankfully thanking thereafter think thinking thirdly " +
    "thrilled told tonight took toward training trust trustee university unlike urge visited wait wanting warned watched watching weakness weaknesses " +
    "welcome whereas wherever whom whose won worried younger youngest " +
      "abacus absence absences absolutely accept accident accompany accomplished acknowledge act action adjust admired agenda agree ahead aid alas alert " +
      "allergies allergy alongside altogether ambition ambitions anyhow anytime anywhere apologise apology applied appoint approach approve approved area " +
      "areas arrange aside aspects assess assigned assure astronomy attempt attend avoid awakened become began begin behalf behaved believed bored borrow " +
      "borrowed bought bowl build built buy calmed calmly cancelled cared carried carry catch cheer cherished clap clarified cleaned closely coached coax " +
      "cognitive cold comfort commendable compare compared complained complaint complaints compliment concern concerns conduct confirm confirmed considerate " +
      "considered console consoled contact contained contribution controlled conversely convince cookery copied correct cough courageous courteous " +
      "credit cried cry cuddle date dearest decide deeply delay delayed delivered demand describe deserved designed detailed details detain develop diagnosis " +
      "diet dietary diligent direct directly discover discovered displayed drilled drop drove dutiful eager eagerly earlier earned eat email emailed emotional " +
      "enable energetic enough enrol enrolled entered entirely escort established exactly examine excelled exchange excuse exemplary explain explained expose " +
      "express extend extraordinary extremely fail failed fairly faithful fast favourite fearless feed feel felt fetch fever fill filled fine fit follow " +
      "followed followup forever forgive forgot frankly fresh fulfilled funny fyi gained gathered gently gladly goal goals graceful greatly greet greetings " +
      "grow guess hand handled happened happens happier hate headache heed held hereby hide highlight highly hilarious hired hobbies hobby honourable hug " +
      "hurdles hurrah hurray hurried hurt identify ignore illness imaginative improvements inattentive incident independent injury inquisitive insist inspire " +
      "inspired instruct intelligent interests interrupt intervene intervention interviewed introduce involved issue issues judo keen kick labelled lateness " +
      "laugh laughed lead leaned leave left lend lent levelled lift lively loves magnificent mail mailed maintained manage manages married martyrs matched " +
      "maturely meant medication medicine mention mentioned mentored message meters metres minutes mischievous modelled modest modified momentarily motor nb " +
      "nicely nickname noisily noteworthy notified nudge numerous nurture obedience obey obeyed obstacle obtained occasional oddly offer offered official " +
      "opened ordered overheard overjoyed overview owe paid pardon pardoned passionate peaceful perfectly performed persuade phone phoned planned plans played " +
      "playful pleasant polished politely poor poorly positioned possible prayed precisely prefer preferred prepare prevent profoundly promote prompt promptly " +
      "propelled properly protect proved proves provide ps pull pulled punctuality punish punished pushed pushes questioned quieter quote raise rang rate " +
      "reach reached react readily reason reasoned reassure recalled receive received recovered refer reference referred reformed regardless register " +
      "registered relax reliable rely remained remembered remove removed renewed replied reply required rescue rescued resigned resolve resolved respond " +
      "restless retrained returned reviewed rolled routinely sat save saved scanned scarcely scared scold scope score scored scores screened searched seek " +
      "sensitive separate serve served settled shabash sharpened sheltered shift shook shortly shout showed sign signed simply sincerely sincerity sit " +
      "situation sleep smile smiled soft softly solve solved someday somehow sometime somewhere soothe sort spend spent spill spoken stand status stayed " +
      "steadily steer step steps stick stood strangely strengthened stress strictly strike strong strongly struggle struggled struggles studied studious " +
      "succeed suggest superbly supervise supplied supply suspect swap talents tease telephoned temporarily thing thought tidy timid tiny tired topic topics " +
      "touch touched trace trained transfer transferred treat tremendous tried tries trouble truthful turn turned tutored twice update upset used venue " +
      "versatile viewed wake walk walks warm warmly warn wash washed wave wear welcomed wing wished woke worry wow yay zealous"
  ).split(" "),
);

/**
 * Everyday words that people are called too, or that a name is written as when it is heard ("Meet Patel", "Kashmir
 * Singh", "Kumar Dash"). They are not asked about, but beside a name they may be the other half of somebody's: in
 * "Bharat Kumar sang" no Kunal is offered for "Kumar". English names that begin a teacher's sentence far more often than
 * a name (Hope, Will, Young) stay everyday words.
 */
export const ALSO_NAMES: ReadonlySet<string> = new Set(
  "bath bharat bible dash happy karma kashmir lovely mark meet metal moon more mutual nil power rahat remain root san santa sing summit than tsering tshering visual".split(" "),
);
