// GET /api/health — tells the UI whether Live Claude mode is configured.
// Never returns the API key or any part of it.
import { type Env, isLiveConfigured, json, rateLimitPerHour, resolveModel } from "./_shared";

export const onRequestGet: PagesFunction<Env> = async ({ env }) => {
  const live = isLiveConfigured(env);
  return json({
    ok: true,
    mode: live ? "live" : "demo",
    model: live ? resolveModel(env) : undefined,
    live_requests_per_hour: live ? rateLimitPerHour(env) : 0,
  });
};
