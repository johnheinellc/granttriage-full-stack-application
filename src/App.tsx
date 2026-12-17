import { useCallback, useEffect, useMemo, useState } from "react";
import type { ManualOverrides, OrgProfile, SampleId } from "./types";
import { OrgProfilePanel } from "./components/OrgProfilePanel";
import { RfpInputPanel } from "./components/RfpInputPanel";
import { Stage1Results } from "./components/Stage1Results";
import { FitBriefView } from "./components/FitBriefView";
import { ExportBar } from "./components/ExportBar";
import { CompareView, RecentRuns } from "./components/RecentRuns";
import { SAMPLE_ORG } from "./data/sampleOrg";
import { buildSampleRfps } from "./data/samples";
import { runPreChecks } from "./lib/rules";
import { describeRedaction, redactPII } from "./lib/redact";
import { AnalyzeResponseSchema } from "./lib/schema";
import type { ScreeningRun } from "./lib/run";
import { loadOrg, loadRuns, saveOrg, saveRuns, upsertRun } from "./lib/storage";
import { opportunityTitle, toLocalIsoDate } from "./lib/text";

type Health = { state: "checking" } | { state: "live"; model?: string } | { state: "demo" } | { state: "offline" };

function newId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export default function App() {
  const today = useMemo(() => toLocalIsoDate(new Date()), []);
  const samples = useMemo(() => buildSampleRfps(today), [today]);

  const [org, setOrg] = useState<OrgProfile>(loadOrg);
  const [rfpText, setRfpText] = useState("");
  const [sampleId, setSampleId] = useState<SampleId>();
  const [overrides, setOverrides] = useState<ManualOverrides>({});
  const [runs, setRuns] = useState<ScreeningRun[]>(loadRuns);
  const [activeId, setActiveId] = useState<string>();
  const [busyId, setBusyId] = useState<string>();
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [health, setHealth] = useState<Health>({ state: "checking" });
  const [redactionNote, setRedactionNote] = useState("");

  useEffect(() => saveOrg(org), [org]);
  useEffect(() => saveRuns(runs), [runs]);

  useEffect(() => {
    fetch("/api/health")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: { mode?: string; model?: string }) => setHealth(d.mode === "live" ? { state: "live", model: d.model } : { state: "demo" }))
      .catch(() => setHealth({ state: "offline" }));
  }, []);

  const activeRun = runs.find((r) => r.id === activeId);
  const updateRun = useCallback((id: string, patch: (r: ScreeningRun) => ScreeningRun) => {
    setRuns((prev) => prev.map((r) => (r.id === id ? patch(r) : r)));
  }, []);

  const analyze = useCallback(
    async (run: ScreeningRun) => {
      setBusyId(run.id);
      updateRun(run.id, (r) => ({ ...r, analysisError: undefined }));
      try {
        const res = await fetch("/api/analyze", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            rfp_text: run.rfpText,
            org: run.org,
            stage1: run.stage1,
            sample_id: run.sampleId,
            today,
          }),
        });
        const data: unknown = await res.json().catch(() => null);
        if (!res.ok) {
          const msg = (data as { error?: string } | null)?.error ?? `The analysis service returned an error (${res.status}).`;
          throw new Error(msg);
        }
        const parsed = AnalyzeResponseSchema.safeParse(data);
        if (!parsed.success) throw new Error("The analysis service returned an unexpected response format.");
        updateRun(run.id, (r) => ({
          ...r,
          analysis: parsed.data,
          checklist: parsed.data.brief.human_verification_checklist.map(() => false),
        }));
      } catch (err) {
        const message =
          err instanceof TypeError
            ? "Could not reach /api/analyze. If you are running `npm run dev`, start `npx wrangler pages dev dist` too (see README)."
            : err instanceof Error
              ? err.message
              : "Unknown error.";
        updateRun(run.id, (r) => ({ ...r, analysisError: message }));
      } finally {
        setBusyId(undefined);
      }
    },
    [today, updateRun],
  );

  const screen = () => {
    const redaction = redactPII(rfpText);
    setRedactionNote(redaction.total > 0 ? describeRedaction(redaction) : "");
    const stage1 = runPreChecks({ org, rfpText: redaction.text, overrides, today });
    const run: ScreeningRun = {
      id: newId(),
      createdAt: new Date().toISOString(),
      title: opportunityTitle(redaction.text),
      org: structuredClone(org),
      rfpText: redaction.text,
      redactedCount: redaction.total,
      // Only flag a sample when the text is unedited, so Demo Mode never pairs
      // a canned brief with modified text.
      sampleId: sampleId && samples.find((s) => s.id === sampleId)?.text === rfpText ? sampleId : undefined,
      overrides: { ...overrides },
      stage1,
      checklist: [],
    };
    setRuns((prev) => upsertRun(prev, run));
    setActiveId(run.id);
    void analyze(run);
    window.requestAnimationFrame(() => document.getElementById("results")?.focus());
  };

  const compareRuns = compareIds.map((id) => runs.find((r) => r.id === id)).filter(Boolean) as ScreeningRun[];

  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className="site-header">
        <div className="wrap header-inner">
          <div className="brand">
            <svg viewBox="0 0 64 64" width="34" height="34" aria-hidden="true">
              <rect width="64" height="64" rx="12" fill="currentColor" />
              <path d="M18 34l9 9 19-21" fill="none" stroke="#faf7f0" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <div>
              <h1>GrantTriage</h1>
              <p className="tagline">Grant opportunity triage &amp; RFP fit scoring for small nonprofits</p>
            </div>
          </div>
          <div className={`health health-${health.state}`} role="status" aria-live="polite">
            {health.state === "checking" && "Checking analysis service…"}
            {health.state === "live" && <>● Live Claude API{health.model ? ` · ${health.model}` : ""}</>}
            {health.state === "demo" && "● Demo Mode (no API key configured)"}
            {health.state === "offline" && "● Analysis API offline: Stage 1 only"}
          </div>
        </div>
      </header>

      <main id="main" className="wrap layout">
        <div className="col-input">
          <OrgProfilePanel org={org} onChange={setOrg} onReset={() => setOrg(structuredClone(SAMPLE_ORG))} />
          <RfpInputPanel
            text={rfpText}
            onTextChange={(t, id) => {
              setRfpText(t);
              setSampleId(id);
            }}
            samples={samples}
            activeSample={sampleId}
            overrides={overrides}
            onOverridesChange={setOverrides}
            onScreen={screen}
            busy={Boolean(busyId)}
          />
          <RecentRuns
            runs={runs}
            activeId={activeId}
            compareIds={compareIds}
            onOpen={(id) => {
              setActiveId(id);
              document.getElementById("results")?.focus();
            }}
            onToggleCompare={(id) =>
              setCompareIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id].slice(-2)))
            }
            onDelete={(id) => {
              setRuns((prev) => prev.filter((r) => r.id !== id));
              setCompareIds((prev) => prev.filter((x) => x !== id));
              if (activeId === id) setActiveId(undefined);
            }}
            onClear={() => {
              if (window.confirm("Delete all recent runs stored in this browser?")) {
                setRuns([]);
                setCompareIds([]);
                setActiveId(undefined);
              }
            }}
          />
        </div>

        <div className="col-results" id="results" tabIndex={-1} aria-label="Screening results">
          {compareRuns.length === 2 && (
            <CompareView runs={[compareRuns[0], compareRuns[1]]} onClose={() => setCompareIds([])} />
          )}

          {!activeRun && compareRuns.length < 2 && (
            <section className="card empty-state">
              <h2>How it works</h2>
              <ol className="how">
                <li>
                  <strong>Profile.</strong> Confirm your organization's status, geography, budget and grant-size range.
                </li>
                <li>
                  <strong>Paste an RFP</strong> or pick one of the three sample RFPs.
                </li>
                <li>
                  <strong>Stage 1</strong> runs instant, explainable rule checks in your browser: deadline, award size, IRS
                  status, geography, budget, excluded expenses, match.
                </li>
                <li>
                  <strong>Stage 2</strong> asks Claude for a fit brief where every extracted fact cites a verbatim quote from
                  the RFP, or says “Not stated in text”.
                </li>
                <li>
                  <strong>Verify &amp; export.</strong> Work the human checklist, then export Markdown or a CSV pipeline row.
                </li>
              </ol>
            </section>
          )}

          {activeRun && (
            <>
              <div className="run-header">
                <div>
                  <p className="eyebrow">Screening</p>
                  <h2 className="run-heading">{activeRun.title}</h2>
                  <p className="hint">
                    {activeRun.org.name} · {new Date(activeRun.createdAt).toLocaleString()}
                    {activeRun.redactedCount > 0 && ` · ${activeRun.redactedCount} PII item(s) masked`}
                  </p>
                  {redactionNote && activeRun.id === runs[0]?.id && activeRun.redactedCount > 0 && (
                    <p className="redaction-note" role="status">
                      {redactionNote}
                    </p>
                  )}
                </div>
                <ExportBar run={activeRun} />
              </div>

              <Stage1Results results={activeRun.stage1} />

              {busyId === activeRun.id && (
                <section className="card loading" aria-busy="true" aria-live="polite">
                  <div className="spinner" aria-hidden="true" />
                  <div>
                    <h2>Stage 2 · Building evidence-backed fit brief…</h2>
                    <p className="hint">Reading the RFP, extracting rules with verbatim quotes, and scoring fit. Usually 10–40 seconds.</p>
                  </div>
                </section>
              )}

              {activeRun.analysisError && busyId !== activeRun.id && (
                <section className="card error" role="alert">
                  <h2>Fit brief unavailable</h2>
                  <p>{activeRun.analysisError}</p>
                  <p className="hint">Stage 1 results above are still valid.</p>
                  <button type="button" className="btn btn-primary" onClick={() => void analyze(activeRun)}>
                    Retry Stage 2
                  </button>
                </section>
              )}

              {activeRun.analysis && busyId !== activeRun.id && (
                <FitBriefView
                  analysis={activeRun.analysis}
                  rfpText={activeRun.rfpText}
                  checklist={activeRun.checklist}
                  onToggle={(i) =>
                    updateRun(activeRun.id, (r) => {
                      const next = [...r.checklist];
                      next[i] = !next[i];
                      return { ...r, checklist: next };
                    })
                  }
                />
              )}
            </>
          )}
        </div>
      </main>

      <footer className="site-footer">
        <div className="wrap">
          <p>
            GrantTriage is a screening aid, not a funding decision. AI output can be wrong: verify every deadline, amount
            and eligibility rule against the funder's official guidelines. Your profile and runs stay in this browser.
          </p>
        </div>
      </footer>
    </>
  );
}
