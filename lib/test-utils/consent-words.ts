import type { ConsentWords } from "@/lib/parent/consent";

/**
 * Words for tests of the consent page (docs/parents-consent.md), in the shape
 * the database keeps them. Not the words parents read: those are put into
 * family_consent_words by a migration once the owner has settled them.
 */
export const TEST_WORDS_EN: ConsentWords = {
  name: "English",
  title: "May {school} keep {child}'s record in Rahat?",
  intro: "{parent}, please read this page, then choose.",
  columns: { what: "What the school keeps", why: "Why", who: "Who can see it" },
  rows: [
    { title: "{child}'s details", what: "Name, date of birth, address", why: "To admit {child}", who: "The office and the principal" },
    { title: "Health", what: "Allergies and medicines", why: "To care for {child} in an emergency", who: "The medical room" },
  ],
  parts: [
    { heading: "Where it goes", lines: ["The record is kept in Mumbai."], more: { label: "See the list", lines: ["Resend, for emails"] } },
    { heading: "Questions or complaints", lines: ["{contact}. If the answer is not right, complain to the [Data Protection Board of India](https://www.dpb.example)."] },
    { heading: "You decide", lines: ["**You can say no.** {child} stays in the same Class."] },
  ],
  answer: {
    which: "Who is answering?",
    adult: {
      mother: "I am {child}'s mother and I am 18 or older.",
      father: "I am {child}'s father and I am 18 or older.",
      guardian: "I am {child}'s guardian and I am 18 or older.",
      other: "I am {child}'s parent or guardian and I am 18 or older.",
    },
    agree: "Agree",
    refuse: "Don't agree",
    saving: "Saving…",
    note: "Your name, the date and these words are saved. A copy goes to your email.",
  },
  answered: { yes: "{parent} agreed on {day}.", no: "{parent} did not agree on {day}." },
  refused: { title: "You did not agree", lines: ["{child}'s family pages are closed."], change: "Change" },
  errors: { who: "Choose who is answering.", adult: "Tick that you are 18 or older to agree.", changed: "This page has changed. Read it again.", failed: "Not saved. Try again." },
  copy: { subject: "Your answer to {school}", opening: "On {day}, {parent} pressed \"{answer}\" on this page:", closing: "You can change your answer on any day." },
};

export const TEST_WORDS_HI: ConsentWords = {
  ...TEST_WORDS_EN,
  name: "हिन्दी",
  title: "क्या {school} {child} का रिकॉर्ड Rahat में रख सकता है?",
  answer: { ...TEST_WORDS_EN.answer, agree: "सहमत", refuse: "असहमत" },
};
