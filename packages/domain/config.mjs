import { assertIsolation } from "./isolation.mjs";
export function configFromEnv(env, { allowTeamDemo = false } = {}) {
  const production = env.NODE_ENV === "production";
  const teamDemo = allowTeamDemo && env.APP_MODE === "team_demo";
  if (teamDemo && (!env.DEMO_PASSWORD || env.DEMO_PASSWORD.length < 24))
    throw new Error(
      "Team demo requires DEMO_PASSWORD of at least 24 characters",
    );
  if (teamDemo && env.API_HOST && env.API_HOST !== "127.0.0.1")
    throw new Error("Team demo API must bind to 127.0.0.1");
  if (production && !teamDemo)
    throw new Error(
      "Public deployment requires OIDC and production object storage",
    );
  // Legacy protected-demo policy inspection has no connection or launch settings.
  if (
    teamDemo &&
    production &&
    !env.DATABASE_URL &&
    !env.MEDIA_ROOT &&
    !env.MUSE_ARCH_ID &&
    !env.MUSE_ENV_GUARD
  )
    return { production, teamDemo, devAuth: true, host: "127.0.0.1" };
  const a = assertIsolation(env);
  if (!env.DATABASE_URL) throw new Error("arch-a DATABASE_URL required");
  const config = {
    ...a,
    production,
    teamDemo,
    devAuth: teamDemo || (!production && env.DEV_AUTH_ENABLED !== "false"),
    appOrigin: env.APP_ORIGIN ?? "http://" + a.viteHost + ":" + a.vitePort,
    sessionSecret: env.SESSION_SECRET,
    mediaRoot: env.MEDIA_ROOT ?? ".local/arch-a/media",
    databaseUrl: env.DATABASE_URL,
    host: a.apiHost,
    port: a.apiPort,
    qoderToken: env.QODER_ACCESS_TOKEN ?? env.QODER_PAT,
    agentId: env.QODER_AGENT_ID,
    agentVersion: Number(env.QODER_AGENT_VERSION ?? 1),
    environmentId: env.QODER_ENVIRONMENT_ID,
    maxCreditCost: env.QODER_MAX_CREDIT_COST ?? "1.00",
    arkKey: env.ARK_API_KEY,
    arkModel: env.ARK_IMAGE_MODEL ?? "doubao-seedream-5-5-261028",
    memoryEnabled: env.MEMORY_ENABLED === "true",
    dreamEnabled: env.DREAM_ENABLED === "true",
    dailyTaskLimit: Number(env.DAILY_TASK_LIMIT ?? 50),
    ikawnLiveCallsEnabled: env.IKAWN_LIVE_CALLS_ENABLED === "true",
    justOneApiLiveEnabled: env.JUSTONEAPI_LIVE_ENABLED === "true",
    inspirationSearchLimit: Number(env.JUSTONEAPI_MONTHLY_SEARCH_LIMIT ?? 1000),
    inspirationNoteLimit: Number(env.JUSTONEAPI_MONTHLY_NOTE_LIMIT ?? 200),
    inspirationDailyLimit: Number(env.JUSTONEAPI_DAILY_USER_LIMIT ?? 20),
    productSearchLimit: Number(
      env.JUSTONEAPI_MONTHLY_TAOBAO_SEARCH_LIMIT ?? 100,
    ),
  };
  config.appOrigins = [
    ...new Set([
      config.appOrigin,
      ...(env.APP_ORIGINS ?? "")
        .split(",")
        .map((x) => x.trim())
        .filter(Boolean),
    ]),
  ];
  config.inspirationEnabled = false; // P enables only after wiring the JustOneAPI adapter
  for (const key of [
    "inspirationSearchLimit",
    "inspirationNoteLimit",
    "inspirationDailyLimit",
    "productSearchLimit",
  ])
    if (!Number.isInteger(config[key]) || config[key] < 0)
      throw new Error(`${key} must be a non-negative integer`);
  config.stylingEnabled = Boolean(
    config.qoderToken && config.agentId && config.environmentId,
  );
  config.tryonEnabled =
    env.TRYON_ENABLED === "true" && Boolean(config.arkKey && config.arkModel);
  if (!config.sessionSecret || config.sessionSecret.length < 24)
    throw new Error("SESSION_SECRET must contain at least 24 characters");
  return config;
}
