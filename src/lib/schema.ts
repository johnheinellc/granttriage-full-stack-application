import { z } from "zod";
import { IRS_STATUSES } from "../types";

/** Exact sentinel Claude must use when a fact is not in the RFP. */
export const NOT_STATED = "Not stated in text";

/** Maximum characters of RFP text accepted by the client and the API. */
export const MAX_RFP_CHARS = 25_000;

// ---------------------------------------------------------------------------
// Fit Brief: the JSON contract Claude must return (validated server-side and
// again in the browser).
// ---------------------------------------------------------------------------

const ExtractedField = z
  .object({
    value: z.string().min(1).max(600),
    source_quote: z.string().min(1).max(1200),
  })
  .strict();

export const EXTRACTED_RULE_KEYS = [
  "deadline",
  "award_range",
  "geography",
  "matching_requirement",
  "eligibility_summary",
  "excluded_expenses",
] as const;

export type ExtractedRuleKey = (typeof EXTRACTED_RULE_KEYS)[number];

export const FitBriefSchema = z
  .object({
    extracted_rules: z
      .object({
        deadline: ExtractedField,
        award_range: ExtractedField,
        geography: ExtractedField,
        matching_requirement: ExtractedField,
        eligibility_summary: ExtractedField,
        excluded_expenses: ExtractedField,
      })
      .strict(),
    fit_score: z.number().int().min(0).max(100),
    verdict: z.enum(["Pursue", "Review Carefully", "Skip"]),
    alignment_points: z
      .array(z.object({ point: z.string().min(1).max(600), rfp_quote: z.string().min(1).max(1200) }).strict())
      .max(10),
    conflicts_or_gaps: z
      .array(z.object({ issue: z.string().min(1).max(600), rfp_quote: z.string().min(1).max(1200) }).strict())
      .max(10),
    human_verification_checklist: z.array(z.string().min(1).max(400)).min(3).max(5),
  })
  .strict();

export type FitBrief = z.infer<typeof FitBriefSchema>;
export type Verdict = FitBrief["verdict"];

/**
 * JSON Schema sent to the Messages API as `output_config.format`.
 * Hand-written because structured outputs do not accept numeric/length
 * constraints; those are enforced by the zod schema above after parsing.
 */
const fieldJson = {
  type: "object",
  properties: {
    value: { type: "string" },
    source_quote: { type: "string" },
  },
  required: ["value", "source_quote"],
  additionalProperties: false,
} as const;

export const FIT_BRIEF_JSON_SCHEMA = {
  type: "object",
  properties: {
    extracted_rules: {
      type: "object",
      properties: Object.fromEntries(EXTRACTED_RULE_KEYS.map((k) => [k, fieldJson])),
      required: [...EXTRACTED_RULE_KEYS],
      additionalProperties: false,
    },
    fit_score: { type: "integer" },
    verdict: { type: "string", enum: ["Pursue", "Review Carefully", "Skip"] },
    alignment_points: {
      type: "array",
      items: {
        type: "object",
        properties: { point: { type: "string" }, rfp_quote: { type: "string" } },
        required: ["point", "rfp_quote"],
        additionalProperties: false,
      },
    },
    conflicts_or_gaps: {
      type: "array",
      items: {
        type: "object",
        properties: { issue: { type: "string" }, rfp_quote: { type: "string" } },
        required: ["issue", "rfp_quote"],
        additionalProperties: false,
      },
    },
    human_verification_checklist: { type: "array", items: { type: "string" } },
  },
  required: [
    "extracted_rules",
    "fit_score",
    "verdict",
    "alignment_points",
    "conflicts_or_gaps",
    "human_verification_checklist",
  ],
  additionalProperties: false,
} as const;

// ---------------------------------------------------------------------------
// Request / response envelopes for /api/analyze
// ---------------------------------------------------------------------------

export const OrgProfileSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    irsStatus: z.enum(IRS_STATUSES),
    city: z.string().max(100),
    county: z.string().max(100),
    state: z.string().max(40),
    annualBudget: z.number().nonnegative().max(1e11),
    missionSummary: z.string().max(1000),
    focusAreas: z.array(z.string().max(80)).max(20),
    minGrant: z.number().nonnegative().max(1e10),
    maxGrant: z.number().nonnegative().max(1e10),
    excludedExpenses: z.array(z.string().max(80)).max(20),
  })
  .strict();

export const RuleResultSchema = z
  .object({
    id: z.enum([
      "deadline",
      "award_ceiling",
      "irs_status",
      "geography",
      "excluded_expenses",
      "budget_eligibility",
      "matching_funds",
    ]),
    label: z.string().max(120),
    status: z.enum(["pass", "warning", "disqualifier"]),
    detail: z.string().max(1000),
    evidence: z.string().max(1500).optional(),
  })
  .strict();

export const AnalyzeRequestSchema = z
  .object({
    rfp_text: z.string().trim().min(50, "RFP text is too short to analyze (50 characters minimum).").max(MAX_RFP_CHARS),
    org: OrgProfileSchema,
    stage1: z.array(RuleResultSchema).max(20),
    sample_id: z.enum(["strong-fit", "partial-fit", "disqualifier"]).optional(),
    today: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional(),
  })
  .strict();

export type AnalyzeRequest = z.infer<typeof AnalyzeRequestSchema>;

export const AnalyzeResponseSchema = z.object({
  mode: z.enum(["live", "demo"]),
  demo_reason: z.string().optional(),
  model: z.string().optional(),
  generated_at: z.string(),
  brief: FitBriefSchema,
  evidence_check: z.object({
    total_quotes: z.number(),
    verified_quotes: z.number(),
    unverified_quotes: z.array(z.string()),
  }),
});

export type AnalyzeResponse = z.infer<typeof AnalyzeResponseSchema>;
