// POST /api/analyze — Stage 2: evidence-backed Claude fit brief.
//
// Flow: validate body (zod) -> rate-limit -> call the Anthropic Messages API
// with structured JSON output -> validate Claude's JSON (zod) -> verify every
// quote appears verbatim in the RFP -> respond.
// Falls back to a clearly labeled Demo Mode response when no API key is set,
// DEMO_MODE=true, the per-IP demo rate limit is hit, or Anthropic is
// overloaded/rate-limited, so the public demo link never breaks.

import { type AnalyzeRequest, AnalyzeRequestSchema, type AnalyzeResponse, FIT_BRIEF_JSON_SCHEMA, type FitBrief, FitBriefSchema, MAX_RFP_CHARS } from "../../src/lib/schema";
import { SYSTEM_PROMPT, buildUserMessage } from "../../src/lib/prompt";
import { buildHeuristicBrief, buildSampleBrief, detectSample } from "../../src/lib/demo";
import { checkEvidence } from "../../src/lib/evidence";
import { type Env, isLiveConfigured, json, rateLimitPerHour, resolveModel } from "./_shared";

const ANTHROPIC_URL = "https://api.anthropic.com/v1/messages";
const ANTHROPIC_VERSION = "2026-10-21";
/** Body cap: RFP text cap plus generous room for the profile and Stage 1 JSON. */
const MAX_BODY_BYTES = MAX_RFP_CHARS * 4 + 40_000;
const UPSTREAM_TIMEOUT_MS = 90_000;

// Models that accept server-side refusal fallbacks (`fallbacks: "default"`).
const FALLBACK_MODELS = new Set(["claude-sonnet-5-5", "claude-opus-5-5", "claude-opus-5", "claude-fable-5-1", "claude-fable-5-2"]);

// ---------------------------------------------------------------------------
// Best-effort per-IP rate limiter (per Worker isolate). Good enough to keep a
// public portfolio demo from burning API credit; use Cloudflare Rate Limiting
// rules or Durable Objects for strict global limits.
// ---------------------------------------------------------------------------
const hits = new Map<string, number[]>();
const WINDOW_MS = 60 * 60 * 1000;

function overLimit(ip: string, limit: number, now = Date.now()): boolean {
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= limit) {
    hits.set(ip, recent);
    return true;
  }
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5_000) hits.clear(); // bound memory
  return false;
}

class UpstreamError extends Error {
  constructor(
    message: string,
    readonly status: number,
    /** True when a Demo Mode fallback is appropriate (overload, rate limit, outage). */
    readonly transient: boolean,
  ) {
    super(message);
  }
}

function demoResponse(req: AnalyzeRequest, reason: string): AnalyzeResponse {
  const sample = detectSample(req.rfp_text, req.sample_id);
  const brief: FitBrief = sample
    ? buildSampleBrief(sample, req.rfp_text)
    : buildHeuristicBrief(req.rfp_text, req.org, req.stage1);
  return {
    mode: "demo",
    demo_reason: sample ? reason : `${reason} Custom RFP text uses keyword heuristics in Demo Mode.`,
    generated_at: new Date().toISOString(),
    brief,
    evidence_check: checkEvidence(brief, req.rfp_text),
  };
}

async function callClaude(env: Env, req: AnalyzeRequest, today: string): Promise<{ brief: FitBrief; model: string }> {
  const model = resolveModel(env);
  const effort = env.ANTHROPIC_EFFORT === undefined ? "medium" : env.ANTHROPIC_EFFORT.trim();
  const useFallbacks = FALLBACK_MODELS.has(model);

  const body: Record<string, unknown> = {
    model,
    max_tokens: 16_000,
    system: SYSTEM_PROMPT,
    messages: [
      {
        role: "user",
        content: buildUserMessage({ org: req.org, stage1: req.stage1, rfpText: req.rfp_text, today }),
      },
    ],
    output_config: {
      ...(effort ? { effort } : {}),
      format: { type: "json_schema", schema: FIT_BRIEF_JSON_SCHEMA },
    },
    ...(useFallbacks ? { fallbacks: "default" } : {}),
  };

  const headers: Record<string, string> = {
    "content-type": "application/json",
    "x-api-key": env.ANTHROPIC_API_KEY!.trim(),
    "anthropic-version": ANTHROPIC_VERSION,
  };
  if (useFallbacks) headers["anthropic-beta"] = "server-side-fallback-2026-07-01";

  let res: Response;
  try {
    res = await fetch(ANTHROPIC_URL, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });
  } catch (err) {
    const timedOut = err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
    throw new UpstreamError(timedOut ? "Claude took too long to respond." : "Could not reach the Claude API.", 504, true);
  }

  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    console.error(`Anthropic API error ${res.status}: ${detail.slice(0, 500)}`);
    if (res.status === 429 || res.status === 529 || res.status >= 500) {
      throw new UpstreamError("The Claude API is busy or rate-limited.", res.status, true);
    }
    if (res.status === 401 || res.status === 403) {
      throw new UpstreamError("The server's Claude API credentials were rejected.", 502, true);
    }
    throw new UpstreamError("The Claude API rejected the request.", 502, false);
  }

  const data = (await res.json()) as {
    model?: string;
    stop_reason?: string;
    content?: Array<{ type: string; text?: string }>;
  };

  if (data.stop_reason === "refusal") {
    throw new UpstreamError("Claude declined to analyze this text. Review the RFP manually.", 422, false);
  }
  if (data.stop_reason === "max_tokens") {
    throw new UpstreamError("Claude's response was cut off before it finished. Try a shorter RFP excerpt.", 502, false);
  }

  const text = (data.content ?? [])
    .filter((b) => b.type === "text" && typeof b.text === "string")
    .map((b) => b.text)
    .join("");

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new UpstreamError("Claude returned output that was not valid JSON.", 502, false);
  }
  const result = FitBriefSchema.safeParse(parsed);
  if (!result.success) {
    console.error("Fit brief failed validation", JSON.stringify(result.error.issues).slice(0, 800));
    throw new UpstreamError("Claude's fit brief did not match the required schema. Please try again.", 502, false);
  }
  return { brief: result.data, model: data.model ?? model };
}

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  // --- Request validation -------------------------------------------------
  if (!(request.headers.get("content-type") ?? "").includes("application/json")) {
    return json({ error: "Content-Type must be application/json." }, 415);
  }
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > MAX_BODY_BYTES) return json({ error: "Request body is too large." }, 413);

  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) return json({ error: "Request body is too large." }, 413);

  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return json({ error: "Request body must be valid JSON." }, 400);
  }
  const parsed = AnalyzeRequestSchema.safeParse(payload);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return json(
      { error: `Invalid request: ${first?.path.join(".") || "body"} — ${first?.message ?? "invalid value"}` },
      400,
    );
  }
  const req = parsed.data;
  const today = req.today ?? new Date().toISOString().slice(0, 10);

  // --- Demo Mode paths ----------------------------------------------------
  if (!isLiveConfigured(env)) {
    return json(
      demoResponse(
        req,
        env.DEMO_MODE?.trim().toLowerCase() === "true"
          ? "Demo Mode is enabled on this deployment."
          : "No ANTHROPIC_API_KEY is configured on this deployment.",
      ),
    );
  }

  const ip = request.headers.get("cf-connecting-ip") ?? "local";
  if (overLimit(ip, rateLimitPerHour(env))) {
    return json(demoResponse(req, "Demo rate limit reached for live Claude analyses (resets within an hour)."));
  }

  // --- Live Claude --------------------------------------------------------
  try {
    const { brief, model } = await callClaude(env, req, today);
    const response: AnalyzeResponse = {
      mode: "live",
      model,
      generated_at: new Date().toISOString(),
      brief,
      evidence_check: checkEvidence(brief, req.rfp_text),
    };
    return json(response);
  } catch (err) {
    if (err instanceof UpstreamError) {
      if (err.transient) return json(demoResponse(req, `Live Claude unavailable: ${err.message}`));
      return json({ error: err.message }, err.status);
    }
    console.error("Unexpected analyze error", err);
    return json({ error: "Unexpected server error. Please try again." }, 500);
  }
};

export const onRequest: PagesFunction<Env> = async ({ request }) => {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: { allow: "POST" } });
  return json({ error: "Method not allowed. Use POST." }, 405, { allow: "POST" });
};
