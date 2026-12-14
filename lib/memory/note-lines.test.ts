import { describe, expect, it, vi } from "vitest";
import { NOTE_LINES_EFFORT, NOTE_LINES_MODEL } from "@/lib/ai-models";
import { AnthropicError, APIConnectionError } from "@anthropic-ai/sdk";
import { claudeNoteLines, keepLines, lineProblem, noteForLines, noteLinesPrompt, standInNoteLines, UnreadableLines, type NoteLinesClaude } from "./note-lines";

const rao = noteForLines({ writer_name: "Mr Rao", body: "Aarav's mother says to call her after 6 pm, she is at work before that." });

describe("Rahat's lines repeating a note for the record", () => {
  it("Mr Rao's note gives the line 'Mother prefers calls after 6 pm'", () => {
    expect(keepLines(rao.note, ["Mother prefers calls after 6 pm."])).toEqual(["Mother prefers calls after 6 pm."]);
  });

  it("a guess such as 'probably struggles at home' is never kept, whatever the model wrote", () => {
    expect(lineProblem("Aarav probably struggles at home.", rao.note)).toBe("guess");
    expect(lineProblem("He may be anxious about his mother's work.", rao.note)).toBe("guess");
    expect(lineProblem("Seems to need extra attention.", rao.note)).toBe("guess");
    expect(keepLines(rao.note, ["Mother prefers calls after 6 pm.", "Aarav probably struggles at home."])).toEqual(["Mother prefers calls after 6 pm."]);
  });

  it("a number the note never gave is not kept", () => {
    expect(lineProblem("Mother prefers calls after 7 pm.", rao.note)).toBe("number");
  });

  it("a judgment or a reason the note never gave is not kept: 'Riya is shy in large groups'", () => {
    const riya = "Riya speaks up more when she works in pairs than in large groups.";
    expect(lineProblem("Riya is shy in large groups.", riya)).toBe("judgment");
    expect(lineProblem("Careless with homework because he is tired.", rao.note)).toBe("judgment");
    expect(lineProblem("Speaks up more in pairs than in large groups.", riya)).toBeNull();
  });

  it("a number written as a word is a number: 'after seven' is not kept for a note that said 6 pm, 'after six' is", () => {
    expect(lineProblem("Mother prefers calls after seven.", rao.note)).toBe("number");
    expect(lineProblem("Mother prefers calls after six.", rao.note)).toBeNull();
  });

  it("a Hindi line is checked as an English one: a guess and a wrong Hindi digit are dropped, two different lines both kept", () => {
    const note = "आरव की माँ ने कहा कि ६ बजे के बाद फ़ोन करें। दादाजी शुक्रवार को लेने आते हैं।";
    expect(lineProblem("शायद घर पर परेशानी है", note)).toBe("guess");
    expect(lineProblem("माँ को ७ बजे के बाद फ़ोन करें", note)).toBe("number");
    expect(lineProblem("Aarav shayad thaka hua hai", "Aarav ki mummy ne kaha ki 6 baje ke baad phone karein.")).toBe("guess");
    expect(keepLines(note, ["माँ को ६ बजे के बाद फ़ोन करें", "दादाजी शुक्रवार को लेने आते हैं"])).toEqual(["माँ को ६ बजे के बाद फ़ोन करें", "दादाजी शुक्रवार को लेने आते हैं"]);
  });

  it("'could not' repeats a note that said 'couldn't', and May beside a date is the month, not a guess", () => {
    expect(lineProblem("Could not see the board from the back row.", "Dev couldn't see the board from the back row.")).toBeNull();
    expect(lineProblem("Leaves for his cousin's wedding on 6 May.", "Dev leaves for his cousin's wedding on May 6.")).toBeNull();
  });

  it("an answer cut short or refused in words, which Anthropic's client throws as unparseable, is an unreadable note, not a failure to try again", async () => {
    const parse = vi.fn(async () => {
      throw new AnthropicError("Failed to parse structured output: SyntaxError: Unexpected end of JSON input");
    });
    await expect(claudeNoteLines({ messages: { parse } } as unknown as NoteLinesClaude).read(rao)).rejects.toBeInstanceOf(UnreadableLines);
  });

  it("an answer with no text at all is an unreadable note too", async () => {
    const parse = vi.fn(async () => ({ parsed_output: null, usage: { input_tokens: 10, output_tokens: 4000 } }));
    await expect(claudeNoteLines({ messages: { parse } } as unknown as NoteLinesClaude).read(rao)).rejects.toBeInstanceOf(UnreadableLines);
  });

  it("the service down or refusing the call stays a failure, tried again next hour", async () => {
    const parse = vi.fn(async () => {
      throw new APIConnectionError({ message: "Connection error." });
    });
    const read = claudeNoteLines({ messages: { parse } } as unknown as NoteLinesClaude).read(rao);
    await expect(read).rejects.toBeInstanceOf(APIConnectionError);
    await expect(read).rejects.not.toBeInstanceOf(UnreadableLines);
  });

  it("the reader is given the writer's name and 'the child', never the child's name", () => {
    expect(rao).toEqual({ child: "the child", writer: "Mr Rao", note: rao.note });
  });

  it("a guess word the note itself used may be repeated", () => {
    const note = "Meera may join the debate team next term, her mother asked.";
    expect(lineProblem("May join the debate team next term.", note)).toBeNull();
  });

  it("an empty line, a line over 120 letters, a repeat and a fourth line are left out", () => {
    const long = "x".repeat(121);
    expect(keepLines(rao.note, ["", long, "Mother prefers calls after 6 pm.", "mother prefers calls after 6 pm", "Mother works before 6 pm.", "Call after 6 pm.", "Call her after 6 pm."])).toEqual([
      "Mother prefers calls after 6 pm.",
      "Mother works before 6 pm.",
      "Call after 6 pm.",
    ]);
  });

  it("asks Sonnet 5.5 at medium with the note in its own tags, and keeps only lines that pass", async () => {
    const parse = vi.fn(async () => ({
      parsed_output: { lines: ["Mother prefers calls after 6 pm.", "Aarav likely feels neglected."] },
      usage: { input_tokens: 1000, output_tokens: 100 },
    }));
    const reader = claudeNoteLines({ messages: { parse } } as unknown as NoteLinesClaude);
    const read = await reader.read(rao);
    expect(read.lines).toEqual(["Mother prefers calls after 6 pm."]);
    expect(read.dropped).toBe(1);
    expect(read.model).toBe(NOTE_LINES_MODEL);
    const body = (parse.mock.calls[0] as unknown as [Record<string, unknown>])[0];
    expect(body.model).toBe(NOTE_LINES_MODEL);
    expect((body.output_config as { effort: string }).effort).toBe(NOTE_LINES_EFFORT);
    expect(noteLinesPrompt(rao)).toContain(`<note>\n${rao.note}\n</note>`);
  });

  it("the stand-in spends nothing and repeats the note's first sentence, shortened", async () => {
    const read = await standInNoteLines().read(rao);
    expect(read.lines).toEqual(["Aarav's mother says to call her after 6 pm, she is at work before that."]);
    expect(read.usd).toBe(0);
  });
});
