// Demo / fallback mode. Produces clearly labeled, deterministic fit briefs
// without calling Claude, so the deployed link keeps working when no API key
// is configured or a reviewer hits the demo rate limit.
//
// Every quote is copied from the RFP text itself (by locating the sentence
// that contains an anchor phrase), so demo output obeys the same
// "verbatim quotes only" rule as live output.

import type { OrgProfile, RuleResult, SampleId } from "../types";
import { type FitBrief, NOT_STATED } from "./schema";
import { extractAwardRange, summarizeRules } from "./rules";
import { escapeRegExp, findDates, formatIsoDate, formatUSD, splitSentences } from "./text";
import { SAMPLE_TITLES } from "../data/samples";

/** Return the first sentence containing `anchor`, or the not-stated sentinel. */
export function quoteFor(text: string, anchor: string | RegExp): string {
  const re = typeof anchor === "string" ? new RegExp(escapeRegExp(anchor), "i") : anchor;
  return splitSentences(text).find((s) => re.test(s)) ?? NOT_STATED;
}

function deadlineValue(quote: string): string {
  if (quote === NOT_STATED) return NOT_STATED;
  const dates = findDates(quote);
  return dates.length ? dates.map(formatIsoDate).join("; ") : "See source quote";
}

/**
 * Confirm a built-in sample: the client sends `sample_id` only when the text
 * is unedited, and the server double-checks the sample's unique title line.
 */
export function detectSample(text: string, hinted?: SampleId): SampleId | undefined {
  if (!hinted) return undefined;
  const firstLine = text.trim().split(/\r?\n/)[0]?.trim() ?? "";
  return firstLine === SAMPLE_TITLES[hinted] ? hinted : undefined;
}

export function buildSampleBrief(id: SampleId, text: string): FitBrief {
  const q = (a: string | RegExp) => quoteFor(text, a);

  if (id === "strong-fit") {
    const deadline = q("proposals are due");
    return {
      extracted_rules: {
        deadline: { value: deadlineValue(deadline), source_quote: deadline },
        award_range: { value: "$15,000 to $50,000 for 12 months", source_quote: q("Grants of $15,000") },
        geography: { value: "Montgomery County, Ohio", source_quote: q("Montgomery County, Ohio") },
        matching_requirement: { value: "None required", source_quote: q("No matching funds") },
        eligibility_summary: {
          value: "501(c)(3) public charities in Montgomery County with operating budgets under $2 million",
          source_quote: q("Eligible applicants must be 501(c)(3)"),
        },
        excluded_expenses: {
          value: "Capital construction, endowments, lobbying, debt retirement",
          source_quote: q("Funds may not be used"),
        },
      },
      fit_score: 88,
      verdict: "Pursue",
      alignment_points: [
        {
          point: "All four funding priorities match the organization's focus areas.",
          rfp_quote: q("Priority will be given"),
        },
        {
          point: "Requested range of $15,000–$50,000 sits inside the organization's $10,000–$75,000 target.",
          rfp_quote: q("Grants of $15,000"),
        },
        {
          point: "Existing library and school partnerships map directly to the partnership expectation.",
          rfp_quote: q("active partnerships with schools"),
        },
        {
          point: "General operating support is allowed, which fits a small organization's needs.",
          rfp_quote: q("general operating support"),
        },
      ],
      conflicts_or_gaps: [
        {
          issue: "Funder expects measurable learning outcomes; confirm the evaluation data you can report for 12 months.",
          rfp_quote: q("measurable learning outcomes"),
        },
      ],
      human_verification_checklist: [
        "Confirm the deadline and submission time on the funder's portal and add it to the grants calendar.",
        "Pull the current IRS determination letter and most recent Form 990 to attach.",
        "Choose outcome measures (e.g., reading-level gains, credential completions) you can actually report within 12 months.",
        "Secure updated partnership letters from the library and school partners named in the proposal.",
      ],
    };
  }

  if (id === "partial-fit") {
    const deadline = q("no later than");
    return {
      extracted_rules: {
        deadline: { value: deadlineValue(deadline), source_quote: deadline },
        award_range: { value: "Up to $40,000 for 12 months", source_quote: q("Awards of up to") },
        geography: { value: "Ohio, Indiana, and Kentucky", source_quote: q("serving communities in Ohio") },
        matching_requirement: {
          value: "1:1 cash match; in-kind capped at 25% of the match",
          source_quote: q("1:1 cash match"),
        },
        eligibility_summary: {
          value: "501(c)(3) nonprofits with at least two years of documented digital skills outcomes",
          source_quote: q("at least two years"),
        },
        excluded_expenses: {
          value: "Equipment limited to 30% of the request; no other exclusions stated",
          source_quote: q("Equipment purchases"),
        },
      },
      fit_score: 61,
      verdict: "Review Carefully",
      alignment_points: [
        {
          point: "Digital inclusion for low-income households and job seekers is a core focus area.",
          rfp_quote: q("close the digital divide"),
        },
        { point: "Ohio-based organizations are eligible.", rfp_quote: q("serving communities in Ohio") },
        {
          point: "Allowable costs cover staff time and instruction the organization already delivers.",
          rfp_quote: q("Funds may support staff time"),
        },
      ],
      conflicts_or_gaps: [
        {
          issue: "A full 1:1 cash match (up to $40,000) must be committed; in-kind support can cover only a quarter of it.",
          rfp_quote: q("1:1 cash match"),
        },
        { issue: "The submission window is under two weeks and late applications are rejected.", rfp_quote: deadline },
        {
          issue: "Two years of documented digital skills outcomes are required; confirm your program history qualifies.",
          rfp_quote: q("at least two years"),
        },
      ],
      human_verification_checklist: [
        "Confirm with the finance lead which cash sources can be committed as a 1:1 match and obtain written commitments.",
        "Verify two years of digital skills outcome data exist and can be summarized before the deadline.",
        "Decide go/no-go within 48 hours given the short submission window.",
        "Confirm the online portal account is active and who will submit.",
      ],
    };
  }

  const loi = q("Letters of intent");
  return {
    extracted_rules: {
      deadline: { value: deadlineValue(loi), source_quote: loi },
      award_range: { value: "$100,000 to $500,000", source_quote: q("Grants range from") },
      geography: { value: "King, Pierce, or Snohomish County, Washington", source_quote: q("Snohomish County") },
      matching_requirement: { value: "25% from non-public sources", source_quote: q("25% matching contribution") },
      eligibility_summary: {
        value: "501(c)(3) organizations or local governments in three Washington counties",
        source_quote: q("organizations or units of local government"),
      },
      excluded_expenses: {
        value: "Program and operating costs are not eligible; capital projects only",
        source_quote: q("restricted exclusively to capital"),
      },
    },
    fit_score: 6,
    verdict: "Skip",
    alignment_points: [],
    conflicts_or_gaps: [
      {
        issue: "Geography: eligibility is limited to three Washington counties; the organization serves Dayton, Ohio.",
        rfp_quote: q("Snohomish County"),
      },
      {
        issue: "Funds are capital-only, and capital construction is an excluded expense type for the organization.",
        rfp_quote: q("restricted exclusively to capital"),
      },
      {
        issue: "Minimum award of $100,000 exceeds the organization's $75,000 maximum target.",
        rfp_quote: q("Grants range from"),
      },
    ],
    human_verification_checklist: [
      "Confirm no Ohio or national track exists for this program before closing the record.",
      "Log the funder in the prospect tracker as 'not eligible — geography/capital only'.",
      "Re-check next cycle in case eligible geography or allowable costs change.",
    ],
  };
}

/**
 * Generic deterministic brief for custom RFP text in Demo Mode.
 * Uses keyword heuristics only; the UI labels it clearly as not from Claude.
 */
export function buildHeuristicBrief(text: string, org: OrgProfile, stage1: RuleResult[]): FitBrief {
  const sentences = splitSentences(text);
  const find = (re: RegExp) => sentences.find((s) => re.test(s)) ?? NOT_STATED;

  const deadline = find(/\b(deadline|due|no later than|submitted by)\b/i);
  const award = extractAwardRange(sentences);
  const awardQuote = award.sentence ?? NOT_STATED;
  const geography = find(/\b(located in|based in|serving|service area|counties|county|statewide)\b/i);
  const matching = find(/\b(match|matching|cost[\s-]share)\b/i);
  const eligibility = find(/\b(eligib\w*|applicants must|open to)\b/i);
  const excluded = find(/\b(may not be used|not eligible|unallowable|will not fund|does not fund|excluded)\b/i);

  const awardValue =
    award.floor !== undefined && award.ceiling !== undefined && award.floor !== award.ceiling
      ? `${formatUSD(award.floor)} to ${formatUSD(award.ceiling)}`
      : award.ceiling !== undefined
        ? `Up to ${formatUSD(award.ceiling)}`
        : NOT_STATED;

  const field = (quote: string, value = "See source quote (heuristic extraction)") => ({
    value: quote === NOT_STATED ? NOT_STATED : value,
    source_quote: quote,
  });

  const focusHits = org.focusAreas
    .map((area) => ({ area, quote: sentences.find((s) => s.toLowerCase().includes(area.toLowerCase())) }))
    .filter((h): h is { area: string; quote: string } => Boolean(h.quote));

  const summary = summarizeRules(stage1);
  const score = Math.max(
    0,
    Math.min(100, 60 + Math.min(focusHits.length, 3) * 8 - summary.disqualifiers * 35 - summary.warnings * 6),
  );
  const verdict: FitBrief["verdict"] = summary.disqualifiers > 0 ? "Skip" : score >= 70 ? "Pursue" : "Review Carefully";

  return {
    extracted_rules: {
      deadline: field(deadline, deadlineValue(deadline)),
      award_range: field(awardQuote, awardValue),
      geography: field(geography),
      matching_requirement: field(matching),
      eligibility_summary: field(eligibility),
      excluded_expenses: field(excluded),
    },
    fit_score: score,
    verdict,
    alignment_points: focusHits.slice(0, 4).map((h) => ({
      point: `RFP language mentions your focus area "${h.area}".`,
      rfp_quote: h.quote,
    })),
    conflicts_or_gaps: stage1
      .filter((r) => r.status !== "pass")
      .slice(0, 5)
      .map((r) => ({ issue: `${r.label}: ${r.detail}`, rfp_quote: r.evidence ?? NOT_STATED })),
    human_verification_checklist: [
      "Read the full RFP and confirm every Stage 1 warning or disqualifier against the funder's official guidelines.",
      "Confirm the deadline, submission method and required attachments on the funder's portal.",
      "Confirm geographic and organizational eligibility with the program officer if anything is ambiguous.",
      "Run this RFP in Live Claude mode (or review manually) before making a go/no-go decision; this demo brief uses keyword heuristics only.",
    ],
  };
}
