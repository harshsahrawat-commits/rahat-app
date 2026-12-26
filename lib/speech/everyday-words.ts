// Everyday words a teacher may say, capitalised, in a remark or a mark's note that are a small slip from a child's
// name: "Sunday" and Sundar, "Marathi" and Maruti, "Rather" and Rathore, "Summit" and Sumit. A box a teacher speaks
// into never writes one of them as a name (./name-spelling.ts), because a remark goes to the family and a name put
// in place of a day or a subject is a wrong sentence (the review of #1586, 22 December 2026). The slips that matter
// were found by comparing the ten thousand commonest English words, capitalised, with 363 common Indian first names
// and surnames: what came within a slip is listed below, with the days, months, languages, subjects and places a
// remark names. A word found later is added here, with a sentence in ./name-spelling.test.ts.
//
// Lower case; a heard word is compared as it is written, its case aside. A word that is also a child's name (Das,
// Isha, Raksha) is never listed: such a word is the child's name and stays as it is. Pure data.

const PLACES = [
  "india", "bharat", "nepal", "bhutan", "america", "england", "britain", "china", "japan", "russia", "france",
  "germany", "australia", "canada", "africa", "asia", "europe", "dubai", "usa", "mexico",
  "andhra", "pradesh", "arunachal", "assam", "bihar", "chhattisgarh", "goa", "gujarat", "haryana", "himachal",
  "jharkhand", "karnataka", "kerala", "madhya", "maharashtra", "manipur", "meghalaya", "mizoram", "nagaland", "odisha",
  "orissa", "punjab", "rajasthan", "sikkim", "nadu", "telangana", "tripura", "uttar", "uttarakhand", "bengal", "delhi",
  "kashmir", "ladakh", "puducherry", "chandigarh", "mumbai", "bombay", "chennai", "madras", "kolkata", "calcutta",
  "bengaluru", "bangalore", "hyderabad", "pune", "jaipur", "lucknow", "patna", "bhopal", "indore", "nagpur", "surat",
  "ahmedabad", "kanpur", "agra", "varanasi", "noida", "gurgaon", "gurugram",
  "northeast", "southeast", "northwest", "southwest",
];

export const EVERYDAY_WORDS: ReadonlySet<string> = new Set([
  // Days and months.
  "sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday",
  "january", "february", "march", "april", "june", "july", "august", "september", "october", "november", "december",
  // Languages.
  "hindi", "english", "marathi", "tamil", "telugu", "kannada", "malayalam", "bengali", "bangla", "gujarati", "punjabi",
  "urdu", "sanskrit", "odia", "oriya", "assamese", "konkani", "manipuri", "nepali", "sindhi", "kashmiri", "french",
  "german", "spanish", "japanese", "chinese", "arabic", "korean",
  // Subjects and school words.
  "maths", "math", "mathematics", "science", "physics", "chemistry", "biology", "history", "geography", "civics",
  "economics", "commerce", "accountancy", "accounts", "computer", "computers", "drawing", "music", "dance", "sports",
  "games", "yoga", "grammar", "literature", "algebra", "geometry", "teacher", "principal", "madam", "sir",
  ...PLACES,
  // Festivals.
  "diwali", "holi", "eid", "christmas", "dussehra", "navratri", "pongal", "onam", "lohri",
  // Family.
  "mother", "father", "sister", "brother", "mummy", "papa", "daddy", "grandmother", "grandfather",
  // English words a slip from a common name (the comparison above).
  "good", "full", "part", "using", "power", "teen", "week", "meet", "wish", "rather", "summer", "metal", "visual",
  "bible", "nation", "root", "santa", "remain", "bath", "moon", "tea", "seeing", "thin", "mutual", "summit", "sing",
  "motel", "bubble", "relate", "bat", "fool", "notion", "dash", "nil", "karma", "latest", "protest", "arena", "bikes",
  "san", "wed",
  // Short words that often begin a sentence just before a name ("As Meeta said", "In Nikil's notebook"): never the
  // first half of a name heard as two words, so "As Meeta" beside Asmita and Mita is Mita (the review of #1586).
  "as", "is", "in", "on", "an", "at", "it", "if", "he", "has", "his", "her", "so", "we", "my", "up", "per",
  // The app's own name, which a teacher may say in a remark ("Rahat" is no Rohit). A child called Rahat keeps it
  // anyway, because a name the page knows is never changed.
  "rahat",
]);

/** Whether a word, as heard, is an everyday word listed here. */
export function everydayWord(word: string): boolean {
  return EVERYDAY_WORDS.has(word.toLowerCase());
}

const TOWNS: ReadonlySet<string> = new Set(PLACES);

/** Whether a word is a town, a state or a country listed here, which a zoo or a cup may be named after: "Delhi Zoo". */
export function aTown(word: string): boolean {
  return TOWNS.has(word.toLowerCase());
}

/** Of these, what people are called as well: "Bharat Mall", "Kashmir Hill" and "Punjab Singh" may be somebody's name. */
const NAMESAKES: ReadonlySet<string> = new Set("bharat kashmir punjab nepal bhopal surat himachal japan china asia india tripura".split(" "));

/** Whether a town, a state or a country listed here is also what people are called. */
export function namesakeOfATown(word: string): boolean {
  return NAMESAKES.has(word.toLowerCase());
}
