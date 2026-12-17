import type { OrgProfile } from "../types";

/** Realistic (fictional) sample nonprofit used to pre-fill the profile panel. */
export const SAMPLE_ORG: OrgProfile = {
  name: "Riverbend Community Learning Collaborative",
  irsStatus: "501(c)(3)",
  city: "Dayton",
  county: "Montgomery County",
  state: "OH",
  annualBudget: 850_000,
  missionSummary:
    "Neighborhood-based literacy, adult education, and digital skills programs for low-income families in Dayton's west side, delivered with public libraries and schools.",
  focusAreas: ["youth literacy", "adult basic education", "digital inclusion", "workforce readiness"],
  minGrant: 10_000,
  maxGrant: 75_000,
  excludedExpenses: ["capital construction", "endowments", "lobbying", "debt retirement"],
};
