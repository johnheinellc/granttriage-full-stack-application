// Client-side PII redaction: masks email addresses and U.S. phone numbers
// before any RFP text leaves the browser for /api/analyze.

export const EMAIL_MASK = "[EMAIL REDACTED]";
export const PHONE_MASK = "[PHONE REDACTED]";

export interface RedactionResult {
  text: string;
  counts: { email: number; phone: number };
  total: number;
}

// Pragmatic email pattern (local@domain.tld). Intentionally broad: a false
// positive only masks text, it never leaks it.
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;

// U.S. phone numbers with separators, optional +1 country code and optional
// extension, e.g. (555) 201-4477, 555-201-4477, 555.201.4477, +1 555 201 4477.
// Area code and exchange must start with 2-9 (NANP), which keeps dates such as
// 2027-03-15, ZIP+4 codes, EINs and dollar amounts from matching.
const PHONE_RE =
  /(?<![\w$])(?:\+?1[\s.-]?)?(?:\([2-9]\d{2}\)\s?|[2-9]\d{2}[\s.-])[2-9]\d{2}[\s.-]\d{4}(?:\s?(?:x|ext\.?|extension)\s?\d{1,5})?(?!\d)/gi;

// Unformatted 10-digit numbers preceded by a phone keyword, e.g. "Tel: 5552014477".
const BARE_PHONE_RE = /(\b(?:phone|tel|telephone|cell|mobile|fax|call|text)\b\.?:?\s*)(?:\+?1)?[2-9]\d{2}[2-9]\d{6}(?!\d)/gi;

export function redactPII(input: string): RedactionResult {
  let email = 0;
  let phone = 0;

  let text = input.replace(EMAIL_RE, () => {
    email += 1;
    return EMAIL_MASK;
  });

  text = text.replace(PHONE_RE, () => {
    phone += 1;
    return PHONE_MASK;
  });

  text = text.replace(BARE_PHONE_RE, (_m, prefix: string) => {
    phone += 1;
    return `${prefix}${PHONE_MASK}`;
  });

  return { text, counts: { email, phone }, total: email + phone };
}

export function describeRedaction(result: RedactionResult): string {
  if (result.total === 0) return "No email addresses or phone numbers detected.";
  const parts: string[] = [];
  if (result.counts.email) parts.push(`${result.counts.email} email address${result.counts.email === 1 ? "" : "es"}`);
  if (result.counts.phone) parts.push(`${result.counts.phone} phone number${result.counts.phone === 1 ? "" : "s"}`);
  return `Masked ${parts.join(" and ")} before analysis.`;
}
