// What every sign-in page shares: its title, kept out of search engines, and
// the address's parameters. Its own file, so the Rahat team's password page
// (app/sign-in/team/password) can share them without the code sign-in's form.
import type { Metadata } from "next";

export const SIGN_IN_METADATA: Metadata = {
  title: "Sign in — Rahat",
  robots: { index: false, follow: false },
};

export type SignInParams = { next?: string | string[]; error?: string | string[] };
