"""Email messages (EML) with fixed headers, so the same message always gives the same bytes.

No header is filled in automatically: the Date is the fictional send time,
the Message-ID is built from the fixture's key, and every message carries an
X-NextGen-Demo header and a first body line saying it is fictional demo data.
Replies quote the earlier message the way mail clients do.
"""

import datetime as dt
from email.message import EmailMessage
from email.policy import SMTP
from email.utils import format_datetime

from .pdf import IST, LABEL


def message(key, sender, to, subject, when, body, cc=None, in_reply_to=None, quoted=None):
    """`when` is 'YYYY-MM-DDTHH:MM'; `quoted` is (who, when, text) of the message being replied to."""
    msg = EmailMessage(policy=SMTP)
    msg["From"] = sender
    msg["To"] = to
    if cc:
        msg["Cc"] = cc
    msg["Subject"] = subject
    msg["Date"] = format_datetime(dt.datetime.fromisoformat(when).replace(tzinfo=IST))
    msg["Message-ID"] = f"<{key}@nextgen-school.example>"
    if in_reply_to:
        msg["In-Reply-To"] = f"<{in_reply_to}@nextgen-school.example>"
        msg["References"] = f"<{in_reply_to}@nextgen-school.example>"
    msg["X-NextGen-Demo"] = LABEL
    text = f"[{LABEL}]\n\n{body.strip()}\n"
    if quoted:
        who, at, earlier = quoted
        stamp = format_datetime(dt.datetime.fromisoformat(at).replace(tzinfo=IST))
        text += f"\nOn {stamp}, {who} wrote:\n" + "\n".join(f"> {line}" if line else ">" for line in earlier.strip().split("\n")) + "\n"
    msg.set_content(text, charset="utf-8", cte="7bit" if text.isascii() else "8bit")
    return msg.as_bytes()
