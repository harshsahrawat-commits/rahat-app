import { describe, expect, it } from "vitest";
import { tidyProblem } from "./tidy-check";

/** Tidy may fix grammar and language only (the owner, 5 December 2026, audit F-074). */
const keeps = (own: string, tidied: string) => expect(tidyProblem(own, tidied)).toBeNull();
const refuses = (own: string, tidied: string) => expect(tidyProblem(own, tidied)).not.toBeNull();

describe("Mrs Rao (teacher; Class teacher of 8-B) is offered a tidied remark only when it says what hers says", () => {
  it("accepts grammar, spelling, capitals and punctuation", () => {
    keeps("aarav do his homwork late evry week", "Aarav does his homework late every week.");
    keeps("He recieve help in maths , and  he is improving", "He receives help in maths, and he is improving.");
    keeps("she don't listen in class", "She does not listen in class.");
    keeps("Riya is a gud student she help others", "Riya is a good student. She helps others.");
    keeps("He submit home work on time", "He submits homework on time.");
    keeps("Aarav class mein dhyan nahi deta hai", "Aarav class mein dhyan nahi deta hai.");
    keeps("Aarav reading is improve", "Aarav's reading is improving.");
  });

  it("refuses an added judgement", () => {
    refuses("Aarav submits homework late.", "Aarav is careless and submits homework late.");
    refuses("Aarav submits homework late.", "Aarav often submits homework late.");
    refuses("He reads well.", "He reads very well.");
  });

  it("refuses a dropped judgement", () => {
    refuses("She is very shy but reads well.", "She reads well.");
    refuses("He sometimes fights.", "He fights.");
  });

  it("refuses a changed, added or dropped number", () => {
    refuses("He was absent 3 days.", "He was absent 4 days.");
    refuses("He was absent three days.", "He was absent for several days.");
    refuses("He scored well.", "He scored 9 out of 10, well.");
    refuses("Wo do din absent tha", "Wo din absent tha.");
    keeps("He was absent three days.", "He was absent for 3 days.");
  });

  it("refuses an added, dropped or changed name", () => {
    refuses("He sits quietly.", "Aarav sits quietly.");
    refuses("He fights with Aman.", "He fights with Amar.");
    refuses("He fights with Rohan.", "He fights with a friend.");
    refuses("Aarav helps Riya.", "Riya helps Aarav.");
  });

  it("refuses a flipped meaning", () => {
    refuses("He is not regular.", "He is regular.");
    refuses("He is polite.", "He is impolite.");
    refuses("He is attentive.", "He is inattentive.");
    refuses("He should practise daily.", "He will practise daily.");
    refuses("He was rude.", "He is rude.");
    refuses("Good in maths, weak in English.", "Weak in maths, good in English.");
    refuses("He works hard.", "He hardly works.");
  });

  it("refuses a gender she did not write", () => {
    refuses("Reads well.", "He reads well.");
    refuses("He reads well.", "She reads well.");
  });

  it("refuses an empty answer", () => {
    refuses("Reads well.", "  ");
  });
});
