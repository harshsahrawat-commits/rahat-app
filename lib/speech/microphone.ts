/**
 * How Rahat asks the browser for the microphone, in one place, so the voice
 * trial's recording page (scripts/speech/record.mjs, which reads the same
 * microphone.json) hears what Rahat itself will hear: one channel, with the
 * browser's own echo cancelling, noise suppression and level control on, as a
 * teacher's laptop in a staff room needs. The audio then goes to the speech
 * service at SPEECH_SAMPLE_RATE (lib/speech/door.ts).
 */
import settings from "./microphone.json";

export type MicrophoneSettings = {
  channelCount: number;
  echoCancellation: boolean;
  noiseSuppression: boolean;
  autoGainControl: boolean;
};

/** The `audio` constraints passed to `navigator.mediaDevices.getUserMedia`. */
export const MICROPHONE: MicrophoneSettings = settings;
