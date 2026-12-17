// Helpers shared by Pages Functions. Files prefixed with "_" are not routed.

export interface Env {
  ANTHROPIC_API_KEY?: string;
  ANTHROPIC_MODEL?: string;
  /** Optional effort level (low | medium | high). Empty string omits it. */
  ANTHROPIC_EFFORT?: string;
  DEMO_RATE_LIMIT_PER_HOUR?: string;
  DEMO_MODE?: string;
}

export const DEFAULT_MODEL = "claude-sonnet-5-5";

export function resolveModel(env: Env): string {
  return env.ANTHROPIC_MODEL?.trim() || DEFAULT_MODEL;
}

export function isLiveConfigured(env: Env): boolean {
  return Boolean(env.ANTHROPIC_API_KEY?.trim()) && env.DEMO_MODE?.trim().toLowerCase() !== "true";
}

export function rateLimitPerHour(env: Env): number {
  const n = Number(env.DEMO_RATE_LIMIT_PER_HOUR);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 12;
}

export function json(data: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...extra,
    },
  });
}
