import { describe, expect, it } from "vitest";
import { EMAIL_MASK, PHONE_MASK, describeRedaction, redactPII } from "../src/lib/redact";

describe("redactPII", () => {
  it("masks email addresses", () => {
    const r = redactPII("Contact jane.doe+grants@example.org or info@sub.funder.co.uk today.");
    expect(r.text).toBe(`Contact ${EMAIL_MASK} or ${EMAIL_MASK} today.`);
    expect(r.counts).toEqual({ email: 2, phone: 0 });
  });

  it.each([
    "(555) 201-4477",
    "555-201-4477",
    "555.201.4477",
    "555 201 4477",
    "+1 555 201 4477",
    "1-555-201-4477",
    "(555)201-4477",
    "555-201-4477 ext. 12",
  ])("masks U.S. phone format %s", (phone) => {
    const r = redactPII(`Call ${phone} now.`);
    expect(r.text).toBe(`Call ${PHONE_MASK} now.`);
    expect(r.counts.phone).toBe(1);
  });

  it("masks bare 10-digit numbers only after a phone keyword", () => {
    expect(redactPII("Tel: 5552014477").text).toBe(`Tel: ${PHONE_MASK}`);
    expect(redactPII("Grant ID 5552014477").total).toBe(0);
  });

  it("does not mask dates, money, EINs, ZIP codes or award IDs", () => {
    const text =
      "Due 2027-03-15 or 03/15/2027. Awards of $15,000 to $50,000. EIN 12-3456789. Dayton, OH 45402-1234. Ref 2026-001-0042.";
    const r = redactPII(text);
    expect(r.text).toBe(text);
    expect(r.total).toBe(0);
  });

  it("counts mixed PII and describes it", () => {
    const r = redactPII("Email grants@riverbend.example or call (555) 201-4477 or 555-318-2290.");
    expect(r.counts).toEqual({ email: 1, phone: 2 });
    expect(r.total).toBe(3);
    expect(describeRedaction(r)).toBe("Masked 1 email address and 2 phone numbers before analysis.");
  });

  it("reports nothing found", () => {
    expect(describeRedaction(redactPII("No contact info here."))).toMatch(/No email/);
  });
});
