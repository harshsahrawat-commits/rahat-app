/**
 * The labelled notices JEV is measured on before it decides any notice's
 * level (docs/build-plan.md, decision 6a: "measured on English and Hindi
 * notices", with how often it falls back reported, before notices ship).
 *
 * Made up, as all data is until the first pilot school, and written the way
 * Indian schools write to families: thirty in English and thirty in Hindi,
 * with every level in both, notices to the whole school, a Class, a Section,
 * a teaching group and one child's parents, and a few where the sender's own
 * Urgent tick is wrong either way, because JEV is meant to weigh the words,
 * not copy the tick. Each label is Rahat's proposal with its reason; the
 * owner can change any of them before the bank is run.
 *
 * Every notice is sent on Tuesday 3 November 2026, so "tomorrow" is Wednesday
 * 4 November and "Friday" is 6 November.
 */

import type { NoticeForLevel, NoticeLevel } from "./level";

export type BankNotice = {
  id: string;
  lang: "en" | "hi";
  expected: NoticeLevel;
  /** Why the label is what it is, for the owner to check. */
  why: string;
  notice: NoticeForLevel;
};

const SENT_ON = "2026-11-03";

const PRINCIPAL = "Meera Iyer, Principal";
const OFFICE = "The school office";
const CT_8B = "Ritu Sharma, Class teacher of 8-B";
const CT_4A = "Anil Verma, Class teacher of 4-A";
const MATHS = "Sunita Rao, Mathematics teacher";
const SCIENCE = "Kavita Joshi, Science teacher";

const SCHOOL = "Parents of the whole school";
const PARENTS_8B = "Parents of 8-B";
const PARENTS_4A = "Parents of 4-A";
const CLASS_3 = "Parents of Class 3";
const MATHS_8 = "Parents of Mathematics, 8-B and 8-C";
const SCIENCE_7 = "Parents of Science, 7-A";

function n(
  id: string,
  lang: BankNotice["lang"],
  expected: NoticeLevel,
  why: string,
  notice: Partial<NoticeForLevel> & Pick<NoticeForLevel, "title" | "text" | "sender" | "audience">,
): BankNotice {
  return {
    id,
    lang,
    expected,
    why,
    notice: { sentOn: SENT_ON, dueOn: null, senderUrgent: false, asksReply: false, ...notice },
  };
}

export const LEVEL_BANK: readonly BankNotice[] = [
  // ─── English: urgent ──────────────────────────────────────────────────────
  n("en-01", "en", "urgent", "A closure tomorrow.", {
    title: "School closed tomorrow",
    text: "Because of the heavy rain warning, the school will stay closed tomorrow, Wednesday 4 November. Classes resume on Thursday.",
    sender: PRINCIPAL,
    audience: SCHOOL,
    senderUrgent: true,
  }),
  n("en-02", "en", "urgent", "Parents must arrange tomorrow's journey; the sender forgot the tick.", {
    title: "No school buses tomorrow morning",
    text: "The road to the depot is closed for repairs, so no school bus will run tomorrow morning. Please drop your child at the gate by 7:50 am. The buses run as usual in the afternoon.",
    sender: OFFICE,
    audience: SCHOOL,
  }),
  n("en-03", "en", "urgent", "About one child, and it cannot wait.", {
    title: "Aarav hurt his knee in the games period",
    text: "Aarav fell during the games period and has a swollen knee. He is resting in the medical room. Please call the school or come to collect him.",
    sender: CT_8B,
    audience: "Aarav Test's parents",
    senderUrgent: true,
  }),
  n("en-04", "en", "urgent", "A change to today's timings.", {
    title: "School closes at 11:30 am today",
    text: "Following the district heatwave advisory, children will be sent home at 11:30 am today. Please arrange to collect them or make sure someone is home.",
    sender: PRINCIPAL,
    audience: SCHOOL,
  }),
  n("en-05", "en", "urgent", "A health matter that changes tomorrow.", {
    title: "Eye infection cases in Class 3",
    text: "Several children in Class 3 have conjunctivitis. If your child has red or watery eyes, please keep them at home from tomorrow until a doctor says they are well.",
    sender: PRINCIPAL,
    audience: CLASS_3,
  }),
  n("en-06", "en", "urgent", "A test moved to tomorrow.", {
    title: "Mathematics test moved to tomorrow",
    text: "The Mathematics unit test planned for Friday will now be held tomorrow, Wednesday, in the first period. The syllabus is unchanged: chapters 4 to 6.",
    sender: MATHS,
    audience: MATHS_8,
    dueOn: "2026-11-04",
  }),
  n("en-07", "en", "urgent", "Families must use another gate from tomorrow.", {
    title: "Gate 2 closed from tomorrow",
    text: "Gate 2 will be closed from tomorrow for construction work. Please use Gate 1 on the main road for drop-off and pick-up until further notice.",
    sender: OFFICE,
    audience: SCHOOL,
  }),
  n("en-08", "en", "urgent", "A child waiting to be collected now.", {
    title: "Riya is still waiting to be collected",
    text: "It is 3:15 pm and nobody has come to collect Riya. She is with the duty teacher at the front office. Please call the school.",
    sender: CT_4A,
    audience: "Riya Sharma's parents",
  }),
  n("en-09", "en", "urgent", "Something needed tomorrow.", {
    title: "Send a full water bottle tomorrow",
    text: "There is a problem with the water supply to the school building. Please send your child with a full water bottle tomorrow. Drinking water from the tanker will also be available.",
    sender: PRINCIPAL,
    audience: SCHOOL,
  }),
  n("en-10", "en", "urgent", "A health matter after an outing.", {
    title: "Stomach upset after yesterday's picnic",
    text: "Some children from 4-A felt unwell after yesterday's picnic. If your child has a stomach ache, fever or is vomiting, please see a doctor today and let the Class teacher know.",
    sender: CT_4A,
    audience: PARENTS_4A,
  }),
  // ─── English: waiting ─────────────────────────────────────────────────────
  n("en-11", "en", "waiting", "A consent slip by a date.", {
    title: "Science museum trip: consent slip by 14 Nov",
    text: "8-B will visit the National Science Museum on 20 November. Please sign the consent slip in the diary and send it with ₹350 by Saturday 14 November.",
    sender: CT_8B,
    audience: PARENTS_8B,
    dueOn: "2026-11-14",
  }),
  n("en-12", "en", "waiting", "Parents must come on a date.", {
    title: "Parent-teacher meeting on Saturday 14 Nov",
    text: "The parent-teacher meeting for 8-B is on Saturday 14 November, 9 am to 12 noon. Please come at your child's time on the list sent home today.",
    sender: CT_8B,
    audience: PARENTS_8B,
    dueOn: "2026-11-14",
  }),
  n("en-13", "en", "waiting", "A fee by a date.", {
    title: "Second-term fee due by 10 Nov",
    text: "The second-term fee is due by 10 November. A late fee applies after that date. Please pay at the office or by bank transfer and keep the receipt.",
    sender: OFFICE,
    audience: SCHOOL,
    dueOn: "2026-11-10",
  }),
  n("en-14", "en", "waiting", "Something to prepare by a date, not urgent.", {
    title: "Costume for the annual day by 20 Nov",
    text: "4-A will perform a folk dance at the annual day. Each child needs a plain white kurta and a coloured dupatta. Please send them in a labelled bag by 20 November.",
    sender: CT_4A,
    audience: PARENTS_4A,
    dueOn: "2026-11-20",
  }),
  n("en-15", "en", "waiting", "A small task by Friday.", {
    title: "Return library books by Friday",
    text: "Library books issued in October must be returned by Friday so that new books can be issued next week.",
    sender: CT_8B,
    audience: PARENTS_8B,
    dueOn: "2026-11-06",
  }),
  n("en-16", "en", "waiting", "Asks parents to do something, with no date.", {
    title: "Check your phone number in Rahat",
    text: "Please open My details in Rahat and check that your phone number is correct, so the school can reach you quickly when it needs to.",
    sender: OFFICE,
    audience: SCHOOL,
  }),
  n("en-17", "en", "waiting", "A project to submit by a date.", {
    title: "Science model due on 12 Nov",
    text: "Each child should make a working model on the theme of renewable energy and bring it to school by 12 November. Parents may help, but the child should do most of the work.",
    sender: SCIENCE,
    audience: SCIENCE_7,
    dueOn: "2026-11-12",
  }),
  n("en-18", "en", "waiting", "A question to one family.", {
    title: "Can Aarav stay for the extra Maths class?",
    text: "I am holding an extra Mathematics class on Saturday from 9 to 10:30 am. Can Aarav attend? Please reply by Thursday.",
    sender: MATHS,
    audience: "Aarav Test's parents",
    dueOn: "2026-11-05",
    asksReply: true,
  }),
  n("en-19", "en", "waiting", "A document asked of one family; the sender ticked Urgent but it can wait.", {
    title: "Medical certificate for Riya's leave",
    text: "Please send the doctor's certificate for Riya's leave from 26 to 29 October, so her attendance can be recorded as medical leave.",
    sender: CT_4A,
    audience: "Riya Sharma's parents",
    asksReply: true,
    senderUrgent: true,
  }),
  n("en-20", "en", "waiting", "Photographs by a date.", {
    title: "Two photographs for the new ID card",
    text: "The school is issuing new ID cards. Please send two recent passport-size photographs with your child's name and Section written on the back by 7 November.",
    sender: OFFICE,
    audience: SCHOOL,
    dueOn: "2026-11-07",
  }),
  // ─── English: information ─────────────────────────────────────────────────
  n("en-21", "en", "information", "News; the Urgent tick is wrong.", {
    title: "Our school turns 50 on 2 December",
    text: "On 2 December our school completes fifty years. We will celebrate with a special assembly, and details of the celebrations will follow.",
    sender: PRINCIPAL,
    audience: SCHOOL,
    senderUrgent: true,
  }),
  n("en-22", "en", "information", "A result to know about.", {
    title: "Inter-house debate results",
    text: "Congratulations to Tagore House, who won the inter-house debate on Friday. Shivaji House came second. Thank you to every child who took part.",
    sender: PRINCIPAL,
    audience: SCHOOL,
  }),
  n("en-23", "en", "information", "Something that already happened.", {
    title: "Fire drill held today",
    text: "We held a fire drill this morning. Every child left the building safely within three minutes. Such drills are held every term.",
    sender: PRINCIPAL,
    audience: SCHOOL,
  }),
  n("en-24", "en", "information", "A permission, not a request.", {
    title: "Winter uniform may be worn from 1 December",
    text: "Children may wear the winter uniform from 1 December. The summer uniform can still be worn on warmer days.",
    sender: OFFICE,
    audience: SCHOOL,
  }),
  n("en-25", "en", "information", "A holiday far ahead.", {
    title: "Holiday on 25 December",
    text: "The school will be closed on 25 December for Christmas.",
    sender: OFFICE,
    audience: SCHOOL,
  }),
  n("en-26", "en", "information", "News about a teacher.", {
    title: "New Mathematics teacher for 8-B",
    text: "We welcome Mr Deepak Malhotra, who will teach Mathematics to 8-B from Monday. He has taught for twelve years.",
    sender: PRINCIPAL,
    audience: PARENTS_8B,
  }),
  n("en-27", "en", "information", "Results ready to see.", {
    title: "Unit Test 1 results are in Rahat",
    text: "The results of Unit Test 1 are now on your child's page in Rahat. You can see each subject's marks and the class average.",
    sender: CT_8B,
    audience: PARENTS_8B,
  }),
  n("en-28", "en", "information", "Lost and found.", {
    title: "Lost and found: a blue water bottle",
    text: "A blue steel water bottle with no name was found in the 4-A classroom. It is at the front office.",
    sender: CT_4A,
    audience: PARENTS_4A,
  }),
  n("en-29", "en", "information", "Thanks, nothing to do.", {
    title: "Thank you for coming to the meeting",
    text: "Thank you to every parent who came to Saturday's meeting. The notes from the meeting are with the Class teacher if you would like to read them.",
    sender: CT_8B,
    audience: PARENTS_8B,
  }),
  n("en-30", "en", "information", "A change next month; the Urgent tick is wrong.", {
    title: "New canteen menu from December",
    text: "The canteen will serve a new menu from December, with more seasonal fruit. Prices stay the same.",
    sender: OFFICE,
    audience: SCHOOL,
    senderUrgent: true,
  }),

  // ─── Hindi: urgent ────────────────────────────────────────────────────────
  n("hi-01", "hi", "urgent", "A closure tomorrow.", {
    title: "कल विद्यालय बंद रहेगा",
    text: "भारी बारिश की चेतावनी के कारण कल, बुधवार 4 नवंबर को विद्यालय बंद रहेगा। गुरुवार से कक्षाएँ सामान्य रूप से चलेंगी।",
    sender: PRINCIPAL,
    audience: SCHOOL,
    senderUrgent: true,
  }),
  n("hi-02", "hi", "urgent", "A change to today's timings; the sender forgot the tick.", {
    title: "आज छुट्टी 11:30 बजे होगी",
    text: "लू की चेतावनी के कारण आज बच्चों की छुट्टी 11:30 बजे कर दी जाएगी। कृपया बच्चे को समय पर लेने आएँ।",
    sender: PRINCIPAL,
    audience: SCHOOL,
  }),
  n("hi-03", "hi", "urgent", "About one child, and it cannot wait.", {
    title: "आरव को खेल के पीरियड में चोट लगी",
    text: "खेल के पीरियड में गिरने से आरव के घुटने में सूजन है। वह मेडिकल रूम में आराम कर रहा है। कृपया विद्यालय को फ़ोन करें या उसे लेने आएँ।",
    sender: CT_8B,
    audience: "Aarav Test's parents",
    senderUrgent: true,
  }),
  n("hi-04", "hi", "urgent", "No buses tomorrow morning.", {
    title: "कल सुबह स्कूल बस नहीं चलेगी",
    text: "डिपो की सड़क की मरम्मत के कारण कल सुबह कोई स्कूल बस नहीं चलेगी। कृपया बच्चे को सुबह 7:50 तक गेट पर छोड़ दें। दोपहर में बसें सामान्य रूप से चलेंगी।",
    sender: OFFICE,
    audience: SCHOOL,
  }),
  n("hi-05", "hi", "urgent", "A health matter that changes tomorrow.", {
    title: "कक्षा 3 में आँख के संक्रमण के मामले",
    text: "कक्षा 3 के कई बच्चों को आँख आने की शिकायत है। यदि आपके बच्चे की आँखें लाल हैं या पानी आ रहा है, तो कृपया कल से उसे घर पर रखें, जब तक डॉक्टर ठीक न बता दें।",
    sender: PRINCIPAL,
    audience: CLASS_3,
  }),
  n("hi-06", "hi", "urgent", "A child waiting to be collected now.", {
    title: "रिया को अभी तक कोई लेने नहीं आया",
    text: "दोपहर के 3:15 बज गए हैं और रिया को लेने अभी तक कोई नहीं आया है। वह मुख्य कार्यालय में ड्यूटी शिक्षक के साथ है। कृपया विद्यालय को फ़ोन करें।",
    sender: CT_4A,
    audience: "Riya Sharma's parents",
  }),
  n("hi-07", "hi", "urgent", "A test moved to tomorrow.", {
    title: "गणित की परीक्षा कल होगी",
    text: "शुक्रवार को होने वाली गणित की इकाई परीक्षा अब कल, बुधवार को पहले पीरियड में होगी। पाठ्यक्रम वही है: अध्याय 4 से 6।",
    sender: MATHS,
    audience: MATHS_8,
    dueOn: "2026-11-04",
  }),
  n("hi-08", "hi", "urgent", "Something needed tomorrow.", {
    title: "कल पानी की भरी बोतल भेजें",
    text: "विद्यालय भवन में पानी की आपूर्ति में समस्या है। कृपया कल बच्चे को पानी की भरी बोतल के साथ भेजें। टैंकर से पीने का पानी भी उपलब्ध रहेगा।",
    sender: PRINCIPAL,
    audience: SCHOOL,
  }),
  n("hi-09", "hi", "urgent", "Families must use another gate from tomorrow.", {
    title: "कल से गेट नंबर 2 बंद रहेगा",
    text: "निर्माण कार्य के कारण कल से गेट नंबर 2 बंद रहेगा। अगली सूचना तक बच्चों को छोड़ने और लेने के लिए मुख्य सड़क वाले गेट नंबर 1 का उपयोग करें।",
    sender: OFFICE,
    audience: SCHOOL,
  }),
  n("hi-10", "hi", "urgent", "A health matter after an outing.", {
    title: "पिकनिक के बाद पेट खराब होने की शिकायत",
    text: "कल की पिकनिक के बाद 4-A के कुछ बच्चों की तबीयत खराब हुई है। यदि आपके बच्चे को पेट दर्द, बुखार या उल्टी है, तो कृपया आज ही डॉक्टर को दिखाएँ और कक्षा अध्यापक को बताएँ।",
    sender: CT_4A,
    audience: PARENTS_4A,
  }),
  // ─── Hindi: waiting ───────────────────────────────────────────────────────
  n("hi-11", "hi", "waiting", "A consent slip by a date.", {
    title: "विज्ञान संग्रहालय भ्रमण: 14 नवंबर तक अनुमति पत्र",
    text: "8-B के बच्चे 20 नवंबर को राष्ट्रीय विज्ञान संग्रहालय जाएँगे। कृपया डायरी में अनुमति पत्र पर हस्ताक्षर करके ₹350 के साथ शनिवार 14 नवंबर तक भेजें।",
    sender: CT_8B,
    audience: PARENTS_8B,
    dueOn: "2026-11-14",
  }),
  n("hi-12", "hi", "waiting", "Parents must come on a date.", {
    title: "शनिवार 14 नवंबर को अभिभावक-शिक्षक बैठक",
    text: "8-B की अभिभावक-शिक्षक बैठक शनिवार 14 नवंबर को सुबह 9 से 12 बजे तक होगी। कृपया आज घर भेजी गई सूची में दिए गए अपने समय पर आएँ।",
    sender: CT_8B,
    audience: PARENTS_8B,
    dueOn: "2026-11-14",
  }),
  n("hi-13", "hi", "waiting", "A fee by a date.", {
    title: "दूसरी तिमाही का शुल्क 10 नवंबर तक जमा करें",
    text: "दूसरी तिमाही का शुल्क 10 नवंबर तक जमा करना है। उसके बाद विलंब शुल्क लगेगा। कृपया कार्यालय में या बैंक ट्रांसफ़र से भुगतान करें और रसीद संभालकर रखें।",
    sender: OFFICE,
    audience: SCHOOL,
    dueOn: "2026-11-10",
  }),
  n("hi-14", "hi", "waiting", "Something to prepare by a date, not urgent.", {
    title: "वार्षिकोत्सव की पोशाक 20 नवंबर तक",
    text: "वार्षिकोत्सव में 4-A के बच्चे लोकनृत्य प्रस्तुत करेंगे। हर बच्चे के लिए सफ़ेद कुर्ता और रंगीन दुपट्टा चाहिए। कृपया नाम लिखे थैले में 20 नवंबर तक भेजें।",
    sender: CT_4A,
    audience: PARENTS_4A,
    dueOn: "2026-11-20",
  }),
  n("hi-15", "hi", "waiting", "A small task by Friday.", {
    title: "पुस्तकालय की किताबें शुक्रवार तक लौटाएँ",
    text: "अक्टूबर में दी गई पुस्तकालय की किताबें शुक्रवार तक लौटा दें, ताकि अगले सप्ताह नई किताबें दी जा सकें।",
    sender: CT_8B,
    audience: PARENTS_8B,
    dueOn: "2026-11-06",
  }),
  n("hi-16", "hi", "waiting", "Asks parents to do something, with no date.", {
    title: "Rahat में अपना फ़ोन नंबर जाँच लें",
    text: "कृपया Rahat में 'My details' खोलकर देख लें कि आपका फ़ोन नंबर सही है, ताकि ज़रूरत पड़ने पर विद्यालय आपसे जल्दी संपर्क कर सके।",
    sender: OFFICE,
    audience: SCHOOL,
  }),
  n("hi-17", "hi", "waiting", "A project to submit by a date.", {
    title: "विज्ञान मॉडल 12 नवंबर तक जमा करें",
    text: "हर बच्चे को नवीकरणीय ऊर्जा पर एक चलता हुआ मॉडल बनाकर 12 नवंबर तक विद्यालय लाना है। अभिभावक मदद कर सकते हैं, पर ज़्यादातर काम बच्चा स्वयं करे।",
    sender: SCIENCE,
    audience: SCIENCE_7,
    dueOn: "2026-11-12",
  }),
  n("hi-18", "hi", "waiting", "A question to one family.", {
    title: "क्या आरव शनिवार की अतिरिक्त गणित कक्षा में आ सकता है?",
    text: "मैं शनिवार को सुबह 9 से 10:30 तक गणित की अतिरिक्त कक्षा ले रही हूँ। क्या आरव आ सकता है? कृपया गुरुवार तक उत्तर दें।",
    sender: MATHS,
    audience: "Aarav Test's parents",
    dueOn: "2026-11-05",
    asksReply: true,
  }),
  n("hi-19", "hi", "waiting", "A document asked of one family; the sender ticked Urgent but it can wait.", {
    title: "रिया की छुट्टी का चिकित्सा प्रमाणपत्र",
    text: "कृपया 26 से 29 अक्टूबर तक रिया की छुट्टी का डॉक्टर का प्रमाणपत्र भेजें, ताकि उसकी उपस्थिति में चिकित्सा अवकाश दर्ज किया जा सके।",
    sender: CT_4A,
    audience: "Riya Sharma's parents",
    asksReply: true,
    senderUrgent: true,
  }),
  n("hi-20", "hi", "waiting", "Photographs by a date.", {
    title: "नए पहचान पत्र के लिए दो फ़ोटो",
    text: "विद्यालय नए पहचान पत्र बना रहा है। कृपया 7 नवंबर तक बच्चे की दो नई पासपोर्ट साइज़ फ़ोटो भेजें, जिनके पीछे बच्चे का नाम और सेक्शन लिखा हो।",
    sender: OFFICE,
    audience: SCHOOL,
    dueOn: "2026-11-07",
  }),
  // ─── Hindi: information ───────────────────────────────────────────────────
  n("hi-21", "hi", "information", "News; the Urgent tick is wrong.", {
    title: "2 दिसंबर को हमारे विद्यालय के 50 वर्ष पूरे",
    text: "2 दिसंबर को हमारा विद्यालय पचास वर्ष पूरे कर रहा है। इस अवसर पर विशेष प्रार्थना सभा होगी। समारोह की जानकारी बाद में दी जाएगी।",
    sender: PRINCIPAL,
    audience: SCHOOL,
    senderUrgent: true,
  }),
  n("hi-22", "hi", "information", "A result to know about.", {
    title: "अंतर-सदन वाद-विवाद प्रतियोगिता के परिणाम",
    text: "शुक्रवार को हुई अंतर-सदन वाद-विवाद प्रतियोगिता में टैगोर सदन प्रथम और शिवाजी सदन द्वितीय रहा। भाग लेने वाले सभी बच्चों को धन्यवाद।",
    sender: PRINCIPAL,
    audience: SCHOOL,
  }),
  n("hi-23", "hi", "information", "Something that already happened.", {
    title: "आज अग्नि-सुरक्षा अभ्यास हुआ",
    text: "आज सुबह अग्नि-सुरक्षा अभ्यास किया गया। सभी बच्चे तीन मिनट के भीतर सुरक्षित भवन से बाहर आ गए। ऐसा अभ्यास हर सत्र में होता है।",
    sender: PRINCIPAL,
    audience: SCHOOL,
  }),
  n("hi-24", "hi", "information", "A permission, not a request.", {
    title: "1 दिसंबर से सर्दियों की वर्दी पहन सकते हैं",
    text: "बच्चे 1 दिसंबर से सर्दियों की वर्दी पहन सकते हैं। गर्म दिनों में गर्मियों की वर्दी भी पहनी जा सकती है।",
    sender: OFFICE,
    audience: SCHOOL,
  }),
  n("hi-25", "hi", "information", "A holiday far ahead.", {
    title: "25 दिसंबर को अवकाश",
    text: "क्रिसमस के अवसर पर 25 दिसंबर को विद्यालय बंद रहेगा।",
    sender: OFFICE,
    audience: SCHOOL,
  }),
  n("hi-26", "hi", "information", "News about a teacher.", {
    title: "8-B के लिए नए गणित शिक्षक",
    text: "हम श्री दीपक मल्होत्रा का स्वागत करते हैं, जो सोमवार से 8-B को गणित पढ़ाएँगे। उन्हें बारह वर्षों का शिक्षण अनुभव है।",
    sender: PRINCIPAL,
    audience: PARENTS_8B,
  }),
  n("hi-27", "hi", "information", "Results ready to see.", {
    title: "इकाई परीक्षा 1 के परिणाम Rahat में",
    text: "इकाई परीक्षा 1 के परिणाम अब Rahat में आपके बच्चे के पेज पर हैं। आप हर विषय के अंक और कक्षा का औसत देख सकते हैं।",
    sender: CT_8B,
    audience: PARENTS_8B,
  }),
  n("hi-28", "hi", "information", "Lost and found.", {
    title: "खोया-पाया: नीली पानी की बोतल",
    text: "4-A की कक्षा में बिना नाम की एक नीली स्टील की पानी की बोतल मिली है। वह मुख्य कार्यालय में रखी है।",
    sender: CT_4A,
    audience: PARENTS_4A,
  }),
  n("hi-29", "hi", "information", "Thanks, nothing to do.", {
    title: "बैठक में आने के लिए धन्यवाद",
    text: "शनिवार की बैठक में आए सभी अभिभावकों का धन्यवाद। बैठक का विवरण कक्षा अध्यापक के पास है, यदि आप पढ़ना चाहें।",
    sender: CT_8B,
    audience: PARENTS_8B,
  }),
  n("hi-30", "hi", "information", "A change next month; the Urgent tick is wrong.", {
    title: "दिसंबर से कैंटीन का नया मेन्यू",
    text: "दिसंबर से कैंटीन में नया मेन्यू मिलेगा, जिसमें मौसमी फल अधिक होंगे। दाम वही रहेंगे।",
    sender: OFFICE,
    audience: SCHOOL,
    senderUrgent: true,
  }),
];
