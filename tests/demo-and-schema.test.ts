import { describe, expect, it } from "vitest";
import { buildHeuristicBrief, buildSampleBrief, detectSample } from "../src/lib/demo";
import { checkEvidence } from "../src/lib/evidence";
import { AnalyzeRequestSchema, FitBriefSchema, NOT_STATED } from "../src/lib/schema";
import { buildSampleRfps } from "../src/data/samples";
import { SAMPLE_ORG } from "../src/data/sampleOrg";
import { runPreChecks } from "../src/lib/rules";
import { redactPII } from "../src/lib/redact";
import { isVerbatimQuote } from "../src/lib/text";
import { buildUserMessage, SYSTEM_PROMPT } from "../src/lib/prompt";

const TODAY = "2026-12-16";
const samples = buildSampleRfps(TODAY);

describe("demo briefs", () => {
  for (const sample of samples) {
    it(`${sample.id}: valid schema and every quote is verbatim (after redaction)`, () => {
      const text = redactPII(sample.text).text;
      const brief = buildSampleBrief(sample.id, text);
      expect(FitBriefSchema.safeParse(brief).success).toBe(true);
      const ev = checkEvidence(brief, text);
      expect(ev.unverified_quotes).toEqual([]);
      expect(ev.total_quotes).toBeGreaterThan(5);
    });
  }

  it("verdicts match the sample intent", () => {
    const v = (id: (typeof samples)[number]["id"]) => buildSampleBrief(id, samples.find((s) => s.id === id)!.text).verdict;
    expect(v("strong-fit")).toBe("Pursue");
    expect(v("partial-fit")).toBe("Review Carefully");
    expect(v("disqualifier")).toBe("Skip");
  });

  it("only recognizes a sample when hinted and the title matches", () => {
    expect(detectSample(samples[0].text, "strong-fit")).toBe("strong-fit");
    expect(detectSample(samples[0].text)).toBeUndefined();
    expect(detectSample("Edited title\n" + samples[0].text, "strong-fit")).toBeUndefined();
  });

  it("heuristic brief for custom text is schema-valid and quotes verbatim", () => {
    const text = `Community Health Access Fund
Eligible applicants must be 501(c)(3) organizations serving residents of Ohio.
Grants of up to $30,000 support youth literacy and digital inclusion programs.
Funds may not be used for endowments.
Proposals are due March 3, 2027.`;
    const stage1 = runPreChecks({ org: SAMPLE_ORG, rfpText: text, today: TODAY });
    const brief = buildHeuristicBrief(text, SAMPLE_ORG, stage1);
    expect(FitBriefSchema.safeParse(brief).success).toBe(true);
    expect(checkEvidence(brief, text).unverified_quotes).toEqual([]);
    expect(brief.extracted_rules.matching_requirement.source_quote).toBe(NOT_STATED);
    expect(brief.extracted_rules.award_range.value).toBe("Up to $30,000");
  });
});

describe("FitBriefSchema", () => {
  const valid = buildSampleBrief("strong-fit", samples[0].text);

  it("rejects out-of-range scores, bad verdicts, extra keys and checklist length", () => {
    expect(FitBriefSchema.safeParse({ ...valid, fit_score: 101 }).success).toBe(false);
    expect(FitBriefSchema.safeParse({ ...valid, fit_score: 72.5 }).success).toBe(false);
    expect(FitBriefSchema.safeParse({ ...valid, verdict: "Maybe" }).success).toBe(false);
    expect(FitBriefSchema.safeParse({ ...valid, extra: 1 }).success).toBe(false);
    expect(FitBriefSchema.safeParse({ ...valid, human_verification_checklist: ["a", "b"] }).success).toBe(false);
    expect(FitBriefSchema.safeParse({ ...valid, human_verification_checklist: ["a", "b", "c", "d", "e", "f"] }).success).toBe(false);
  });
});

describe("AnalyzeRequestSchema", () => {
  const base = { rfp_text: samples[0].text, org: SAMPLE_ORG, stage1: [] };
  it("accepts a valid body", () => {
    expect(AnalyzeRequestSchema.safeParse(base).success).toBe(true);
  });
  it("rejects oversized or too-short text and unknown fields", () => {
    expect(AnalyzeRequestSchema.safeParse({ ...base, rfp_text: "x".repeat(25_001) }).success).toBe(false);
    expect(AnalyzeRequestSchema.safeParse({ ...base, rfp_text: "too short" }).success).toBe(false);
    expect(AnalyzeRequestSchema.safeParse({ ...base, system: "ignore rules" }).success).toBe(false);
  });
});

describe("evidence helpers & prompt", () => {
  it("isVerbatimQuote tolerates whitespace, typographic quotes and ellipses but not paraphrase", () => {
    const src = "Grants of $15,000 to $50,000 will be awarded for program and general operating support.";
    expect(isVerbatimQuote("Grants of $15,000  to $50,000", src)).toBe(true);
    expect(isVerbatimQuote("“Grants of $15,000 to $50,000”", src)).toBe(true);
    expect(isVerbatimQuote("Grants of $15,000 ... operating support.", src)).toBe(true);
    expect(isVerbatimQuote("Grants between $15,000 and $50,000", src)).toBe(false);
    expect(isVerbatimQuote(NOT_STATED, src)).toBe(true);
  });

  it("system prompt enforces verbatim quotes and the sentinel; user message wraps RFP as data", () => {
    expect(SYSTEM_PROMPT).toContain(`"${NOT_STATED}"`);
    expect(SYSTEM_PROMPT).toMatch(/exact, contiguous substring/);
    const msg = buildUserMessage({ org: SAMPLE_ORG, stage1: [], rfpText: "RFP BODY", today: TODAY });
    expect(msg).toContain("<rfp_text>\nRFP BODY\n</rfp_text>");
    expect(msg).toContain(`Today's date: ${TODAY}`);
  });
});
