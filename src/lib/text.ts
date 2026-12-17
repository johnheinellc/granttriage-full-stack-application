// Small text utilities shared by the rules engine, demo mode and evidence checks.
import { NOT_STATED } from "./schema";

/**
 * Split text into sentence-like segments. Each returned segment is an exact
 * substring of the input (trimmed), so it can be shown as verbatim evidence.
 */
export function splitSentences(text: string): string[] {
  const out: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    // Split after . ! ? ; when followed by whitespace and an uppercase letter,
    // digit or opening paren. Avoid splitting common abbreviations.
    const parts = trimmed.split(/(?<=(?<!\b(?:U\.S|Inc|No|St|Mr|Ms|Dr|e\.g|i\.e|a\.m|p\.m|approx|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec))[.!?;])\s+(?=[A-Z0-9(“"])/);
    for (const p of parts) {
      const s = p.trim();
      if (s) out.push(s);
    }
  }
  return out;
}

/** Normalize text for verbatim comparison: whitespace, curly quotes, dashes. */
export function normalizeForMatch(s: string): string {
  return s
    .replace(/[\u2018\u2019\u201B\u2032]/g, "'")
    .replace(/[\u201C\u201D\u201F\u2033]/g, '"')
    .replace(/[\u2010-\u2015\u2212]/g, "-")
    .replace(/\u00A0/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** True if `quote` appears verbatim (modulo whitespace/typography) in `source`. */
export function isVerbatimQuote(quote: string, source: string): boolean {
  const q = normalizeForMatch(quote).replace(/^["']|["']$/g, "");
  if (!q) return false;
  if (q === NOT_STATED) return true;
  // Allow Claude to elide with an ellipsis: every fragment must be present, in order.
  const fragments = q.split(/\s*(?:\.\.\.|…)\s*/).filter(Boolean);
  const src = normalizeForMatch(source);
  let from = 0;
  for (const frag of fragments) {
    const idx = src.indexOf(frag, from);
    if (idx === -1) return false;
    from = idx + frag.length;
  }
  return true;
}

/** First non-empty line of the RFP, used as the opportunity title. */
export function opportunityTitle(text: string, max = 90): string {
  const line = text.split(/\r?\n/).map((l) => l.trim()).find(Boolean) ?? "Untitled opportunity";
  const clean = line.replace(/^#+\s*/, "");
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

export function formatUSD(n: number | undefined | null): string {
  if (n === undefined || n === null || !Number.isFinite(n)) return "—";
  return n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
}

const MONTHS: Record<string, number> = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4, may: 5,
  jun: 6, june: 6, jul: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9, september: 9,
  oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12,
};

const MONTH_NAME_DATE =
  /\b(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b/gi;
const US_NUMERIC_DATE = /\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/g;
const ISO_DATE = /\b(\d{4})-(\d{2})-(\d{2})\b/g;

function toIso(y: number, m: number, d: number): string | null {
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCMonth() !== m - 1) return null; // e.g. Feb 30
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** Find all dates in a string, returned as ISO YYYY-MM-DD. */
export function findDates(s: string): string[] {
  const found: string[] = [];
  for (const m of s.matchAll(MONTH_NAME_DATE)) {
    const iso = toIso(Number(m[3]), MONTHS[m[1].toLowerCase().replace(".", "")], Number(m[2]));
    if (iso) found.push(iso);
  }
  for (const m of s.matchAll(US_NUMERIC_DATE)) {
    const iso = toIso(Number(m[3]), Number(m[1]), Number(m[2]));
    if (iso) found.push(iso);
  }
  for (const m of s.matchAll(ISO_DATE)) {
    const iso = toIso(Number(m[1]), Number(m[2]), Number(m[3]));
    if (iso) found.push(iso);
  }
  return found;
}

/** Local calendar date as ISO YYYY-MM-DD. */
export function toLocalIsoDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Whole days from `fromIso` to `toIso` (negative if `toIso` is earlier). */
export function daysBetween(fromIso: string, toIsoDate: string): number {
  const [fy, fm, fd] = fromIso.split("-").map(Number);
  const [ty, tm, td] = toIsoDate.split("-").map(Number);
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86_400_000);
}

export function formatIsoDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
}

/** Add days to an ISO date. */
export function addDays(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

const MONEY_RE = /\$\s?(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?(?:\s?(k|K|thousand|million|M|MM)\b)?/g;

export interface MoneyMatch {
  amount: number;
  index: number;
  raw: string;
}

/** Parse dollar amounts like $15,000 / $15k / $1.5 million. */
export function findMoney(s: string): MoneyMatch[] {
  const out: MoneyMatch[] = [];
  for (const m of s.matchAll(MONEY_RE)) {
    let amount = Number(m[1].replace(/,/g, "") + (m[2] ? `.${m[2]}` : ""));
    const unit = m[3]?.toLowerCase();
    if (unit === "k" || unit === "thousand") amount *= 1_000;
    if (unit === "million" || unit === "m" || unit === "mm") amount *= 1_000_000;
    out.push({ amount, index: m.index ?? 0, raw: m[0] });
  }
  return out;
}

export const US_STATES: Record<string, string> = {
  AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado",
  CT: "Connecticut", DE: "Delaware", DC: "District of Columbia", FL: "Florida", GA: "Georgia",
  HI: "Hawaii", ID: "Idaho", IL: "Illinois", IN: "Indiana", IA: "Iowa", KS: "Kansas",
  KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland", MA: "Massachusetts",
  MI: "Michigan", MN: "Minnesota", MS: "Mississippi", MO: "Missouri", MT: "Montana",
  NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey", NM: "New Mexico",
  NY: "New York", NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma",
  OR: "Oregon", PA: "Pennsylvania", RI: "Rhode Island", SC: "South Carolina", SD: "South Dakota",
  TN: "Tennessee", TX: "Texas", UT: "Utah", VT: "Vermont", VA: "Virginia", WA: "Washington",
  WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming", PR: "Puerto Rico",
};

export function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
