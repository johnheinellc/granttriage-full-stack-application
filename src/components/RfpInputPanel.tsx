import { type ChangeEvent, useMemo, useRef, useState } from "react";
import type { ManualOverrides, SampleId } from "../types";
import type { SampleRfp } from "../data/samples";
import { MAX_RFP_CHARS } from "../lib/schema";
import { describeRedaction, redactPII } from "../lib/redact";

interface Props {
  text: string;
  onTextChange: (text: string, sampleId?: SampleId) => void;
  samples: SampleRfp[];
  activeSample?: SampleId;
  overrides: ManualOverrides;
  onOverridesChange: (o: ManualOverrides) => void;
  onScreen: () => void;
  busy: boolean;
}

const MIN_CHARS = 50;

export function RfpInputPanel({ text, onTextChange, samples, activeSample, overrides, onOverridesChange, onScreen, busy }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [fileError, setFileError] = useState<string>();
  const redaction = useMemo(() => redactPII(text), [text]);
  const tooLong = text.length > MAX_RFP_CHARS;
  const tooShort = text.trim().length < MIN_CHARS;

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    setFileError(undefined);
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!/\.(txt|md|markdown)$/i.test(file.name)) {
      setFileError("Please upload a .txt or .md file. For PDFs or Word files, copy and paste the text instead.");
      return;
    }
    if (file.size > MAX_RFP_CHARS * 4) {
      setFileError(`That file is too large. Paste the relevant sections (up to ${MAX_RFP_CHARS.toLocaleString()} characters).`);
      return;
    }
    const content = await file.text();
    if (content.length > MAX_RFP_CHARS) {
      setFileError(
        `That file has ${content.length.toLocaleString()} characters; the limit is ${MAX_RFP_CHARS.toLocaleString()}. Trim it to the eligibility, award and deadline sections.`,
      );
      return;
    }
    onTextChange(content);
  };

  return (
    <section className="card" aria-labelledby="rfp-heading">
      <div className="card-head">
        <span className="step">2</span>
        <h2 id="rfp-heading">RFP / Grant Notice</h2>
      </div>

      <div className="notice" role="note">
        <strong>Privacy reminder:</strong> Do not paste donor names or other donor PII, home addresses, phone numbers, or
        payment details. Email addresses and U.S. phone numbers are masked automatically before analysis.
      </div>

      <fieldset className="samples">
        <legend>Try a built-in sample RFP</legend>
        <div className="sample-buttons">
          {samples.map((s) => (
            <button
              key={s.id}
              type="button"
              className={`sample-btn sample-${s.id}`}
              aria-pressed={activeSample === s.id}
              onClick={() => onTextChange(s.text, s.id)}
            >
              <span className="sample-label">{s.label}</span>
              <span className="sample-desc">{s.expectation}</span>
            </button>
          ))}
        </div>
      </fieldset>

      <div className="field">
        <div className="label-row">
          <label htmlFor="rfp-text">Paste RFP text</label>
          <button type="button" className="btn-link" onClick={() => fileRef.current?.click()}>
            Upload .txt or .md
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".txt,.md,.markdown,text/plain,text/markdown"
            className="visually-hidden"
            tabIndex={-1}
            aria-hidden="true"
            onChange={onFile}
          />
        </div>
        <textarea
          id="rfp-text"
          rows={14}
          value={text}
          spellCheck={false}
          placeholder="Paste the eligibility, award, deadline, and restriction sections of the RFP here…"
          aria-describedby="rfp-count rfp-redact"
          aria-invalid={tooLong}
          onChange={(e) => onTextChange(e.target.value)}
        />
        <div className="meta-row">
          <span id="rfp-count" className={tooLong ? "count over" : "count"}>
            {text.length.toLocaleString()} / {MAX_RFP_CHARS.toLocaleString()} characters
            {tooLong && " — trim the text to continue"}
          </span>
          <span id="rfp-redact" className="count">
            {redaction.total > 0
              ? `${describeRedaction(redaction).replace("Masked", "Will mask")}`
              : text
                ? "No emails or phone numbers detected."
                : ""}
          </span>
        </div>
        {fileError && (
          <p className="field-error" role="alert">
            {fileError}
          </p>
        )}
      </div>

      <details className="overrides">
        <summary>Optional manual overrides (test deterministic rules)</summary>
        <div className="grid-2">
          <div className="field">
            <label htmlFor="ov-deadline">Deadline date</label>
            <input
              id="ov-deadline"
              type="date"
              value={overrides.deadline ?? ""}
              onChange={(e) => onOverridesChange({ ...overrides, deadline: e.target.value || undefined })}
            />
          </div>
          <div className="field">
            <label htmlFor="ov-cap">Award cap ($)</label>
            <input
              id="ov-cap"
              inputMode="numeric"
              value={overrides.awardCap ? overrides.awardCap.toLocaleString("en-US") : ""}
              onChange={(e) => {
                const n = Number(e.target.value.replace(/[^0-9]/g, ""));
                onOverridesChange({ ...overrides, awardCap: n > 0 ? n : undefined });
              }}
            />
          </div>
        </div>
        <p className="hint">Overrides replace what Stage 1 detects in the text. Leave blank to use the RFP text.</p>
      </details>

      <div className="actions">
        <button type="button" className="btn btn-primary" onClick={onScreen} disabled={busy || tooLong || tooShort}>
          {busy ? "Screening…" : "Screen Opportunity"}
        </button>
        {tooShort && !busy && <span className="hint">Paste at least {MIN_CHARS} characters or pick a sample.</span>}
      </div>
    </section>
  );
}
