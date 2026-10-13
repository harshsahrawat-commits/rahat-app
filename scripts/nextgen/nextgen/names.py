"""Name pools for NextGen's fictional people, written in English letters only.

Rahat is English only (owner, 12 October 2026), so every name is in Latin
script. Surnames are grouped by the family's home language so families stay
coherent; common real-world spelling variants are kept for the alias and
"same person, different spelling" cases. No real person's profile is copied:
names are drawn independently and combined at random.
"""

# Home languages of NextGen families (a family fact; teaching is in English).
HOME_LANGUAGES = [
    ("Hindi", 52), ("Punjabi", 14), ("Urdu", 6), ("English", 4), ("Bengali", 4), ("Garhwali", 3),
    ("Marathi", 2), ("Tamil", 2), ("Malayalam", 3), ("Gujarati", 2), ("Sindhi", 2), ("Telugu", 2),
    ("Odia", 2), ("Rajasthani", 2),
]

SURNAMES = {
    "Hindi": ["Sharma", "Verma", "Gupta", "Agarwal", "Jain", "Mishra", "Pandey", "Tiwari", "Yadav", "Singh",
              "Chauhan", "Saxena", "Srivastava", "Kumar", "Goel", "Mittal", "Bansal", "Garg", "Tyagi",
              "Chaudhary", "Dixit", "Shukla", "Tripathi", "Dubey", "Bhardwaj", "Kaushik", "Rastogi", "Maurya",
              "Sinha", "Thakur"],
    "Punjabi": ["Arora", "Malhotra", "Kapoor", "Khanna", "Sethi", "Bhatia", "Chopra", "Ahuja", "Grover",
                "Sachdeva", "Gill", "Sandhu", "Dhillon", "Bedi", "Kohli", "Anand", "Talwar", "Walia"],
    "Urdu": ["Khan", "Ahmed", "Ansari", "Qureshi", "Siddiqui", "Hussain", "Rizvi", "Zaidi", "Farooqui", "Mirza"],
    "English": ["D'Souza", "Fernandes", "Mathew", "Joseph", "Thomas", "Lobo", "Pereira", "Rodrigues"],
    "Bengali": ["Banerjee", "Chatterjee", "Mukherjee", "Das", "Ghosh", "Bose", "Sen", "Dutta", "Roy"],
    "Garhwali": ["Negi", "Bisht", "Rawat", "Pant", "Bhandari", "Nautiyal"],
    "Marathi": ["Deshpande", "Kulkarni", "Patil", "Joshi", "Gokhale", "Bhosale"],
    "Tamil": ["Iyer", "Subramanian", "Krishnan", "Raman", "Venkatesh", "Sundaram"],
    "Malayalam": ["Nair", "Menon", "Pillai", "Varghese", "Kurian", "Panicker"],
    "Gujarati": ["Shah", "Patel", "Mehta", "Desai", "Parekh", "Trivedi"],
    "Sindhi": ["Advani", "Lalwani", "Mirchandani", "Hemrajani", "Bhagnani"],
    "Telugu": ["Reddy", "Rao", "Naidu", "Varma"],
    "Odia": ["Mohanty", "Patnaik", "Sahoo", "Behera"],
    "Rajasthani": ["Rathore", "Shekhawat", "Soni", "Bhati"],
}

BOYS = {
    "general": ["Aarav", "Vivaan", "Aditya", "Vihaan", "Arjun", "Reyansh", "Ayaan", "Krishna", "Ishaan",
                "Shaurya", "Atharv", "Advik", "Pranav", "Dhruv", "Kabir", "Ritvik", "Aarush", "Darsh", "Veer",
                "Rudra", "Ansh", "Yuvraj", "Arnav", "Aryan", "Rohan", "Kunal", "Nikhil", "Siddharth", "Yash",
                "Dev", "Laksh", "Parth", "Tanmay", "Vedant", "Samarth", "Aniket", "Mohit", "Varun", "Karan",
                "Manav", "Neel", "Abhinav", "Anirudh", "Ayush", "Daksh", "Hridaan", "Ivaan", "Jai", "Kartik",
                "Madhav", "Ojas", "Pratyush", "Raghav", "Saksham", "Shivansh", "Tejas", "Utkarsh", "Viraj",
                "Harsh", "Lakshay", "Rishabh", "Sarthak", "Akshat", "Divyansh", "Kanav", "Naman", "Prakhar"],
    "Punjabi": ["Arjan", "Gurnoor", "Harjot", "Jaskaran", "Manveer", "Navjot", "Sahib", "Tegbir", "Ekam", "Fateh"],
    "Urdu": ["Zayan", "Arham", "Faiz", "Imran", "Zaid", "Rehan", "Aamir", "Danish", "Farhan", "Saif", "Mohammad"],
    "Bengali": ["Anirban", "Arijit", "Debojyoti", "Sourav", "Ritam", "Shubham"],
    "south": ["Karthik", "Arvind", "Vignesh", "Sanjay", "Akhil", "Adarsh", "Gautham", "Nikhil"],
    "English": ["Joel", "Ryan", "Aaron", "Nathan", "Jacob", "Ethan", "Kevin"],
}

GIRLS = {
    "general": ["Saanvi", "Aanya", "Aadhya", "Aaradhya", "Ananya", "Pari", "Anika", "Navya", "Diya", "Myra",
                "Sara", "Ira", "Ahana", "Anvi", "Prisha", "Riya", "Kiara", "Avni", "Ishita", "Kavya", "Meera",
                "Nandini", "Priya", "Sneha", "Tanvi", "Shreya", "Aditi", "Khushi", "Jiya", "Mahi", "Trisha",
                "Vanya", "Ritika", "Sakshi", "Shruti", "Tanya", "Vidhi", "Yashvi", "Anushka", "Bhavya",
                "Charvi", "Divya", "Garima", "Hansika", "Isha", "Jhanvi", "Kriti", "Lavanya", "Mansi", "Nidhi",
                "Palak", "Radhika", "Samaira", "Tara", "Urvi", "Vaishnavi", "Anjali", "Rhea", "Sia", "Aarohi",
                "Pihu", "Ira", "Ishani", "Kashvi", "Mishka", "Siya"],
    "Punjabi": ["Harleen", "Jasleen", "Gurleen", "Navneet", "Simrat", "Manpreet", "Ekamjot", "Sehaj"],
    "Urdu": ["Zara", "Inaya", "Aisha", "Fatima", "Sana", "Mehak", "Hira", "Alisha", "Ayesha", "Zoya"],
    "Bengali": ["Oindrila", "Sreya", "Ankita", "Rupsa", "Tiyasha", "Debolina"],
    "south": ["Lakshmi", "Revathi", "Keerthana", "Nila", "Gayathri", "Anagha", "Sreelakshmi"],
    "English": ["Maria", "Sarah", "Ann", "Elizabeth", "Rachel", "Grace", "Natasha"],
}

ADULT_MEN = ["Rajesh", "Sanjay", "Amit", "Sunil", "Manoj", "Vikas", "Rakesh", "Anil", "Deepak", "Ashok", "Vijay",
             "Pankaj", "Rahul", "Sandeep", "Ajay", "Naveen", "Vivek", "Gaurav", "Nitin", "Sachin", "Arun", "Ravi",
             "Mukesh", "Alok", "Pradeep", "Harish", "Subhash", "Prakash", "Suresh", "Ramesh", "Kamal", "Lalit",
             "Manish", "Rohit", "Saurabh", "Tarun", "Varun", "Yogesh", "Dinesh", "Hemant", "Jitender", "Kapil",
             "Mayank", "Neeraj", "Puneet", "Sumit", "Tushar", "Vinod", "Abhishek", "Anupam"]
ADULT_WOMEN = ["Sunita", "Anita", "Neha", "Pooja", "Priya", "Rekha", "Kavita", "Meena", "Shalini", "Swati", "Ritu",
               "Nisha", "Monika", "Sonia", "Preeti", "Seema", "Anjali", "Divya", "Shweta", "Payal", "Ruchi",
               "Rashmi", "Nidhi", "Jyoti", "Archana", "Sapna", "Megha", "Pallavi", "Shilpa", "Deepa", "Garima",
               "Kirti", "Mamta", "Neetu", "Poonam", "Rachna", "Sarita", "Tanuja", "Vandana", "Aarti", "Bhavna",
               "Charu", "Ekta", "Geeta", "Komal", "Leena", "Madhu", "Nupur", "Richa", "Sheetal"]
ADULT_BY_LANGUAGE = {
    "Punjabi": (["Gurpreet", "Harpreet", "Jaspal", "Kuldeep", "Manjit", "Paramjit", "Sukhwinder"],
                ["Gurmeet", "Harjeet", "Mandeep", "Kamaljeet", "Rajwinder", "Simran"]),
    "Urdu": (["Mohammad Imran", "Salim", "Farhan", "Javed", "Shahid", "Tariq", "Nadeem"],
             ["Farah", "Nazia", "Shabana", "Rukhsana", "Sameena", "Tabassum"]),
    "Bengali": (["Subhajit", "Partha", "Indranil", "Sudipto"], ["Moumita", "Sharmistha", "Paromita", "Rituparna"]),
    "Tamil": (["Venkat", "Senthil", "Murali", "Ganesh"], ["Lakshmi", "Radha", "Meenakshi", "Uma"]),
    "Malayalam": (["Biju", "Shaji", "Rajeev", "Anoop"], ["Sindhu", "Bindu", "Jaya", "Sreeja"]),
    "Telugu": (["Srinivas", "Prasad", "Kiran"], ["Padma", "Sravani", "Swapna"]),
    "English": (["Joseph", "Thomas", "Anthony", "Francis"], ["Mary", "Teresa", "Celine", "Agnes"]),
}
ELDERS_MEN = ["Ram Prakash", "Shyam Lal", "Om Prakash", "Kishan Chand", "Har Prasad", "Mohan Lal", "Baldev Raj",
              "Jagdish", "Satish Chander"]
ELDERS_WOMEN = ["Kamla Devi", "Savitri Devi", "Shanti Devi", "Sushila", "Pushpa", "Krishna Devi", "Saroj"]

# Real-world spelling variants: the alias and "different spelling, same person" cases.
VARIANTS = {
    "Mohammad": ["Mohammed", "Mohd."], "Lakshmi": ["Laxmi"], "Chaudhary": ["Choudhary", "Chaudhry"],
    "Shreya": ["Shriya"], "Aarav": ["Arav"], "Vihaan": ["Vihan"], "Ishaan": ["Ishan"], "Aaradhya": ["Aradhya"],
    "Riya": ["Ria"], "Siddharth": ["Sidharth"], "Agarwal": ["Aggarwal", "Agrawal"],
    "Srivastava": ["Shrivastava"], "Banerjee": ["Bannerjee"], "Mukherjee": ["Mukerji"], "Qureshi": ["Kureshi"],
    "Saxena": ["Saksena"], "Aaditya": ["Aditya"], "Aditya": ["Aaditya"], "Saanvi": ["Sanvi"], "Kavya": ["Kavyaa"],
    "Kartik": ["Karthik"], "Karthik": ["Kartik"], "Jhanvi": ["Jahnavi"], "Ananya": ["Annanya"],
    "Yuvraj": ["Yuvaraj"], "Harleen": ["Harleen Kaur"], "Gurnoor": ["Gurnoor Singh"],
}


def first_name_pool(gender, language):
    pools = BOYS if gender == "male" else GIRLS
    key = {"Punjabi": "Punjabi", "Urdu": "Urdu", "Bengali": "Bengali", "English": "English",
           "Tamil": "south", "Malayalam": "south", "Telugu": "south"}.get(language)
    extra = pools.get(key, []) if key else []
    return extra * 3 + pools["general"] if extra else pools["general"]


def adult_pool(gender, language):
    men, women = ADULT_BY_LANGUAGE.get(language, ([], []))
    base = ADULT_MEN if gender == "male" else ADULT_WOMEN
    extra = men if gender == "male" else women
    return extra * 3 + base if extra else base


def variant_of(name, rng):
    """A real-world spelling variant of name (word by word), or None when none is known."""
    words = name.split()
    choices = [i for i, word in enumerate(words) if word in VARIANTS]
    if not choices:
        return None
    index = rng.choice(choices)
    words[index] = rng.choice(VARIANTS[words[index]])
    return " ".join(words)


def keying_slip(name):
    """A typing slip a clerk might make in a name: one letter of a doubled pair dropped, else two
    adjacent letters after the first swapped ('Pereira' -> 'Periera'). Deterministic for a given name."""
    for i in range(1, len(name)):
        if name[i] == name[i - 1] and name[i].isalpha():
            return name[:i] + name[i + 1:]
    middle = len(name) // 2
    for i in sorted(range(1, len(name) - 1), key=lambda p: (abs(p - middle), p)):
        if name[i] != name[i + 1] and name[i].isalpha() and name[i + 1].isalpha():
            return name[:i] + name[i + 1] + name[i] + name[i + 2:]
    return name + name[-1]
