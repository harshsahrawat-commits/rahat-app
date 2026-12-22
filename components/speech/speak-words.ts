/**
 * The words of the Speak button (./SpeakButton.tsx), also used by the Rahat
 * bar's microphone (components/app/AskRahat.tsx). Kept out of the component
 * so a test can read them: vitest in this repository cannot load a .tsx file.
 */
export const SPEAK_BUTTON_WORDS = {
  /** On the button while the microphone opens. */
  starting: "Opening…",
  /** The quiet line while it opens: beside the button, and under the Rahat bar's field. */
  startingLine: "Opening the microphone… (press to cancel)",
  stop: "Stop listening",
  listening: "Listening.",
} as const;
