/**
 * Loads a key for the voice trial's paid runs (`npm run speech:check`,
 * `npm run speech:trial`) from the shell or from `.env.local`. The owner adds
 * a key by appending a line, so when a name appears twice the last line counts.
 * The value is never printed: callers report only its length.
 */
import { readFileSync } from "node:fs";

export function lastEnvValue(text: string, name: string): string | null {
  const lines = [...text.matchAll(new RegExp(`^${name}=(.*)$`, "gm"))];
  const value = lines.at(-1)?.[1]?.trim().replace(/^["']|["']$/g, "");
  return value ? value : null;
}

/** The key from the shell, else from `.env.local` in the working folder, else null. */
export function loadKey(name: string, envFile = ".env.local"): string | null {
  const fromShell = process.env[name]?.trim();
  if (fromShell) return fromShell;
  try {
    return lastEnvValue(readFileSync(envFile, "utf8"), name);
  } catch {
    return null;
  }
}
