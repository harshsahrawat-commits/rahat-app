/**
 * The words of "My details" (#225): every person changes their own name and
 * phone at once, and their sign-in email after typing a code sent to the new
 * address; the old address and the school's admins are told. Light or dark is
 * chosen here too, remembered on this device (the owner, 1 and 3 October 2026).
 * Kept out of the components so a test can read them.
 */
export const MY_DETAILS_COPY = {
  title: "My details",
  intro: "Your name, phone and sign-in email, and how Rahat looks on this device.",
  back: "Back to your home",
  you: {
    heading: "You",
    name: "Your name",
    phone: "Your phone",
    phoneHint: "An Indian mobile number, such as 98765 43210.",
    optional: "Optional",
    save: "Save",
    saving: "Saving…",
    saved: "Saved.",
    nameRequired: "Give your name.",
    nameTooLong: (n: number) => `A name is at most ${n} characters.`,
    phoneInvalid: "That doesn't look like an Indian mobile number.",
    parentNote: "Your school keeps your name and phone number. To change them, ask the school.",
  },
  email: {
    heading: "Your sign-in email",
    current: (email: string) => `You sign in with ${email}.`,
    none: "You sign in with your phone.",
    loading: "One moment…",
    change: "Change your email",
    newEmail: "New email address",
    newEmailHint: "We send a six-digit code to it. Your email changes once you type the code here.",
    send: "Send code",
    sending: "Sending…",
    sent: (email: string) => `We sent a six-digit code to ${email}. It works for 10 minutes.`,
    code: "Six-digit code",
    confirm: "Change my email",
    confirming: "Changing…",
    changed: (email: string, told: boolean) =>
      told
        ? `Your sign-in email is now ${email}. We have told your old address, and your school's admin.`
        : `Your sign-in email is now ${email}.`,
    cancel: "Cancel",
    invalid: "That doesn't look like an email address.",
    same: "That is already your sign-in email.",
    taken: "That email address already has a Rahat sign-in.",
    wait: "Wait a moment before asking for another code.",
    badCode: "That code is wrong or has run out. Ask for a new one.",
    failed: "Couldn't change your email just now. Try again.",
  },
  look: {
    heading: "How Rahat looks",
    hint: "Remembered on this device. Until you choose, Rahat follows this device's own setting.",
    legend: "Light or dark",
    device: "Follow this device",
    light: "Light",
    dark: "Dark",
  },
  notice: {
    oldSubject: "Your Rahat sign-in email was changed",
    oldText: (newEmail: string, day: string) =>
      `The email you sign in to Rahat with was changed to ${newEmail} on ${day}. This address no longer signs you in.\n\nIf this wasn't you, tell your school's admin at once.\n\nRahat`,
    adminSubject: (name: string) => `${name} changed their Rahat sign-in email`,
    adminText: (name: string, oldEmail: string, newEmail: string, day: string) =>
      `${name} changed the email they sign in to Rahat with, from ${oldEmail} to ${newEmail}, on ${day}. They confirmed it with a code sent to the new address.\n\nIf you did not expect this, check with them. You can sign them out of all their devices in School set-up, Staff.\n\nRahat`,
  },
} as const;
