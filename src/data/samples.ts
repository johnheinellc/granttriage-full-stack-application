// Three built-in sample RFPs. Dates are generated relative to "today" so the
// samples behave the same way no matter when a reviewer opens the app.
// All funders, programs and contacts are fictional.

import type { SampleId } from "../types";
import { addDays, formatIsoDate } from "../lib/text";

export interface SampleRfp {
  id: SampleId;
  label: string;
  expectation: string;
  text: string;
}

/** Unique first line of each sample, used to recognise samples server-side. */
export const SAMPLE_TITLES: Record<SampleId, string> = {
  "strong-fit": "Riverbend Civic Futures Fund — 2027 Community Learning Grants",
  "partial-fit": "Tri-State Digital Futures Collaborative — Rapid Response Digital Inclusion Challenge Grant",
  disqualifier: "Cascade Ridge Community Facilities Initiative — 2027 Capital Grants Program",
};

export function buildSampleRfps(todayIso: string): SampleRfp[] {
  const d = (days: number) => formatIsoDate(addDays(todayIso, days));

  return [
    {
      id: "strong-fit",
      label: "Strong fit",
      expectation: "Local community learning grant that matches geography, status, budget and award size.",
      text: `${SAMPLE_TITLES["strong-fit"]}
Request for Proposals

About the Fund
The Riverbend Civic Futures Fund invests in community-based programs that expand learning opportunities for children, youth, and adults in the Miami Valley.

Eligibility
Eligible applicants must be 501(c)(3) public charities located in and serving residents of Montgomery County, Ohio.
Organizations with annual operating budgets under $2,000,000 are eligible to apply.

Funding Priorities
Priority will be given to programs in youth literacy, adult basic education, digital inclusion, and workforce readiness.
Proposals should demonstrate measurable learning outcomes and active partnerships with schools, public libraries, or employers.

Award Information
Grants of $15,000 to $50,000 will be awarded for program and general operating support.
Grant periods are 12 months.
No matching funds are required.

Restrictions
Funds may not be used for capital construction, endowments, lobbying, or debt retirement.

Timeline
Full proposals are due by 5:00 p.m. Eastern on ${d(52)}.
Award decisions will be communicated within ten weeks of the deadline.

Contact
Questions may be directed to the program team at grants@riverbendfund.example or (555) 201-4477.`,
    },
    {
      id: "partial-fit",
      label: "Partial fit",
      expectation: "Eligible cause, but a tight deadline and a 1:1 cash match requirement.",
      text: `${SAMPLE_TITLES["partial-fit"]}

Overview
The Collaborative seeks proposals for programs that close the digital divide for low-income households, older adults, and job seekers.

Eligibility
Open to 501(c)(3) nonprofit organizations serving communities in Ohio, Indiana, and Kentucky.
Applicants must have at least two years of documented program outcomes in digital skills training.

Award Information
Awards of up to $40,000 are offered for 12-month projects.
A total of $400,000 is available this cycle.
Applicants must provide a 1:1 cash match; in-kind contributions may not count toward more than 25% of the required match.

Allowable Costs
Funds may support staff time, devices for participants, connectivity subsidies, and digital literacy instruction.
Equipment purchases may not exceed 30% of the request.

Timeline
Applications must be submitted through the online portal no later than ${d(9)}.
Late applications will not be reviewed.

Questions
Email digitalfutures@tristatecollab.example or call 555-318-2290 before submitting.`,
    },
    {
      id: "disqualifier",
      label: "Automatic disqualifier",
      expectation: "Out-of-area geography and capital-only restriction.",
      text: `${SAMPLE_TITLES.disqualifier}

Purpose
The Initiative supports nonprofit organizations that are expanding or modernizing community facilities.

Eligibility
Applicants must be located in and serve residents of King, Pierce, or Snohomish County, Washington.
Applicants must be 501(c)(3) organizations or units of local government.

Use of Funds
Funds are restricted exclusively to capital construction, major renovation, and facility acquisition projects; program and operating costs are not eligible.

Award Information
Grants range from $100,000 to $500,000 and require a 25% matching contribution from non-public sources.

Timeline
Letters of intent are due ${d(30)}, and invited full applications are due ${d(75)}.

Contact
Send questions to facilities@cascaderidge.example.`,
    },
  ];
}
