/**
 * The speech service Rahat listens through (lib/speech/door.ts says what one
 * is): Sarvam's Saaras, the owner's choice (14 November 2026), when its key
 * is set. Without the key voice is simply not offered.
 */
import { SPEECH_MODEL } from "@/lib/ai-models";
import type { SpeechService } from "./door";
import { sarvamService } from "./sarvam";

export function speechService(env: Record<string, string | undefined> = process.env): SpeechService | null {
  const key = env.SARVAM_API_KEY?.trim();
  return key ? sarvamService({ apiKey: key, model: SPEECH_MODEL }) : null;
}
