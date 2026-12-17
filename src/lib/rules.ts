// Stage 1: deterministic, explainable pre-checks.
// Pure functions with no I/O so they run instantly in the browser and are
// easy to unit test. These are heuristics: each result shows the verbatim
// RFP sentence that triggered it so a human can confirm or override it.

import type { ManualOverrides, OrgProfile, RuleResult, RuleStatus } from "../types";
import {
  daysBetween,
  escapeRegExp,
  findDates,
  findMoney,
  formatIsoDate,
  formatUSD,
  splitSentences,
  US_STATES,
} from "./text";

export interface PreCheckInput {
  org: OrgProfile;
  rfpText: string;
  overrides?: ManualOverrides;
  /** Today's date as ISO YYYY-MM-DD (injected for deterministic tests). */
  today: string;
}

/** Deadlines this close are flagged as tight. */
export const TIGHT_DEADLINE_DAYS = 14;

export function runPreChecks(input: PreCheckInput): RuleResult[] {
  const sentences = splitSentences(input.rfpText);
  return [
    checkDeadline(sentences, input),
    checkAwardCeiling(sentences, input),
    checkIrsStatus(sentences, input.org),
    checkGeography(sentences, input.org),
    checkBudgetEligibility(sentences, input.org),
    checkExcludedExpenses(sentences, input.org),
    checkMatchingFunds(sentences),
  ];
}

export interface RuleSummary {
  passes: number;
  warnings: number;
  disqualifiers: number;
  overall: "clear" | "caution" | "disqualified";
}

export function summarizeRules(results: RuleResult[]): RuleSummary {
  const count = (s: RuleStatus) => results.filter((r) => r.status === s).length;
  const disqualifiers = count("disqualifier");
  const warnings = count("warning");
  return {
    passes: count("pass"),
    warnings,
    disqualifiers,
    overall: disqualifiers > 0 ? "disqualified" : warnings > 0 ? "caution" : "clear",
  };
}

// ---------------------------------------------------------------------------
// Deadline
// ---------------------------------------------------------------------------

const DEADLINE_CONTEXT =
  /\b(deadline|due|must be (?:received|submitted)|submit(?:ted)? (?:by|no later than)|no later than|closes?|closing date|accepted (?:through|until))\b/i;

export function checkDeadline(sentences: string[], input: PreCheckInput): RuleResult {
  const label = "Application deadline";
  const { today, overrides } = input;

  const candidates: { date: string; sentence?: string }[] = [];
  let source: "override" | "text" = "text";

  if (overrides?.deadline && /^\d{4}-\d{2}-\d{2}$/.test(overrides.deadline)) {
    source = "override";
    candidates.push({ date: overrides.deadline });
  } else {
    for (const s of sentences) {
      if (!DEADLINE_CONTEXT.test(s)) continue;
      for (const d of findDates(s)) candidates.push({ date: d, sentence: s });
    }
  }

  if (candidates.length === 0) {
    return {
      id: "deadline",
      label,
      status: "warning",
      detail: "No deadline detected in the text. Confirm the due date on the funder's portal before investing drafting time.",
    };
  }

  const sorted = [...candidates].sort((a, b) => a.date.localeCompare(b.date));
  const upcoming = sorted.filter((c) => c.date >= today);
  const past = sorted.filter((c) => c.date < today);
  const via = source === "override" ? " (manual override)" : "";

  if (upcoming.length === 0) {
    const last = past[past.length - 1];
    const ago = daysBetween(last.date, today);
    return {
      id: "deadline",
      label,
      status: "disqualifier",
      detail: `Deadline ${formatIsoDate(last.date)}${via} passed ${ago} day${ago === 1 ? "" : "s"} ago.`,
      evidence: last.sentence,
    };
  }

  const next = upcoming[0];
  const days = daysBetween(today, next.date);
  if (days <= TIGHT_DEADLINE_DAYS) {
    return {
      id: "deadline",
      label,
      status: "warning",
      detail: `Tight timeline: ${formatIsoDate(next.date)}${via} is ${days === 0 ? "today" : `${days} day${days === 1 ? "" : "s"} away`}. Confirm staff capacity and whether a letter of inquiry is required first.`,
      evidence: next.sentence,
    };
  }
  if (past.length > 0) {
    return {
      id: "deadline",
      label,
      status: "warning",
      detail: `Next deadline is ${formatIsoDate(next.date)} (${days} days away), but an earlier date (${formatIsoDate(past[past.length - 1].date)}) has passed. Confirm that earlier stage was not required.`,
      evidence: past[past.length - 1].sentence,
    };
  }
  return {
    id: "deadline",
    label,
    status: "pass",
    detail: `Deadline ${formatIsoDate(next.date)}${via} is ${days} days away.`,
    evidence: next.sentence,
  };
}

// ---------------------------------------------------------------------------
// Award ceiling / floor
// ---------------------------------------------------------------------------

const NOT_AWARD_CONTEXT = /\b(total|pool|budgets?|revenue|expenses? of|in funding (?:is|will be) available|available this cycle)\b/i;
const AWARD_CONTEXT = /\b(award|grant|request|funding|up to|maximum|not to exceed|ceiling)/i;
const CEILING_PREFIX = /(up to|maximum(?: award| request| grant)?(?: amount)?(?: of| is)?|(?:may |must |shall |will )?not (?:to )?exceed|no more than|ceiling of|cap(?:ped)? (?:of|at))\s*$/i;
const FLOOR_PREFIX = /(minimum(?: award| request| grant)?(?: amount)?(?: of| is)?|at least|no less than)\s*$/i;
const RANGE_BETWEEN = /^\s*(?:to|-|–|—|and|through)\s*$/i;

export interface AwardRange {
  floor?: number;
  ceiling?: number;
  sentence?: string;
}

export function extractAwardRange(sentences: string[]): AwardRange {
  for (const s of sentences) {
    if (!AWARD_CONTEXT.test(s) || NOT_AWARD_CONTEXT.test(s)) continue;
    const money = findMoney(s);
    if (money.length === 0) continue;

    // Range: "$15,000 to $50,000", "between $5k and $20k"
    for (let i = 0; i < money.length - 1; i++) {
      const a = money[i];
      const b = money[i + 1];
      const between = s.slice(a.index + a.raw.length, b.index);
      if (RANGE_BETWEEN.test(between) && b.amount >= a.amount) {
        return { floor: a.amount, ceiling: b.amount, sentence: s };
      }
    }

    let floor: number | undefined;
    let ceiling: number | undefined;
    for (const m of money) {
      const before = s.slice(Math.max(0, m.index - 40), m.index);
      if (CEILING_PREFIX.test(before)) ceiling = Math.max(ceiling ?? 0, m.amount);
      else if (FLOOR_PREFIX.test(before)) floor = Math.min(floor ?? Infinity, m.amount);
    }
    if (floor !== undefined || ceiling !== undefined) return { floor, ceiling, sentence: s };

    // A single amount in an award sentence, e.g. "Each grantee will receive $25,000."
    if (money.length === 1 && /\b(award|grant)/i.test(s)) {
      return { floor: money[0].amount, ceiling: money[0].amount, sentence: s };
    }
  }
  return {};
}

export function checkAwardCeiling(sentences: string[], input: PreCheckInput): RuleResult {
  const label = "Award size vs. your target range";
  const { org, overrides } = input;
  const extracted = extractAwardRange(sentences);
  const ceiling = overrides?.awardCap && overrides.awardCap > 0 ? overrides.awardCap : extracted.ceiling;
  const floor = extracted.floor;
  const via = overrides?.awardCap ? " (manual override)" : "";
  const target = `${formatUSD(org.minGrant)}–${formatUSD(org.maxGrant)}`;

  if (ceiling === undefined && floor === undefined) {
    return {
      id: "award_ceiling",
      label,
      status: "warning",
      detail: `No award amount detected. Confirm the award range fits your target of ${target}.`,
    };
  }
  if (ceiling !== undefined && ceiling < org.minGrant) {
    return {
      id: "award_ceiling",
      label,
      status: "disqualifier",
      detail: `Award ceiling ${formatUSD(ceiling)}${via} is below your minimum grant size of ${formatUSD(org.minGrant)}.`,
      evidence: overrides?.awardCap ? undefined : extracted.sentence,
    };
  }
  if (floor !== undefined && floor > org.maxGrant) {
    return {
      id: "award_ceiling",
      label,
      status: "warning",
      detail: `Minimum award ${formatUSD(floor)} exceeds your maximum target of ${formatUSD(org.maxGrant)}. Confirm you can manage and report on a grant this size.`,
      evidence: extracted.sentence,
    };
  }
  const range =
    floor !== undefined && ceiling !== undefined && floor !== ceiling
      ? `${formatUSD(floor)}–${formatUSD(ceiling)}`
      : `up to ${formatUSD(ceiling ?? floor)}`;
  return {
    id: "award_ceiling",
    label,
    status: "pass",
    detail: `Award ${range}${via} overlaps your target range of ${target}.`,
    evidence: overrides?.awardCap ? undefined : extracted.sentence,
  };
}

// ---------------------------------------------------------------------------
// IRS status
// ---------------------------------------------------------------------------

const C3 = /501\s?\(\s?c\s?\)\s?\(\s?3\s?\)/i;
const REQUIREMENT_WORDS = /\b(must|required|requires|eligible|eligibility|only|limited to|open to|applicants? (?:are|must))\b/i;
const FISCAL_SPONSOR = /\bfiscal(?:ly)?[\s-]+sponsor(?:ed|ship|s)?\b/i;
const NEGATIVE = /\b(not|no|ineligible|cannot|may not|will not|won't|excluded|prohibited)\b/i;

export function checkIrsStatus(sentences: string[], org: OrgProfile): RuleResult {
  const label = "IRS / legal status";
  const requirement = sentences.find((s) => C3.test(s) && REQUIREMENT_WORDS.test(s));
  const sponsorSentence = sentences.find((s) => FISCAL_SPONSOR.test(s));
  const sponsorBarred = sponsorSentence ? NEGATIVE.test(sponsorSentence) : false;
  const sponsorAllowed = sponsorSentence ? !sponsorBarred : false;

  const result = (status: RuleStatus, detail: string, evidence?: string): RuleResult => ({
    id: "irs_status",
    label,
    status,
    detail,
    evidence,
  });

  switch (org.irsStatus) {
    case "501(c)(3)":
      return requirement
        ? result("pass", "RFP requires 501(c)(3) status, which matches your profile.", requirement)
        : result("pass", "No explicit IRS status requirement detected; your 501(c)(3) status is the most widely accepted.");
    case "Fiscally Sponsored":
      if (sponsorBarred) return result("disqualifier", "RFP states fiscally sponsored projects are not eligible.", sponsorSentence);
      if (sponsorAllowed) return result("pass", "RFP indicates fiscally sponsored projects may apply.", sponsorSentence);
      if (requirement)
        return result(
          "warning",
          "RFP requires 501(c)(3) status and does not say whether fiscal sponsorship qualifies. Ask the program officer before drafting.",
          requirement,
        );
      return result("pass", "No explicit IRS status requirement detected.");
    case "Pending 501(c)(3)":
      if (requirement && sponsorAllowed)
        return result("warning", "RFP requires 501(c)(3) status but allows fiscal sponsors; you may need to apply through a sponsor.", requirement);
      if (requirement)
        return result("disqualifier", "RFP explicitly requires 501(c)(3) status; your determination is still pending.", requirement);
      return result("warning", "No explicit IRS requirement detected, but confirm the funder accepts applicants with a pending determination.");
    default:
      if (requirement)
        return result("disqualifier", `RFP explicitly requires 501(c)(3) status; your profile lists ${org.irsStatus}.`, requirement);
      return result("warning", `No explicit IRS requirement detected. Confirm the funder accepts ${org.irsStatus} organizations.`);
  }
}

// ---------------------------------------------------------------------------
// Geography
// ---------------------------------------------------------------------------

const GEO_RESTRICTION =
  /\b(must be (?:located|based|headquartered)|located in|based in|serv(?:e|es|ing) (?:residents|communities|people|youth|families)(?: of| in)?|limited to (?:organizations|nonprofits|applicants|programs|projects)|eligible (?:geograph\w*|service areas?|counties|regions?)|service area|geographic(?:al)? (?:focus|eligibility|restriction|area)|only (?:organizations|nonprofits|applicants|programs) (?:in|from|located|serving)|within the (?:city|county|state|region) of)/i;
const ANY_COUNTY = /\b[A-Z][a-zA-Z.'-]+(?:\s[A-Z][a-zA-Z.'-]+)?\s(?:County|Counties|Parish|Borough)\b/;

function containsWord(haystack: string, needle: string, caseSensitive = false): boolean {
  if (!needle.trim()) return false;
  return new RegExp(`\\b${escapeRegExp(needle.trim())}\\b`, caseSensitive ? "" : "i").test(haystack);
}

function mentionsState(text: string, code: string): boolean {
  const upper = code.trim().toUpperCase();
  const name = US_STATES[upper] ?? code.trim();
  return containsWord(text, name) || (upper.length === 2 && containsWord(text, upper, true));
}

function mentionsAnyOtherState(text: string, code: string): string | undefined {
  const upper = code.trim().toUpperCase();
  for (const [abbr, name] of Object.entries(US_STATES)) {
    if (abbr === upper) continue;
    // "Washington" alone could mean D.C. or a street name; require stronger signals for it.
    if (containsWord(text, name) && !(name === "Washington" && /Washington,?\s?D\.?C\.?/.test(text))) return name;
  }
  return undefined;
}

export function checkGeography(sentences: string[], org: OrgProfile): RuleResult {
  const label = "Geographic eligibility";
  const restrictions = sentences.filter((s) => GEO_RESTRICTION.test(s));
  const place = [org.city, org.county, US_STATES[org.state.toUpperCase()] ?? org.state].filter(Boolean).join(", ");

  if (restrictions.length === 0) {
    return { id: "geography", label, status: "pass", detail: "No geographic restriction detected in the text." };
  }

  const joined = restrictions.join(" ");
  const countyBase = org.county.replace(/\s+(County|Parish|Borough)$/i, "").trim();
  const localMatch =
    containsWord(joined, org.city) ||
    (countyBase ? new RegExp(`\\b${escapeRegExp(countyBase)}\\s+(County|Parish|Borough|Co\\.)`, "i").test(joined) : false);
  const stateMatch = mentionsState(joined, org.state);
  const evidence = restrictions[0];

  if (localMatch) {
    const match = restrictions.find((s) => containsWord(s, org.city) || (countyBase && containsWord(s, countyBase))) ?? evidence;
    return { id: "geography", label, status: "pass", detail: `Restriction names your service area (${place}).`, evidence: match };
  }

  const namedCounty = joined.match(ANY_COUNTY)?.[0];
  if (stateMatch) {
    if (namedCounty) {
      return {
        id: "geography",
        label,
        status: "disqualifier",
        detail: `Eligibility appears limited to ${namedCounty}; your profile lists ${place}.`,
        evidence: restrictions.find((s) => ANY_COUNTY.test(s)) ?? evidence,
      };
    }
    return { id: "geography", label, status: "pass", detail: `Restriction covers your state (${place}).`, evidence };
  }

  const otherState = mentionsAnyOtherState(joined, org.state);
  if (otherState || namedCounty) {
    return {
      id: "geography",
      label,
      status: "disqualifier",
      detail: `Out of area: eligibility names ${namedCounty ?? otherState}${namedCounty && otherState ? `, ${otherState}` : ""}, but your service area is ${place}.`,
      evidence,
    };
  }

  return {
    id: "geography",
    label,
    status: "warning",
    detail: `A geographic restriction is present but does not name your area (${place}). Verify the funder's service area.`,
    evidence,
  };
}

// ---------------------------------------------------------------------------
// Operating budget eligibility
// ---------------------------------------------------------------------------

const BUDGET_CONTEXT = /\b(?:operating )?budgets?\b|\bannual (?:revenue|expenses)\b/i;
const BUDGET_MAX_PREFIX = /(under|below|less than|not exceed(?:ing)?|no (?:more|greater) than|up to|maximum of|smaller than)\s*$/i;
const BUDGET_MIN_PREFIX = /(at least|over|above|more than|exceeding|minimum of|greater than)\s*$/i;

export function checkBudgetEligibility(sentences: string[], org: OrgProfile): RuleResult {
  const label = "Operating budget eligibility";
  for (const s of sentences) {
    if (!BUDGET_CONTEXT.test(s)) continue;
    const money = findMoney(s);
    if (money.length === 0) continue;
    let maxBudget: number | undefined;
    let minBudget: number | undefined;
    for (let i = 0; i < money.length; i++) {
      const m = money[i];
      const before = s.slice(Math.max(0, m.index - 30), m.index);
      if (BUDGET_MAX_PREFIX.test(before)) maxBudget = m.amount;
      else if (BUDGET_MIN_PREFIX.test(before)) minBudget = m.amount;
      else if (i < money.length - 1 && /^\s*(?:to|-|–|—|and)\s*$/.test(s.slice(m.index + m.raw.length, money[i + 1].index))) {
        minBudget = m.amount;
        maxBudget = money[i + 1].amount;
        break;
      }
    }
    if (maxBudget === undefined && minBudget === undefined) continue;
    if (maxBudget !== undefined && org.annualBudget > maxBudget) {
      return {
        id: "budget_eligibility",
        label,
        status: "disqualifier",
        detail: `Your operating budget (${formatUSD(org.annualBudget)}) exceeds the stated limit of ${formatUSD(maxBudget)}.`,
        evidence: s,
      };
    }
    if (minBudget !== undefined && org.annualBudget < minBudget) {
      return {
        id: "budget_eligibility",
        label,
        status: "disqualifier",
        detail: `Your operating budget (${formatUSD(org.annualBudget)}) is below the stated minimum of ${formatUSD(minBudget)}.`,
        evidence: s,
      };
    }
    return {
      id: "budget_eligibility",
      label,
      status: "pass",
      detail: `Your operating budget (${formatUSD(org.annualBudget)}) is within the stated limits.`,
      evidence: s,
    };
  }
  return { id: "budget_eligibility", label, status: "pass", detail: "No operating-budget limits detected in the text." };
}

// ---------------------------------------------------------------------------
// Excluded expense types
// ---------------------------------------------------------------------------

const EXPENSE_KEYWORDS: Array<[RegExp, string[]]> = [
  [/capital|construction|building|facilit|renovat/i, ["capital", "construction", "renovation", "renovations", "facility", "facilities", "bricks and mortar", "building", "buildings"]],
  [/endow/i, ["endowment", "endowments"]],
  [/lobby|political/i, ["lobbying", "political campaign", "political campaigns"]],
  [/debt|deficit/i, ["debt", "debts", "deficit", "deficits"]],
  [/equip|vehicle/i, ["equipment", "vehicle", "vehicles"]],
  [/religio/i, ["religious"]],
  [/fundrais|gala/i, ["fundraising", "fundraiser", "fundraisers", "gala"]],
];

const STOP_WORDS = new Set(["costs", "expenses", "general", "other", "funding", "support", "projects"]);

export function keywordsForExpense(tag: string): string[] {
  for (const [re, words] of EXPENSE_KEYWORDS) if (re.test(tag)) return words;
  const lower = tag.toLowerCase().trim();
  const words = lower.split(/\s+/).filter((w) => w.length >= 5 && !STOP_WORDS.has(w));
  return Array.from(new Set([lower, ...words])).filter(Boolean);
}

// Phrases that contain an expense keyword but mean something else.
const FALSE_FRIENDS = /\b(capacity|community|team|coalition|relationship|skill|trust|movement|consensus|field)[\s-]building\b|\bhuman capital\b|\bsocial capital\b|\bcapital region\b|\bfacilitat\w*/gi;

const RESTRICTIVE = /\b(only|exclusively|solely|restricted to|limited to|must be used (?:for|to)|reserved for|dedicated to)\b/i;

function clauses(sentence: string): string[] {
  return sentence.split(/;|\s[—–]\s|\s-\s|\bbut\b|\bwhereas\b|\bwhile\b|\bhowever\b/i).map((c) => c.trim()).filter(Boolean);
}

export function checkExcludedExpenses(sentences: string[], org: OrgProfile): RuleResult {
  const label = "Excluded expense types";
  if (org.excludedExpenses.length === 0) {
    return { id: "excluded_expenses", label, status: "pass", detail: "Your profile lists no excluded expense types." };
  }

  let restricted: { tag: string; sentence: string } | undefined;
  let mentioned: { tag: string; sentence: string } | undefined;
  const alsoExcluded: string[] = [];

  for (const tag of org.excludedExpenses) {
    const pattern = new RegExp(`\\b(${keywordsForExpense(tag).map(escapeRegExp).join("|")})\\b`, "i");
    for (const s of sentences) {
      const cleaned = s.replace(FALSE_FRIENDS, " ");
      if (!pattern.test(cleaned)) continue;
      for (const clause of clauses(cleaned)) {
        if (!pattern.test(clause)) continue;
        if (NEGATIVE.test(clause)) {
          if (!alsoExcluded.includes(tag)) alsoExcluded.push(tag);
        } else if (RESTRICTIVE.test(clause)) {
          restricted ??= { tag, sentence: s };
        } else {
          mentioned ??= { tag, sentence: s };
        }
      }
    }
  }

  if (restricted) {
    return {
      id: "excluded_expenses",
      label,
      status: "disqualifier",
      detail: `Funds appear restricted to "${restricted.tag}", which your organization does not pursue.`,
      evidence: restricted.sentence,
    };
  }
  if (mentioned) {
    return {
      id: "excluded_expenses",
      label,
      status: "warning",
      detail: `RFP mentions "${mentioned.tag}", which you exclude. Confirm it is optional rather than required.`,
      evidence: mentioned.sentence,
    };
  }
  return {
    id: "excluded_expenses",
    label,
    status: "pass",
    detail: alsoExcluded.length
      ? `No conflict: the RFP also excludes ${alsoExcluded.join(", ")}.`
      : "No conflicts with your excluded expense types detected.",
  };
}

// ---------------------------------------------------------------------------
// Matching funds / cost share
// ---------------------------------------------------------------------------

const MATCH = /\b(match(?:ing)?(?: funds?| requirement| contribution| grant)?|cost[\s-]shar(?:e|ing)|1:1|dollar[\s-]for[\s-]dollar|in-kind contribution)\b/i;

export function checkMatchingFunds(sentences: string[]): RuleResult {
  const label = "Matching funds / cost share";
  for (const s of sentences) {
    for (const clause of clauses(s)) {
      if (!MATCH.test(clause)) continue;
      if (/\b(no|not required|does not require|is not|are not|without)\b/i.test(clause)) {
        return { id: "matching_funds", label, status: "pass", detail: "RFP states no match is required.", evidence: s };
      }
      return {
        id: "matching_funds",
        label,
        status: "warning",
        detail: "A matching-fund or cost-share requirement appears. Confirm you can document committed matching dollars or in-kind support.",
        evidence: s,
      };
    }
  }
  return { id: "matching_funds", label, status: "pass", detail: "No matching-fund requirement detected." };
}
