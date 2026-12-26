// Children's names that are each a name of its own although a small slip apart from another name here: Vinay and
// Vijay, Varun and Tarun, Karan and Kiran, Ankit and Ankita. When the speech service writes one of them and the
// child in the Section has another, the teacher may well have said a different child's name, so Rahat asks which
// child is meant, even when only one child fits, on the marks sheet, on the class attendance page and in the Rahat
// bar alike (settled for #1550 on 22 December 2026, after the review of #1544 found "Vijay forty" given to Vinay).
// A name kept here is never taken as a slip for a name it is not written with.
//
// Each entry is one name; a slash joins the ways of writing that one name ("Shweta/Sweta", "Atharv/Atharva"),
// which still pass as a slip when only one child fits. A pair found that should ask is added here, both names,
// with a row in the shared table (./name-pairs.test.ts). Pure data: the rule that reads it is in ./spoken-marks.ts.

export const DIFFERENT_NAMES: readonly string[] = [
  // Found in the review of #1544 (22 December 2026).
  "Vinay", "Vijay",
  "Varun", "Tarun",
  "Karan", "Kiran",
  "Vihaan", "Vivaan",
  "Ananya", "Anaya",
  "Kavya", "Navya",
  "Ishaan/Ishan", "Ishani",
  // A name, and the name of the bar a teacher speaks to ("Rahat, mark Aarav absent"): never a slip for Rajat or Rohit.
  "Rahat",
  // Common names a slip apart from another common name, and the ways of writing one name among them.
  "Mohit", "Rohit",
  "Mohan", "Rohan", "Sohan",
  "Rakesh", "Rajesh", "Ramesh",
  "Ritesh", "Mitesh", "Nitesh", "Nitish",
  "Pranav", "Pranay",
  "Rahul", "Rahil", "Sahil",
  "Sachin", "Sachit",
  "Samar", "Sameer/Samir",
  "Siddharth/Sidharth", "Siddhant",
  "Sumit", "Sumita", "Sunita", "Smita/Smitha", "Anita", "Anika", "Anvita", "Amita",
  "Ankit", "Ankita", "Nikita",
  "Deepak", "Deepika",
  "Harsh", "Harsha", "Aarush", "Ayush/Aayush",
  "Harshit", "Harshita",
  "Ishita", "Ishika",
  "Kamal", "Komal",
  "Manish", "Manisha", "Tanish", "Tanisha",
  "Kartik/Karthik", "Kartika/Karthika", "Kritika", "Ritika/Rithika", "Radhika", "Ruchika",
  "Lalit", "Lalita",
  "Rupal", "Rupali", "Sonal", "Sonali", "Sunil",
  "Shlok", "Shloka",
  "Nayan", "Nayana",
  "Neeraj", "Viraj",
  "Vishal", "Vaishali",
  "Saanvi/Sanvi", "Tanvi",
  "Riddhi/Ridhi", "Siddhi/Sidhi", "Rishi",
  "Prisha", "Trisha",
  "Nisha", "Disha",
  "Shreya", "Shriya",
  "Shweta/Sweta", "Swati",
  "Sanjana", "Anjana",
  "Atharv/Atharva",
  "Shaurya/Shourya",
  "Mohammed/Mohammad/Muhammad/Muhammed",
  "Ahmed/Ahmad",
  "Aadhya/Aadya",
  "Sonia/Sonya",
  "Rachna/Rachana",
  "Srishti/Shristi",
  // Longer names a slip and a half apart, each a name of its own, found by comparing common long names after the
  // review of #1586 (22 December 2026), and the ways of writing one of them.
  "Narendra", "Surendra", "Virendra", "Ravindra", "Rajendra", "Gajendra", "Mahendra",
  "Rajkumar", "Ramkumar",
  "Ramakrishna", "Radhakrishna", "Balakrishna",
  "Satyanarayan", "Suryanarayan",
  "Jayalakshmi", "Vijayalakshmi",
  "Jayashree", "Vijayashree",
  "Rajeshwari", "Rameshwari", "Maheshwari", "Parameshwari",
  "Gnaneshwari", "Dhaneshwari",
  "Ramanathan", "Somanathan",
  "Venkatesh", "Venkatesan",
  "Nishant", "Sushant",
  "Priyansh", "Reyansh",
  "Divyansh", "Divyanshi", "Devansh",
  "Prasanna", "Prasanth/Prashant",
  "Vasant", "Vasanthi",
  // Names of their own a small slip from another common name, found by comparing about 400 common names after round 2
  // of the review of #1586 (22 December 2026): "Harpreet 40" with only a Gurpreet, "Indira Gandhi" with an Indra.
  "Harpreet", "Gurpreet",
  "Indira", "Indra",
  "Rehan", "Rehana",
  "Rekha", "Rakhi",
  "Sandeep", "Mandeep", "Amandeep",
  "Imran", "Simran",
  "Chetan", "Chetna",
  "Arshad", "Irshad",
  "Vandana", "Chandana", "Chandan", "Chandni",
  "Raina", "Naina",
  "Kriti", "Kirti/Keerthi", "Preeti/Priti/Preethi",
  "Kamran", "Harish", "Hitesh", "Aniket", "Shreyas", "Sonam", "Kajal", "Kamala", "Sania", "Varsha", "Ayesha",
];
