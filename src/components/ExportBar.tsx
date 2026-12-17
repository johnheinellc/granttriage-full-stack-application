import { useState } from "react";
import type { ScreeningRun } from "../lib/run";
import { fileSlug, toCsv, toMarkdown, toSummary } from "../lib/export";

function download(filename: string, content: string, type: string) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Fallback for browsers/contexts without the async clipboard API.
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  }
}

export function ExportBar({ run }: { run: ScreeningRun }) {
  const [status, setStatus] = useState("");
  const slug = `${fileSlug(run.title)}-${run.createdAt.slice(0, 10)}`;

  const flash = (msg: string) => {
    setStatus(msg);
    window.setTimeout(() => setStatus(""), 2500);
  };

  return (
    <div className="export-bar" role="group" aria-label="Export fit brief">
      <button
        type="button"
        className="btn btn-secondary"
        onClick={() => {
          download(`fit-brief-${slug}.md`, toMarkdown(run), "text/markdown;charset=utf-8");
          flash("Markdown fit brief downloaded.");
        }}
      >
        Export Markdown Fit Brief
      </button>
      <button
        type="button"
        className="btn btn-secondary"
        onClick={() => {
          download(`pipeline-row-${slug}.csv`, toCsv(run), "text/csv;charset=utf-8");
          flash("CSV row downloaded.");
        }}
      >
        Export CSV Row
      </button>
      <button
        type="button"
        className="btn btn-secondary"
        onClick={async () => flash((await copyText(toSummary(run))) ? "Summary copied to clipboard." : "Copy failed. Select and copy manually.")}
      >
        Copy Summary
      </button>
      <span className="export-status" role="status" aria-live="polite">
        {status}
      </span>
    </div>
  );
}
