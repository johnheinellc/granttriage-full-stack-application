// localStorage persistence for the org profile and Recent Runs.
// Everything stays in the user's browser; nothing is stored server-side.

import type { OrgProfile } from "../types";
import type { ScreeningRun } from "./run";
import { OrgProfileSchema } from "./schema";
import { SAMPLE_ORG } from "../data/sampleOrg";

const ORG_KEY = "granttriage.org.v1";
const RUNS_KEY = "granttriage.runs.v1";
export const MAX_RUNS = 10;

function safeGet(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Storage full or disabled (private mode): the app still works without persistence.
  }
}

export function loadOrg(): OrgProfile {
  const raw = safeGet(ORG_KEY);
  if (!raw) return structuredClone(SAMPLE_ORG);
  try {
    const parsed = OrgProfileSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : structuredClone(SAMPLE_ORG);
  } catch {
    return structuredClone(SAMPLE_ORG);
  }
}

export function saveOrg(org: OrgProfile): void {
  safeSet(ORG_KEY, JSON.stringify(org));
}

export function loadRuns(): ScreeningRun[] {
  const raw = safeGet(RUNS_KEY);
  if (!raw) return [];
  try {
    const data = JSON.parse(raw);
    return Array.isArray(data) ? (data as ScreeningRun[]).filter((r) => r && typeof r.id === "string").slice(0, MAX_RUNS) : [];
  } catch {
    return [];
  }
}

export function saveRuns(runs: ScreeningRun[]): void {
  safeSet(RUNS_KEY, JSON.stringify(runs.slice(0, MAX_RUNS)));
}

/** Insert or replace a run, newest first, capped at MAX_RUNS. */
export function upsertRun(runs: ScreeningRun[], run: ScreeningRun): ScreeningRun[] {
  return [run, ...runs.filter((r) => r.id !== run.id)].slice(0, MAX_RUNS);
}
