// Shared domain types used by the browser app, the Pages Function, and tests.

export const IRS_STATUSES = [
  "501(c)(3)",
  "Pending 501(c)(3)",
  "Fiscally Sponsored",
  "501(c)(4)",
  "Other / Unincorporated",
] as const;

export type IrsStatus = (typeof IRS_STATUSES)[number];

export interface OrgProfile {
  name: string;
  irsStatus: IrsStatus;
  city: string;
  county: string;
  /** Two-letter U.S. state code, e.g. "OH". */
  state: string;
  annualBudget: number;
  missionSummary: string;
  focusAreas: string[];
  minGrant: number;
  maxGrant: number;
  excludedExpenses: string[];
}

export type RuleStatus = "pass" | "warning" | "disqualifier";

export type RuleId =
  | "deadline"
  | "award_ceiling"
  | "irs_status"
  | "geography"
  | "excluded_expenses"
  | "budget_eligibility"
  | "matching_funds";

export interface RuleResult {
  id: RuleId;
  label: string;
  status: RuleStatus;
  detail: string;
  /** Verbatim snippet from the RFP that triggered the rule, when available. */
  evidence?: string;
}

export interface ManualOverrides {
  /** ISO date string YYYY-MM-DD. */
  deadline?: string;
  /** Maximum award in whole dollars. */
  awardCap?: number;
}

export type SampleId = "strong-fit" | "partial-fit" | "disqualifier";

export type AnalysisMode = "live" | "demo";
