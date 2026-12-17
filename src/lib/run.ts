import type { ManualOverrides, OrgProfile, RuleResult, SampleId } from "../types";
import type { AnalyzeResponse } from "./schema";

/** One screened opportunity, as kept in Recent Runs and used by exporters. */
export interface ScreeningRun {
  id: string;
  createdAt: string;
  title: string;
  org: OrgProfile;
  /** RFP text after PII redaction (what was actually analyzed). */
  rfpText: string;
  redactedCount: number;
  /** Set only when the text is an unedited built-in sample. */
  sampleId?: SampleId;
  overrides: ManualOverrides;
  stage1: RuleResult[];
  analysis?: AnalyzeResponse;
  analysisError?: string;
  /** Checked state of each human_verification_checklist item. */
  checklist: boolean[];
}
