// Common words that begin a sentence in a teacher's remark or stand in it with a capital letter ("Homework", "She",
// "Please", "Unit Test", "Annual Day"). ./doubtful-names.ts takes none of them for a child's name heard wrongly, and
// beside such a name none is somebody else's. A word missing here costs one question answered "nobody", or an offer
// not made; a word here that is also a child's name keeps its place as the school writes it. So no word that is also
// a common Indian name is listed (Jayanti, Utsav, Joy); the few that ./everyday-words.ts or these lists need all the
// same are in ALSO_NAMES. Lower case. Pure data.

/** The commonest. Such a word is no part of a name heard as two words either: in "She Laa sang" only "Laa" is Sheela. */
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
    "captain monitor house master dr annual republic independence cricket kabaddi chess drama " +
    // Said before a person far more often than heard as a piece of one: "We met Ali" with a Mitali, "Hi Raaj" with a Viraj.
    "met saw hi hey day gave got tell told took sat sit led lets set sent warn greet tried shall trust"
  ).split(" "),
);

/**
 * More of them. A misheard name can be written as one of these and another word ("Tree Bhuvan" for Tribhuvan, "Party
 * Ban" for Parthiban), so where the two together are nearer to the child's name, both go.
 */
export const MORE_COMMON_WORDS: ReadonlySet<string> = new Set(
  (
    // What stands with a capital beside a name in a remark: "On Annual Day Swavik danced", "In the Science Fair Swavik won".
    "accounting activity addition aerobics anniversary anthem aquarium archery arithmetic arts assessment assessments athletics auditorium autumn award " +
    "awards badge badges badminton balloon band banner baseball basketball bee belt belts bench bhangra birthday black blue board bonfire bookmark booth boy " +
    "boys buddy bulb bulletin business cabinet cadet cadets cafe cafeteria cake calculation calligraphy camp camps candle canteen canvas caption card cards " +
    "carnival carrom carroms cartoon celebration celebrations cello ceremonies ceremony certificate certificates champion champions championship chapters " +
    "chart charts childrens choir cinema circle circletime city classmate clay clean cleanliness club clubs cluster coding collage collection color colors colour " +
    "colours committee competition competitions comprehension concept concepts concert conference constitution contest contests corner corridor council " +
    "cousin cousins craft crafts crisis crossword cultural culture cup cursive cycling dancer debate debates decoration demo demonstration desk diagram " +
    "diagrams dictionary digital director display distribution district division document donation doodle dress drill drive drum drums earth easter " +
    "education electronics elocution enrichment environment environmental essay essays evaluation eve event events excursion exhibition exhibitions " +
    "experiment experiments expo extempore extension factory fair fairs fancy farewell farm fashion fathers felicitation fest festival festivals fete field " +
    "figure finals fire fitness flag flowers flute folk food football formative fortnightly foundation foundational founders freedom freestyle freshers " +
    "fruit fruits function functions gala gallery garba garden gate general girl girls golden governor graduation grandparents graph graphs green grid " +
    "ground grounds guide guides guitar gully gym gymnastics habit habits hall halloween handball handicraft handwritten head heritage higher highlights " +
    "hike hockey hoisting holiday holidays homeroom hopscotch hostel hour houses hundred hunt hygiene icebreaker idea ideas inauguration incharge induction " +
    "innovation instructor instrument instruments inter interclass interhouse international interschool intraschool investiture jump junior karate kathak " +
    "keyboard kho kindergarten kindness kitchen kite kites knowledge lab laboratory labs languages lantern leader leaders lecture lemon letter letters " +
    "lifeskills line list literacy literary logic lower lunchtime magazine maker makers manner map maps marathon mask match matches medal medals mela memory " +
    "mentor metre middle midterm mime mock model models monsoon month monthly months monument moral morals mosque mothers mountain movie multiplication " +
    "mural museum national nature neatness neighbour neighbours newsletter novel numbers nursery nutrition object objects office olympiad olympiads orals " +
    "orange orchestra orientation origami orphanage painter palace parade park partner partners party passage past pattern patterns pen pencil percussion " +
    "performer periodic pets phonics photo photos phrase pianist piano picnic picture pictures pitch plan planet planetarium planets plant plantation plants " +
    "plastic player players playground plays playtime pledge poem poems poetry pollution pool portfolio post poster posters pottery practical practicals " +
    "prayer prayers pre preamble prefect prefects prelims preparation preparatory president primary prize prizes programme promise pronunciation prop " +
    "punctuation puppet puppetry purple puzzle puzzles pyramid qualifier quarter quarterly quiz quizzes quotes race races ranger rangoli reader readers " +
    "recess recital recitation recorder red reflection rehearsal rehearsals relay relief remedial reports representative research revue rhyme rhymes rhythm " +
    "riddle road robotics rocket role roller room rooms rope round rounds rule rules runner safety salad salute sanitation scene scout scouts scrapbook " +
    "script secondary secretary semifinal semifinals seminar senior sentence session shapes sharpener shelf shot sibling siblings silver singer skating " +
    "sketch skit skits slogan slogans social society softball solar song songs space speaker spell spoon spring squad stage stall stars state station " +
    "stationery stories storybook storytelling storytime street studies style subjects subtraction sudoku summative supervisor surprise survey swachh swim " +
    "swimmer swimming syllabus symmetry synopsis system tablet taekwondo tales talks technology temple tennis terminal textbook theater theatre theme throw " +
    "throwball tiffin timetable title token topper toppers tour tournament tournaments tours toy toys track tradition traditional traffic trainer transport " +
    "treasure tree trees trek trip trips trophy tug tuition twin twins unity upper vacation vacations value values vegetable vegetables vice video violin " +
    "virtual visit visitor visits vocabulary voice volleyball volunteer volunteers vote war warden weekly wheel white wildlife winner winners winter wisdom " +
    "woodwork word words workbook workshop workshops world writer yard yearbook yellow zone zoo zumba " +
    // What a sentence of a remark or a note begins with, straight before a name: "Watching Swavik dance", "Met Swavik's mother".
    "abacus absence absences absolutely academically accept accident accompany accomplished achievement achievements acknowledge act acting action " +
    "additional additionally adjust admire admired admiring advise advised afternoon against agenda agree ahead aid aim aims alas alert allergies allergy " +
    "allow allowed allowing alongside altogether amazing ambition ambitions amongst answer anybody anyhow anything anytime anyway anywhere apologise apology " +
    "apparently applaud applied appoint appreciated appreciating approach approve approved area areas arrange aside aspects assess assign assigned assigning " +
    "assist assisting assure astronomy attempt attend attitude aunt average avoid awakened awarded awesome basically become began begin behalf behaved " +
    "behavior behavioural behind believe believed believing beside beyond bored borrow borrowed bought bowl brave bravo bright brilliant brought build built " +
    "buy call called calling calmed calmly cancelled cared carried carry catch caught celebrating chairman chairperson chairwoman checked cheer cheers " +
    "cherished choose choosing chose clap clarified cleaned clearly clever closely coached coax cognitive cold collecting college comfort comforting commend " +
    "commendable comment comments community compare compared complained complaint complaints completing compliment concern concerned concerning concerns " +
    "conclusion conduct confidence confirm confirmed congrats congratulate congratulated congratulating considerate considered considering consistently " +
    "console consoled constantly contact contained contribution controlled conversely convince cookery cooking cooperation copied correct corrected " +
    "correcting cough counselled courageous courteous credit cried cry cuddle current currently date dear dearest debating decide deeply definitely delay " +
    "delayed delighted delivered demand describe deserved designed detailed details detain develop diagnosis diet dietary different diligent direct directly " +
    "discover discovered displayed doctor drilled drop drove dutiful eager eagerly earlier earned eat eighth elder eldest elect email emailed emotional " +
    "emotionally enable encouraged energetic enjoyed enough enrol enrolled entered entire entirely escort established eventually everybody exactly examine " +
    "example excelled exceptional exchange excited excluding excuse excused exemplary exercise expect expecting explain explained expose express extend " +
    "extraordinary extremely fail failed fairly faithful fast favourite fearless feed feedback feel feeling felt fetch fever fifth fill filled finding fine " +
    "firstly fit follow followed followup forever forgive forgot form formerly found fourth frankly frequently fresh fulfilled funny furthermore fyi gained " +
    "gardening gathered generally gently glad gladly goal goals goodbye graceful grades grading gradually grandma grandpa grateful greatly " +
    "greetings groups grow guess guiding hand handled happened happens happier happily hardly hate headache heard hearing heed held helped hence hereby " +
    "hide highlight highly hilarious hired hobbies hobby honestly honor honour honourable hopefully hoping hug hurdles hurrah hurray hurried hurt " +
    "identify ignore illness imaginative imagine impressed impressive improvements inattentive incident including independent inform informed initially " +
    "injury inquisitive inside insist inspire inspired instruct intelligent interestingly interests interrupt intervene intervention interviewed into " +
    "introduce invite inviting involve involved involving issue issues job judo keen kept kick know knowing kudos labelled lastly lateness laugh laughed " +
    "lead leadership leading leaned leave left lend lent letting level levelled lift liked likewise listen lively look looking lost loved loves " +
    "luckily ma'am magnificent mail mailed main mainly maintained manage manages manners marking married martyrs marvellous marvelous matched maturely meant " +
    "medication medicine mentally mention mentioned mentored message meters metres minutes mischievous modelled modest modified momentarily moreover " +
    "motivate motivating motor move moved moving namaskar namaste name naturally naughty nb nearly need needing nevertheless nicely nickname night ninth " +
    "noisily nominate nonetheless noon noteworthy notice noticed noticing notified nowadays nudge numerous nurture obedience obey obeyed observation " +
    "observations observe observed observing obstacle obtained obviously occasional occasionally oddly offer offered official older onto opened ordered " +
    "originally otherwise outstanding overheard overjoyed overview owe page paid pair paired pairing pardon pardoned passionate peaceful people perfect " +
    "perfectly performance performed permit personally persuade phone phoned physically pick picked place placing planned plans played playful pleasant " +
    "polished politely poor poorly positioned possible possibly praised praising prayed precisely prefer preferred prepare presently prevent previous " +
    "previously probably prof professor profoundly program promote prompt promptly propelled properly protect proud proved proves provide ps pull pulled " +
    "punctuality punish punished pupil pupils push pushed pushes put putting questioned quickly quieter quote raise rang rarely rate reach reached react " +
    "readily reason reasoned reassure recall recalled receive received reciting recognise recognize recommend recovered refer reference referred reformed " +
    "regarding regardless register registered relax reliable rely remained remark remarkable remarks remembered remind reminded reminder reminding remove " +
    "removed renewed replied reply request required rescue rescued resigned resolve resolved respected respond restless retrained returned reviewed reward " +
    "rewarded rewarding rolled routinely sadly save saved scanned scarcely scared schools scold scope score scored scores screened searched seat " +
    "seated secondly sections seek seen seldom select sending sensitive separate serve served settled seventh several shabash sharpened " +
    "sheltered shift shook shortly shout showed showing sign signed similarly simply sincerely sincerity situation sixth skill sleep slowly smart smile " +
    "smiled socially soft softly solve solved somebody someday somehow something sometime somewhere soothe sorry sort special specifically spend spent spill " +
    "splendid spoke spoken spotted stand status stayed steadily steer step steps stick stood stopped strangely strength strengthened strengths stress " +
    "strictly strike strong strongly struggle struggled struggles studied studious succeed suddenly suggest suggestion suggestions summary superb superbly " +
    "supervise supplied supply supporting surely surprised surprisingly suspect swap sweet talents talkative tall target targets taught teach teaching teams " +
    "teamwork tease telephoned telling temporarily tenth terrific thanked thankful thankfully thanking thereafter thing think thinking thirdly thought " +
    "thrilled tidy timid tiny tired tonight topic topics touch touched toward trace trained training transfer transferred treat tremendous " +
    "tries trouble trustee truthful turn turned tutored twice university unlike update upset urge used venue versatile viewed visited wait wake walk " +
    "walks wanting warm warmly warned wash washed watched watching wave weakness weaknesses wear welcome welcomed whereas wherever whom whose wing " +
    "wished woke won worried worry wow yay younger youngest zealous"
  ).split(" "),
);

/**
 * Everyday words that people are called too, or that a name is written as when it is heard ("Meet Patel", "Kashmir
 * Singh", "Kumar Dash"). They are not asked about, but beside a name they may be the other half of somebody's: in
 * "Bharat Kumar sang" no Kunal is offered for "Kumar". English names that begin a teacher's sentence far more often than
 * a name (Hope, Will, Young) stay everyday words.
 */
export const ALSO_NAMES: ReadonlySet<string> = new Set(
  "bath bharat bible dash gala happy hangsing karma kashmir keishing khating lovely mark meet metal moon more mutual nil power rahat remain root san santa sing summit than tamil tating taying tsering tshering visual".split(" "),
);
