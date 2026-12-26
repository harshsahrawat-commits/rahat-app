/**
 * A book's words as the library keeps them, the same however they came in:
 * typed, from the school's sheet, or read from a photo. One space between and
 * none around, as library_words() has it (20261223210000), and each letter
 * written one way: Hindi's ज़ can be one character or two that look the same,
 * and the database compares characters, so without this one book would be
 * kept as two titles.
 */
export const libraryWords = (raw: string) => raw.normalize("NFC").replace(/\s+/g, " ").trim();
