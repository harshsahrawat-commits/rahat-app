/**
 * Made-up books for the by-hand paid comparison only (`npm run
 * bookphotos:read`, photo-reader.live.test.ts). Nothing in the app imports
 * this file. All but one title and every publisher are invented, so a model
 * has to read the photo and cannot know the answer; "The Blue Umbrella" is
 * the plan's own example, in English and in Hindi.
 *
 * Each is drawn as the photo a person at the counter would take: the front of
 * a book on a desk, straight or tilted, dim, with a shine across it or a
 * thumb on its edge. The words that are not the title or the author are the
 * traps a real book sets: a publisher, a series, an illustrator, a foreword,
 * a prize, a subtitle.
 */

type Look = "straight" | "tilted" | "dim" | "shine" | "thumb" | "far";

export type PhotoBook = {
  slug: string;
  about: string;
  language: "English" | "Hindi" | "both" | "none";
  look: Look;
  /** null when the photo shows no book. */
  expected: { title: string; author: string } | null;
  html: string;
};

type Words = { top?: string; title: string; titleSize?: number; under?: string; by?: string; low?: string; press?: string; ground: string; ink: string; serif?: boolean };

const LOOKS: Record<Look, { book: string; over: string }> = {
  straight: { book: "rotate(1deg)", over: "" },
  tilted: { book: "rotate(-13deg) scale(.92)", over: "" },
  dim: { book: "rotate(3deg)", over: '<div style="position:absolute;inset:0;background:rgba(8,8,16,.62)"></div>' },
  shine: { book: "rotate(-3deg)", over: '<div style="position:absolute;inset:0;background:linear-gradient(118deg,transparent 30%,rgba(255,255,255,.8) 42%,rgba(255,255,255,.72) 47%,transparent 60%)"></div>' },
  thumb: { book: "rotate(4deg)", over: '<div style="position:absolute;left:-60px;top:1080px;width:330px;height:210px;border-radius:50%;background:#b98260;transform:rotate(-18deg)"></div>' },
  far: { book: "rotate(-5deg) scale(.5)", over: "" },
};

const page = (inside: string, look: Look) =>
  `<!doctype html><html><head><meta charset="utf-8"><style>/*FONT-FACES*/
*{box-sizing:border-box}html,body{margin:0;width:1240px;height:1754px;overflow:hidden}
body{position:relative;background:repeating-linear-gradient(92deg,#8a6a49 0 34px,#7f6042 34px 70px);font-family:"Carlito","Noto Sans Devanagari",sans-serif}
</style></head><body><div style="position:absolute;left:170px;top:210px;width:900px;height:1320px;transform:${LOOKS[look].book};box-shadow:0 30px 70px rgba(0,0,0,.55)">${inside}</div>${LOOKS[look].over}</body></html>`;

const front = (w: Words) =>
  `<div style="height:100%;padding:70px;display:flex;flex-direction:column;align-items:center;text-align:center;background:${w.ground};color:${w.ink}">
<div style="font-size:30px;min-height:90px">${w.top ?? ""}</div>
<div style="font-size:${w.titleSize ?? 104}px;line-height:1.15;font-weight:700">${w.title}</div>
<div style="font-size:36px;margin-top:26px">${w.under ?? ""}</div>
<div style="flex:1;display:flex;align-items:center"><div style="width:330px;height:330px;border-radius:50%;border:16px solid ${w.ink};opacity:.55"></div></div>
<div style="font-size:52px;font-weight:700">${w.by ?? ""}</div>
<div style="font-size:30px;margin-top:20px">${w.low ?? ""}</div>
<div style="font-size:28px;margin-top:34px;letter-spacing:3px">${w.press ?? ""}</div></div>`;

const book = (slug: string, about: string, language: PhotoBook["language"], look: Look, title: string, author: string, words: Words): PhotoBook => ({
  slug,
  about,
  language,
  look,
  expected: { title, author },
  html: page(front(words), look),
});

export const PHOTO_BOOKS: readonly PhotoBook[] = [
  book("blue-umbrella", "The plan's own example, held straight", "English", "straight", "The Blue Umbrella", "Ruskin Bond", { title: "THE BLUE UMBRELLA", by: "RUSKIN BOND", press: "KITE HILL BOOKS", ground: "#dfeaf5", ink: "#17407a" }),
  book("lanterns", "Tilted, with an illustrator who is not the author", "English", "tilted", "Lanterns over Sagarpur", "Meera Vaidya", { title: "Lanterns over Sagarpur", by: "Meera Vaidya", low: "Illustrated by Tashi Norbu", press: "Peepal Tree House", ground: "#2b1d4f", ink: "#f6d77a" }),
  book("clockmaker", "A series name and a prize above the title", "English", "straight", "The Clockmaker's Goat", "Arvind Pillai", { top: "THE TINKER LANE SERIES · BOOK 3", title: "The Clockmaker's Goat", under: "Winner of the Silver Leaf Prize", by: "Arvind Pillai", press: "BANYAN & REED", ground: "#f2e3c4", ink: "#5a2c17" }),
  book("maths-six", "A textbook with a class number and no author", "English", "straight", "Number Trails, Class 6", "", { title: "NUMBER TRAILS", under: "Textbook of Mathematics for Class 6", press: "SARAS EDUCATION BOARD", ground: "#e8f3e4", ink: "#1f5a35" }),
  book("two-writers", "Two writers", "English", "dim", "Rivers That Remember", "Farah Siddiqui, Joseph Kurian", { title: "Rivers That Remember", by: "Farah Siddiqui<br>Joseph Kurian", press: "MONSOON PRESS", ground: "#d4ecee", ink: "#0d4a55" }),
  book("foreword", "A foreword by someone better printed than most authors", "English", "shine", "A Pocketful of Comets", "Leela Thomas", { title: "A Pocketful of Comets", by: "Leela Thomas", low: "With a foreword by Dr Harish Menon", press: "NIGHT SKY BOOKS", ground: "#101b3d", ink: "#eef2ff" }),
  book("subtitle", "A long subtitle", "English", "thumb", "Salt", "Imran Qureshi", { title: "SALT", titleSize: 190, under: "How a small white stone built roads, kings and kitchens", by: "Imran Qureshi", press: "OXBOW STREET", ground: "#f7f7f2", ink: "#222222" }),
  book("small-far", "Held far from the camera", "English", "far", "The Night Train to Bhuj", "Kavita Rao", { title: "The Night Train to Bhuj", by: "Kavita Rao", press: "PLATFORM NINE", ground: "#7a1f1f", ink: "#fff1d6" }),
  book("translated", "A translator beside the author", "English", "tilted", "The Weaver's Daughter", "Subhash Ghoshal", { title: "The Weaver's Daughter", by: "Subhash Ghoshal", low: "Translated from Bengali by Ruma Sen", press: "LOOM & LETTER", ground: "#f4d9d0", ink: "#6b1f35" }),
  book("volume", "A volume number that tells it from its companion", "English", "dim", "Tales of the Tide, Volume 2", "Nandini Dsouza", { title: "Tales of the Tide", under: "VOLUME 2", by: "Nandini Dsouza", press: "HARBOUR BOOKS", ground: "#c9e2f2", ink: "#123a5c" }),
  book("reviewer", "A reviewer's praise with a name under it", "English", "shine", "Grandmother's Bicycle", "Sunil Achrekar", { top: "\u201cI could not put it down.\u201d Rohit Bhalla", title: "Grandmother's Bicycle", by: "Sunil Achrekar", press: "SPOKE PRESS", ground: "#fbe6a2", ink: "#3d2a05" }),
  book("initials", "An author with initials", "English", "thumb", "The Mango Thief of Malur", "K. V. Raghunathan", { title: "The Mango Thief of Malur", by: "K. V. Raghunathan", press: "VERANDAH BOOKS", ground: "#ffe9d1", ink: "#8a3b00" }),

  book("neeli-chhatri", "The plan's own example in Hindi", "Hindi", "straight", "नीली छतरी", "रस्किन बॉन्ड", { title: "नीली छतरी", by: "रस्किन बॉन्ड", press: "पतंग प्रकाशन", ground: "#dfeaf5", ink: "#17407a" }),
  book("chand-ka-kurta", "A Hindi book, tilted", "Hindi", "tilted", "चाँद की सीढ़ी", "मीरा वैद्य", { title: "चाँद की सीढ़ी", by: "मीरा वैद्य", press: "पीपल प्रकाशन", ground: "#1d2450", ink: "#ffe08a" }),
  book("lekhak", "The word for author before the name", "Hindi", "straight", "पहाड़ का डाकघर", "सुरेश नौटियाल", { title: "पहाड़ का डाकघर", by: "लेखक: सुरेश नौटियाल", press: "हिमशिखर बुक्स", ground: "#e4f0df", ink: "#28502a" }),
  book("hindi-text", "A Hindi textbook with a class number and no author", "Hindi", "straight", "शब्द सरिता, कक्षा 5", "", { title: "शब्द सरिता", under: "कक्षा 5 के लिए हिंदी की पाठ्यपुस्तक", press: "सरस शिक्षा मंडल", ground: "#fdebd3", ink: "#7a2f0b" }),
  book("hindi-dim", "A Hindi book in poor light", "Hindi", "dim", "खोई हुई घंटी", "अनिल त्रिवेदी", { title: "खोई हुई घंटी", by: "अनिल त्रिवेदी", press: "दीपशिखा प्रकाशन", ground: "#f1dcec", ink: "#5a1c4c" }),
  book("hindi-shine", "A Hindi book with a shine across it", "Hindi", "shine", "रेत के जहाज़", "फ़राह सिद्दीक़ी", { title: "रेत के जहाज़", by: "फ़राह सिद्दीक़ी", press: "मरुधर बुक्स", ground: "#e2b56b", ink: "#3f2205" }),
  book("hindi-series", "A Hindi series name and an illustrator", "Hindi", "thumb", "बुलबुल और बादल", "कविता राव", { top: "मेरी पहली कहानियाँ · भाग 4", title: "बुलबुल और बादल", by: "कविता राव", low: "चित्र: ताशी नोरबू", press: "किलकारी प्रकाशन", ground: "#cfeaf6", ink: "#0f4b63" }),
  book("hindi-two", "Two writers in Hindi", "Hindi", "tilted", "नदी की चिट्ठियाँ", "नंदिनी डिसूज़ा, जोसेफ़ कुरियन", { title: "नदी की चिट्ठियाँ", by: "नंदिनी डिसूज़ा<br>जोसेफ़ कुरियन", press: "मानसून प्रकाशन", ground: "#d8efe6", ink: "#0e5140" }),
  book("hindi-far", "A Hindi book far from the camera", "Hindi", "far", "आख़िरी तांगा", "इमरान क़ुरैशी", { title: "आख़िरी तांगा", by: "इमरान क़ुरैशी", press: "गली नंबर नौ", ground: "#6b1f1f", ink: "#fff0d8" }),

  book("both-scripts", "A Hindi title in large letters with the English one small under it", "both", "straight", "जादुई कुआँ", "लीला थॉमस", { title: "जादुई कुआँ", titleSize: 130, under: "The Magic Well", by: "लीला थॉमस", press: "दो भाषा बुक्स", ground: "#efe6fb", ink: "#3c2370" }),

  {
    slug: "id-card",
    about: "A bus pass in place of a book",
    language: "none",
    look: "straight",
    expected: null,
    html: page('<div style="margin-top:330px;height:560px;border-radius:34px;background:#fff;padding:56px;color:#1b2a41"><div style="font-size:54px;font-weight:700">SCHOOL BUS PASS</div><div style="font-size:40px;margin-top:40px;line-height:1.7">Route 4 · Stop: Lake Road<br>Valid until 31 March 2027<br>Seat 12</div></div>', "straight"),
  },
  {
    slug: "timetable",
    about: "A printed bell timing sheet in place of a book",
    language: "none",
    look: "tilted",
    expected: null,
    html: page(`<div style="height:100%;background:#fff;padding:70px;color:#222;font-size:40px;line-height:2"><b>Bell timings</b><br>${["8:00 Assembly", "8:20 Period 1", "9:00 Period 2", "9:40 Period 3", "10:20 Break", "10:40 Period 4"].join("<br>")}</div>`, "tilted"),
  },
];

/** The same words, whatever their capitals, marks or spaces; the script must be the book's own. */
export const sameWords = (read: string, right: string) => {
  const plain = (text: string) => text.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();
  return plain(read) === plain(right);
};
