/**
 * What Rahat emails when a family's contact email is asked for, set, changed
 * or removed (the families plan, reading 5; audit F-011 b): to the address the
 * parent signs in with every time, and to the earlier contact email when there
 * was one. A new contact email needs only a code sent to itself, and the codes to
 * sign the school's forms then go there, so someone at a parent's open
 * sign-in could otherwise sign in her name without her hearing of it. Staff
 * who change their email are told the same way (confirmEmailChange(),
 * app/actions/my-details.ts).
 *
 * The earlier address is not told the new one: it may be somebody else's by
 * now, or have been set by the person the parent is putting right. Neither
 * email names the child, and like every Rahat email neither carries a link.
 * Pure builders; lib/parent/contact-email.ts sends them.
 */

export type ContactEmailChanged = {
  /** The contact email from now on, or null when it was removed. */
  now: string | null;
  school: string;
  /** The day in words, as "22 December 2026". */
  day: string;
};

type Mail = { subject: string; text: string };

/** To the address the parent signs in with, before the code goes to the new one: what was asked for, and what to do if it wasn't them. */
export function contactEmailAskedMail({ asked, school, day }: Omit<ContactEmailChanged, "now"> & { asked: string }): Mail {
  return {
    subject: `A new contact email was asked for at ${school}`,
    text: `Hello,

On ${day}, someone signed in to Rahat with this address asked to make ${asked} your contact email at ${school}. It changes once the code Rahat emails there is typed on your child's page. From then on Rahat emails you there, also the codes to sign the school's forms.

If this wasn't you or your family, tell the school's office.

Rahat, for ${school}`,
  };
}

/** To the address the parent signs in with: what changed, and what to do if it wasn't them. */
export function contactEmailChangedMail({ now, school, day }: ContactEmailChanged): Mail {
  if (now === null) {
    return {
      subject: `Your contact email at ${school} was removed`,
      text: `Hello,

On ${day}, your contact email at ${school} was removed. Rahat emails you at this address again.

If this wasn't you or your family, tell the school's office.

Rahat, for ${school}`,
    };
  }
  return {
    subject: `Your contact email at ${school} was changed`,
    text: `Hello,

On ${day}, your contact email at ${school} was changed to ${now}. Rahat now emails you there, also the codes to sign the school's forms. The code to sign in still comes to this address.

If this wasn't you or your family, sign in to Rahat, remove the contact email under Details on your child's page, and tell the school's office.

Rahat, for ${school}`,
  };
}

/** To the earlier contact email: Rahat no longer writes there. */
export function contactEmailEndedMail({ school, day }: Omit<ContactEmailChanged, "now">): Mail {
  return {
    subject: `This is no longer your contact email at ${school}`,
    text: `Hello,

On ${day}, this address stopped being your contact email at ${school}. Rahat no longer emails you here.

If this wasn't you or your family, tell the school's office.

Rahat, for ${school}`,
  };
}
