import { describe, expect, it } from "vitest";
import {
  checkAwardCeiling,
  checkBudgetEligibility,
  checkDeadline,
  checkExcludedExpenses,
  checkGeography,
  checkIrsStatus,
  checkMatchingFunds,
  extractAwardRange,
  runPreChecks,
  summarizeRules,
} from "../src/lib/rules";
import { splitSentences } from "../src/lib/text";
import { SAMPLE_ORG } from "../src/data/sampleOrg";
import { buildSampleRfps } from "../src/data/samples";
import type { OrgProfile, RuleId } from "../src/types";

const TODAY = "2026-12-16";
const org: OrgProfile = { ...SAMPLE_ORG };
const s = (text: string) => splitSentences(text);
const input = (rfpText: string, extra: Partial<Parameters<typeof runPreChecks>[0]> = {}) => ({
  org,
  rfpText,
  today: TODAY,
  ...extra,
});

describe("checkDeadline", () => {
  it("flags an expired deadline as a disqualifier", () => {
    const text = "Applications are due November 30, 2026.";
    const r = checkDeadline(s(text), input(text));
    expect(r.status).toBe("disqualifier");
    expect(r.detail).toContain("16 days ago");
    expect(r.evidence).toBe(text);
  });

  it("passes a deadline comfortably in the future", () => {
    const text = "Full proposals must be submitted by 2/15/2027.";
    expect(checkDeadline(s(text), input(text)).status).toBe("pass");
  });

  it("warns when the deadline is within 14 days", () => {
    const text = "Deadline: December 23, 2026 at 5:00 p.m. Eastern.";
    const r = checkDeadline(s(text), input(text));
    expect(r.status).toBe("warning");
    expect(r.detail).toContain("7 days away");
  });

  it("warns when an earlier stage (e.g. LOI) has already passed", () => {
    const text = "Letters of inquiry were due December 1, 2026. Full proposals are due March 1, 2027.";
    expect(checkDeadline(s(text), input(text)).status).toBe("warning");
  });

  it("warns when no deadline is found", () => {
    expect(checkDeadline(s("We fund literacy."), input("We fund literacy.")).status).toBe("warning");
  });

  it("uses the manual override instead of text", () => {
    const text = "Applications are due March 1, 2027.";
    const r = checkDeadline(s(text), input(text, { overrides: { deadline: "2026-12-01" } }));
    expect(r.status).toBe("disqualifier");
    expect(r.detail).toContain("manual override");
  });

  it("ignores dates outside deadline context", () => {
    const text = "The foundation was established on January 4, 1998.";
    expect(checkDeadline(s(text), input(text)).status).toBe("warning");
  });
});

describe("award range", () => {
  it("parses ranges, up-to phrasing and k/million units", () => {
    expect(extractAwardRange(s("Grants of $15,000 to $50,000 will be awarded."))).toMatchObject({ floor: 15000, ceiling: 50000 });
    expect(extractAwardRange(s("Awards of up to $40k are offered."))).toMatchObject({ ceiling: 40000 });
    expect(extractAwardRange(s("Requests may not exceed $1.5 million."))).toMatchObject({ ceiling: 1_500_000 });
    expect(extractAwardRange(s("The maximum award is $1.5 million."))).toMatchObject({ ceiling: 1_500_000 });
  });

  it("ignores total-pool and budget amounts", () => {
    expect(extractAwardRange(s("A total of $400,000 is available this cycle."))).toEqual({});
    expect(extractAwardRange(s("Organizations with budgets under $2,000,000 may apply."))).toEqual({});
  });

  it("disqualifies when the ceiling is below the org minimum", () => {
    const text = "Mini-grants of up to $5,000 are available.";
    const r = checkAwardCeiling(s(text), input(text));
    expect(r.status).toBe("disqualifier");
    expect(r.detail).toContain("$5,000");
  });

  it("warns when the floor exceeds the org maximum", () => {
    const text = "Grants range from $100,000 to $500,000.";
    expect(checkAwardCeiling(s(text), input(text)).status).toBe("warning");
  });

  it("respects the award cap override", () => {
    const text = "Grants of $15,000 to $50,000 will be awarded.";
    const r = checkAwardCeiling(s(text), input(text, { overrides: { awardCap: 8000 } }));
    expect(r.status).toBe("disqualifier");
    expect(r.detail).toContain("manual override");
  });

  it("warns when no amount is stated", () => {
    expect(checkAwardCeiling(s("We support literacy."), input("We support literacy.")).status).toBe("warning");
  });
});

describe("checkIrsStatus", () => {
  const req = s("Eligible applicants must be 501(c)(3) public charities.");

  it("passes a 501(c)(3) org", () => {
    expect(checkIrsStatus(req, org).status).toBe("pass");
  });

  it("disqualifies a pending org when 501(c)(3) is explicitly required", () => {
    expect(checkIrsStatus(req, { ...org, irsStatus: "Pending 501(c)(3)" }).status).toBe("disqualifier");
  });

  it("disqualifies a 501(c)(4) when 501(c)(3) is required", () => {
    expect(checkIrsStatus(req, { ...org, irsStatus: "501(c)(4)" }).status).toBe("disqualifier");
  });

  it("handles fiscal sponsorship allowed vs. barred", () => {
    const fs = { ...org, irsStatus: "Fiscally Sponsored" as const };
    expect(checkIrsStatus(s("Fiscally sponsored projects are welcome to apply."), fs).status).toBe("pass");
    expect(checkIrsStatus(s("Fiscally sponsored projects are not eligible."), fs).status).toBe("disqualifier");
    expect(checkIrsStatus(req, fs).status).toBe("warning");
  });
});

describe("checkGeography", () => {
  it("passes when the restriction names the org's county", () => {
    const r = checkGeography(s("Applicants must be located in Montgomery County, Ohio."), org);
    expect(r.status).toBe("pass");
  });

  it("passes a statewide restriction covering the org's state", () => {
    expect(checkGeography(s("Open to nonprofits serving communities in Ohio and Indiana."), org).status).toBe("pass");
  });

  it("disqualifies an out-of-state restriction", () => {
    const r = checkGeography(s("Applicants must be located in and serve residents of King County, Washington."), org);
    expect(r.status).toBe("disqualifier");
    expect(r.detail).toMatch(/King County/);
  });

  it("disqualifies a different county in the same state", () => {
    expect(checkGeography(s("Applicants must be based in Franklin County, Ohio."), org).status).toBe("disqualifier");
  });

  it("passes when no restriction exists", () => {
    expect(checkGeography(s("We fund literacy nationwide."), org).status).toBe("pass");
  });

  it("warns on an ambiguous restriction", () => {
    expect(checkGeography(s("Applicants must be located in the Tri-River region."), org).status).toBe("warning");
  });
});

describe("checkBudgetEligibility", () => {
  it("disqualifies when org budget exceeds the cap", () => {
    expect(checkBudgetEligibility(s("Organizations with annual operating budgets under $500,000 are eligible."), org).status).toBe(
      "disqualifier",
    );
  });
  it("passes when within the cap", () => {
    expect(checkBudgetEligibility(s("Organizations with annual operating budgets under $2 million are eligible."), org).status).toBe(
      "pass",
    );
  });
  it("disqualifies when below a minimum", () => {
    expect(checkBudgetEligibility(s("Applicants must have operating budgets of at least $1,000,000."), org).status).toBe("disqualifier");
  });
});

describe("checkExcludedExpenses", () => {
  it("disqualifies capital-only funding when capital is excluded", () => {
    const r = checkExcludedExpenses(
      s("Funds are restricted exclusively to capital construction and renovation projects; program costs are not eligible."),
      org,
    );
    expect(r.status).toBe("disqualifier");
    expect(r.detail).toContain("capital construction");
  });

  it("passes when the RFP also prohibits those expenses", () => {
    const r = checkExcludedExpenses(s("Funds may not be used for capital construction, endowments, or lobbying."), org);
    expect(r.status).toBe("pass");
    expect(r.detail).toContain("also excludes");
  });

  it("warns on a neutral mention", () => {
    expect(checkExcludedExpenses(s("Proposals may include modest facility improvements."), org).status).toBe("warning");
  });

  it("does not treat 'capacity building' as a construction expense", () => {
    expect(checkExcludedExpenses(s("We fund capacity building and community building work."), org).status).toBe("pass");
  });
});

describe("checkMatchingFunds", () => {
  it("warns on a match requirement", () => {
    expect(checkMatchingFunds(s("Applicants must provide a 1:1 cash match."))).toMatchObject({ status: "warning" });
  });
  it("passes when no match is required", () => {
    expect(checkMatchingFunds(s("No matching funds are required."))).toMatchObject({ status: "pass" });
  });
});

describe("built-in samples produce the intended Stage 1 profile", () => {
  const samples = buildSampleRfps(TODAY);
  const statusOf = (id: string) => {
    const results = runPreChecks(input(samples.find((x) => x.id === id)!.text));
    return { results, by: Object.fromEntries(results.map((r) => [r.id, r.status])) as Record<RuleId, string> };
  };

  it("strong fit: all checks pass", () => {
    const { results } = statusOf("strong-fit");
    expect(summarizeRules(results)).toMatchObject({ overall: "clear", disqualifiers: 0, warnings: 0 });
  });

  it("partial fit: tight deadline and match warnings, no disqualifiers", () => {
    const { results, by } = statusOf("partial-fit");
    expect(by.deadline).toBe("warning");
    expect(by.matching_funds).toBe("warning");
    expect(summarizeRules(results)).toMatchObject({ overall: "caution", disqualifiers: 0 });
  });

  it("disqualifier: out-of-area geography and capital-only restriction", () => {
    const { results, by } = statusOf("disqualifier");
    expect(by.geography).toBe("disqualifier");
    expect(by.excluded_expenses).toBe("disqualifier");
    expect(summarizeRules(results).overall).toBe("disqualified");
  });

  it("every evidence snippet is a verbatim substring of the RFP", () => {
    for (const sample of samples) {
      for (const r of runPreChecks(input(sample.text))) {
        if (r.evidence) expect(sample.text).toContain(r.evidence);
      }
    }
  });
});
