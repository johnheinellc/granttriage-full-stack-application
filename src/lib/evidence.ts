import { EXTRACTED_RULE_KEYS, type FitBrief, NOT_STATED } from "./schema";
import { isVerbatimQuote } from "./text";

export interface EvidenceCheck {
  total_quotes: number;
  verified_quotes: number;
  unverified_quotes: string[];
}

/** All quotes in a brief except the "Not stated in text" sentinel. */
export function collectQuotes(brief: FitBrief): string[] {
  return [
    ...EXTRACTED_RULE_KEYS.map((k) => brief.extracted_rules[k].source_quote),
    ...brief.alignment_points.map((a) => a.rfp_quote),
    ...brief.conflicts_or_gaps.map((c) => c.rfp_quote),
  ].filter((q) => q.trim() !== NOT_STATED);
}

/** Verify that every quote Claude returned actually appears in the RFP text. */
export function checkEvidence(brief: FitBrief, rfpText: string): EvidenceCheck {
  const quotes = collectQuotes(brief);
  const unverified = quotes.filter((q) => !isVerbatimQuote(q, rfpText));
  return {
    total_quotes: quotes.length,
    verified_quotes: quotes.length - unverified.length,
    unverified_quotes: Array.from(new Set(unverified)),
  };
}
