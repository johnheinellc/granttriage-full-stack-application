import { useState } from "react";
import { IRS_STATUSES, type IrsStatus, type OrgProfile } from "../types";
import { US_STATES, formatUSD } from "../lib/text";
import { TagInput } from "./TagInput";

interface Props {
  org: OrgProfile;
  onChange: (org: OrgProfile) => void;
  onReset: () => void;
}

function toNumber(value: string): number {
  const n = Number(value.replace(/[^0-9.]/g, ""));
  return Number.isFinite(n) ? n : 0;
}

export function OrgProfilePanel({ org, onChange, onReset }: Props) {
  const set = <K extends keyof OrgProfile>(key: K, value: OrgProfile[K]) => onChange({ ...org, [key]: value });
  // Start collapsed on phones so the RFP input and results are reachable quickly.
  const [initiallyOpen] = useState(() => typeof window === "undefined" || window.innerWidth > 960);
  const rangeInvalid = org.maxGrant > 0 && org.minGrant > org.maxGrant;

  return (
    <section className="card" aria-labelledby="org-heading">
      <details open={initiallyOpen}>
        <summary>
          <span className="step">1</span>
          <span>
            <h2 id="org-heading">Organization Profile</h2>
            <span className="summary-sub">
              {org.name || "Unnamed organization"} · {org.irsStatus} · {org.city || "—"}, {org.state} · budget{" "}
              {formatUSD(org.annualBudget)}
            </span>
          </span>
        </summary>

        <p className="hint">Saved in this browser only (localStorage). Edit to match your nonprofit.</p>

        <div className="grid-2">
          <div className="field span-2">
            <label htmlFor="org-name">Organization name</label>
            <input id="org-name" value={org.name} maxLength={200} onChange={(e) => set("name", e.target.value)} />
          </div>

          <div className="field">
            <label htmlFor="org-irs">IRS status</label>
            <select id="org-irs" value={org.irsStatus} onChange={(e) => set("irsStatus", e.target.value as IrsStatus)}>
              {IRS_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="org-budget">Annual operating budget ($)</label>
            <input
              id="org-budget"
              inputMode="numeric"
              value={org.annualBudget ? org.annualBudget.toLocaleString("en-US") : ""}
              onChange={(e) => set("annualBudget", toNumber(e.target.value))}
            />
          </div>

          <fieldset className="span-2 fieldset-inline">
            <legend>Primary service geography</legend>
            <div className="field">
              <label htmlFor="org-city">City</label>
              <input id="org-city" value={org.city} maxLength={100} onChange={(e) => set("city", e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="org-county">County</label>
              <input id="org-county" value={org.county} maxLength={100} onChange={(e) => set("county", e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="org-state">State</label>
              <select id="org-state" value={org.state} onChange={(e) => set("state", e.target.value)}>
                {Object.entries(US_STATES).map(([code, name]) => (
                  <option key={code} value={code}>
                    {name}
                  </option>
                ))}
              </select>
            </div>
          </fieldset>

          <fieldset className="span-2 fieldset-inline">
            <legend>Grant size sought</legend>
            <div className="field">
              <label htmlFor="org-min">Minimum ($)</label>
              <input
                id="org-min"
                inputMode="numeric"
                value={org.minGrant ? org.minGrant.toLocaleString("en-US") : ""}
                aria-invalid={rangeInvalid}
                onChange={(e) => set("minGrant", toNumber(e.target.value))}
              />
            </div>
            <div className="field">
              <label htmlFor="org-max">Maximum ($)</label>
              <input
                id="org-max"
                inputMode="numeric"
                value={org.maxGrant ? org.maxGrant.toLocaleString("en-US") : ""}
                aria-invalid={rangeInvalid}
                onChange={(e) => set("maxGrant", toNumber(e.target.value))}
              />
            </div>
            {rangeInvalid && (
              <p className="field-error span-2" role="alert">
                Minimum is larger than maximum.
              </p>
            )}
          </fieldset>

          <div className="field span-2">
            <label htmlFor="org-mission">Mission summary (one or two sentences)</label>
            <textarea
              id="org-mission"
              rows={3}
              maxLength={1000}
              value={org.missionSummary}
              onChange={(e) => set("missionSummary", e.target.value)}
            />
          </div>

          <div className="span-2">
            <TagInput
              label="Target focus areas"
              hint="Press Enter or comma to add a tag."
              tags={org.focusAreas}
              onChange={(t) => set("focusAreas", t)}
              placeholder="e.g. food security"
            />
          </div>
          <div className="span-2">
            <TagInput
              label="Excluded expense types"
              hint="Funding restricted to these triggers a disqualifier."
              tags={org.excludedExpenses}
              onChange={(t) => set("excludedExpenses", t)}
              placeholder="e.g. capital construction"
            />
          </div>
        </div>

        <div className="actions">
          <button type="button" className="btn btn-secondary" onClick={onReset}>
            Reset to Sample Nonprofit
          </button>
        </div>
      </details>
    </section>
  );
}
