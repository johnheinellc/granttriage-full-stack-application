import type { RuleResult, RuleStatus } from "../types";
import { summarizeRules } from "../lib/rules";
import { STATUS_LABELS } from "../lib/export";

const ICONS: Record<RuleStatus, string> = { pass: "✓", warning: "!", disqualifier: "✕" };

export function StatusPill({ status }: { status: RuleStatus }) {
  return (
    <span className={`pill pill-${status}`}>
      <span aria-hidden="true">{ICONS[status]}</span> {STATUS_LABELS[status]}
    </span>
  );
}

export function Stage1Results({ results }: { results: RuleResult[] }) {
  const s = summarizeRules(results);
  const headline =
    s.overall === "disqualified"
      ? `${s.disqualifiers} likely disqualifier${s.disqualifiers === 1 ? "" : "s"} found`
      : s.overall === "caution"
        ? `No disqualifiers · ${s.warnings} warning${s.warnings === 1 ? "" : "s"} to review`
        : "All pre-checks passed";

  return (
    <section className="card" aria-labelledby="stage1-heading">
      <div className="card-head">
        <h2 id="stage1-heading">Stage 1 · Deterministic Pre-Checks</h2>
        <span className={`overall overall-${s.overall}`}>{headline}</span>
      </div>
      <p className="hint">Instant, rule-based checks run in your browser before Claude. Heuristic: confirm against the RFP.</p>
      <ul className="rule-list">
        {results.map((r) => (
          <li key={r.id} className={`rule rule-${r.status}`}>
            <div className="rule-top">
              <span className="rule-label">{r.label}</span>
              <StatusPill status={r.status} />
            </div>
            <p className="rule-detail">{r.detail}</p>
            {r.evidence && (
              <blockquote className="evidence">
                <span className="visually-hidden">RFP evidence: </span>“{r.evidence}”
              </blockquote>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
