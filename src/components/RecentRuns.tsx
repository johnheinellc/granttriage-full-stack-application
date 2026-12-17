import type { ScreeningRun } from "../lib/run";
import { summarizeRules } from "../lib/rules";
import { EXTRACTED_LABELS } from "../lib/export";
import { MAX_RUNS } from "../lib/storage";

interface Props {
  runs: ScreeningRun[];
  activeId?: string;
  compareIds: string[];
  onOpen: (id: string) => void;
  onToggleCompare: (id: string) => void;
  onDelete: (id: string) => void;
  onClear: () => void;
}

export function RecentRuns({ runs, activeId, compareIds, onOpen, onToggleCompare, onDelete, onClear }: Props) {
  return (
    <section className="card" aria-labelledby="runs-heading">
      <div className="card-head">
        <h2 id="runs-heading">Recent Runs</h2>
        {runs.length > 0 && (
          <button type="button" className="btn-link" onClick={onClear}>
            Clear all
          </button>
        )}
      </div>
      <p className="hint">
        Last {MAX_RUNS} screenings, stored in this browser. Tick two to compare side by side.
      </p>
      {runs.length === 0 ? (
        <p className="empty">No runs yet. Screen a sample RFP to get started.</p>
      ) : (
        <ul className="run-list">
          {runs.map((r) => {
            const s = summarizeRules(r.stage1);
            const b = r.analysis?.brief;
            const checked = compareIds.includes(r.id);
            const disabled = !checked && compareIds.length >= 2;
            return (
              <li key={r.id} className={r.id === activeId ? "run active" : "run"}>
                <label className="run-compare">
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={disabled}
                    onChange={() => onToggleCompare(r.id)}
                    aria-label={`Compare ${r.title}`}
                  />
                </label>
                <button type="button" className="run-open" onClick={() => onOpen(r.id)} aria-current={r.id === activeId}>
                  <span className="run-title">{r.title}</span>
                  <span className="run-meta">
                    {new Date(r.createdAt).toLocaleDateString()} ·{" "}
                    {b ? `${b.verdict} · ${b.fit_score}/100` : "Stage 1 only"} · {s.disqualifiers}✕ {s.warnings}!
                    {r.analysis && <span className={`mini-mode mini-${r.analysis.mode}`}>{r.analysis.mode === "live" ? "Live" : "Demo"}</span>}
                  </span>
                </button>
                <button type="button" className="run-delete" aria-label={`Delete ${r.title}`} onClick={() => onDelete(r.id)}>
                  ×
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export function CompareView({ runs, onClose }: { runs: [ScreeningRun, ScreeningRun]; onClose: () => void }) {
  const rows: Array<[string, (r: ScreeningRun) => string]> = [
    ["Verdict", (r) => r.analysis?.brief.verdict ?? "—"],
    ["Fit score", (r) => (r.analysis ? `${r.analysis.brief.fit_score}/100` : "—")],
    ["Stage 1 disqualifiers", (r) => String(summarizeRules(r.stage1).disqualifiers)],
    ["Stage 1 warnings", (r) => String(summarizeRules(r.stage1).warnings)],
    ...(["deadline", "award_range", "geography", "matching_requirement", "eligibility_summary"] as const).map(
      (k) => [EXTRACTED_LABELS[k], (r: ScreeningRun) => r.analysis?.brief.extracted_rules[k].value ?? "—"] as [string, (r: ScreeningRun) => string],
    ),
    ["Top gap", (r) => r.analysis?.brief.conflicts_or_gaps[0]?.issue ?? "—"],
    ["Mode", (r) => (r.analysis ? (r.analysis.mode === "live" ? "Live Claude" : "Demo Mode") : "Stage 1 only")],
  ];

  return (
    <section className="card compare" aria-labelledby="compare-heading">
      <div className="card-head">
        <h2 id="compare-heading">Side-by-side comparison</h2>
        <button type="button" className="btn-link" onClick={onClose}>
          Close comparison
        </button>
      </div>
      <div className="table-wrap">
        <table className="compare-table">
          <thead>
            <tr>
              <th scope="col">
                <span className="visually-hidden">Field</span>
              </th>
              <th scope="col">{runs[0].title}</th>
              <th scope="col">{runs[1].title}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([label, get]) => (
              <tr key={label}>
                <th scope="row">{label}</th>
                <td>{get(runs[0])}</td>
                <td>{get(runs[1])}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
