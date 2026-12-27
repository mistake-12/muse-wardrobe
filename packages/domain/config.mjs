export function configFromEnv(env, { allowTeamDemo = false } = {}) {
  const production = env.NODE_ENV === "production";
  const teamDemo = allowTeamDemo && env.APP_MODE === "team_demo";
  if (teamDemo && (!env.DEMO_PASSWORD || env.DEMO_PASSWORD.length < 24))
    throw new Error(
      "Team demo requires DEMO_PASSWORD of at least 24 characters",
    );
  if (teamDemo && env.API_HOST && env.API_HOST !== "127.0.0.1")
    throw new Error("Team demo API must bind to 127.0.0.1");

  const parseHttpsBaseUrl = (raw, envName, fallback) => {
    const trimmed = (raw ?? fallback).trim().replace(/\/+$/, "");
    if (!trimmed) return fallback;
    let parsed;
    try {
      parsed = new URL(trimmed);
    } catch {
      throw new Error(`${envName} must be a valid URL`);
    }
    if (
      parsed.protocol !== "https:" &&
      parsed.hostname !== "127.0.0.1" &&
      parsed.hostname !== "localhost"
    )
      throw new Error(`${envName} must use https`);
    if (parsed.username || parsed.password)
      throw new Error(`${envName} must not contain credentials`);
    return parsed.href.replace(/\/+$/, "");
  };

  const justOneApiBaseUrl = parseHttpsBaseUrl(
    env.JUSTONEAPI_BASE_URL,
    "JUSTONEAPI_BASE_URL",
    "https://api.justoneapi.com",
  );
  const ikawnBaseUrl = parseHttpsBaseUrl(
    env.IKAWN_BASE_URL,
    "IKAWN_BASE_URL",
    "https://api.ikawn.com",
  );

  const config = {
    production,
    teamDemo,
    devAuth: teamDemo || (!production && env.DEV_AUTH_ENABLED !== "false"),
    appOrigin: env.APP_ORIGIN ?? "http://localhost:5179",
    sessionSecret: env.SESSION_SECRET,
    mediaRoot: env.MEDIA_ROOT ?? ".local/media",
    databaseUrl:
      env.DATABASE_URL ?? "postgres://muse:muse_local_dev@127.0.0.1:55432/muse",
    host: env.API_HOST ?? "127.0.0.1",
    port: Number(env.API_PORT ?? 8787),
    qoderToken: env.QODER_ACCESS_TOKEN ?? env.QODER_PAT,
    agentId: env.QODER_AGENT_ID,
    agentVersion: Number(env.QODER_AGENT_VERSION ?? 1),
    environmentId: env.QODER_ENVIRONMENT_ID,
    maxCreditCost: env.QODER_MAX_CREDIT_COST ?? "1.00",
    arkKey: env.ARK_API_KEY,
    arkModel: env.ARK_IMAGE_MODEL ?? "doubao-seedream-5-5-261028",
    ikawnApiKey: env.IKAWN_API_KEY,
    ikawnBaseUrl,
    ikawnSdkUrl: `${ikawnBaseUrl}/sdk/mirror.js`,
    ikawnModel: env.IKAWN_MODEL?.trim() || null,
    decartApiKey: env.DECART_API_KEY,
    memoryEnabled: env.MEMORY_ENABLED === "true",
    dreamEnabled: env.DREAM_ENABLED === "true",
    reportAgentId: env.QODER_REPORT_AGENT_ID,
    reportAgentVersion: Number(env.QODER_REPORT_AGENT_VERSION ?? 1),
    reportEnvironmentId: env.QODER_REPORT_ENVIRONMENT_ID,
    dreamHistoryIsolationVerified: env.QODER_DREAM_HISTORY_ISOLATION_VERIFIED === "true",
    dailyTaskLimit: Number(env.DAILY_TASK_LIMIT ?? 50),
    everyinfraKey: env.EVERYINFRA_API_KEY,
    justOneApiKey: env.JUSTONEAPI_API_KEY ?? env.JUSTONEAPI_TOKEN,
    justOneApiBaseUrl,
    justOneApiTimeoutMs: Number(env.JUSTONEAPI_TIMEOUT_MS ?? 120000),
    justOneApiDailyLimit: Number(env.JUSTONEAPI_DAILY_LIMIT ?? 120),
    justOneApiMonthlyLimit: Number(env.JUSTONEAPI_MONTHLY_LIMIT ?? 2000),
    inspirationSearchLimit: Number(env.EVERYINFRA_MONTHLY_SEARCH_LIMIT ?? 1000),
    inspirationNoteLimit: Number(env.EVERYINFRA_MONTHLY_NOTE_LIMIT ?? 200),
    inspirationDailyLimit: Number(env.EVERYINFRA_DAILY_USER_LIMIT ?? 20),
    productSearchLimit: Number(env.EVERYINFRA_MONTHLY_TAOBAO_SEARCH_LIMIT ?? 100),
    weatherProvider: env.WEATHER_PROVIDER ?? "manual",
    weatherApiKey: env.WEATHER_API_KEY,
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
  config.justOneApiEnabled = Boolean(config.justOneApiKey);
  config.sourceProvider =
    env.SOURCE_PROVIDER ??
    (config.justOneApiEnabled
      ? "justoneapi"
      : config.everyinfraKey
        ? "everyinfra"
        : "unconfigured");
  config.inspirationEnabled = Boolean(
    config.justOneApiKey || config.everyinfraKey,
  );
  config.productsEnabled = Boolean(
    config.justOneApiKey || config.everyinfraKey,
  );
  for (const key of [
    "inspirationSearchLimit",
    "inspirationNoteLimit",
    "inspirationDailyLimit",
    "productSearchLimit",
    "justOneApiTimeoutMs",
    "justOneApiDailyLimit",
    "justOneApiMonthlyLimit",
  ])
    if (!Number.isInteger(config[key]) || config[key] < 0)
      throw new Error(`${key} must be a non-negative integer`);
  config.stylingEnabled = Boolean(
    config.qoderToken && config.agentId && config.environmentId,
  );
  config.tryonEnabled =
    env.TRYON_ENABLED === "true" && Boolean(config.arkKey && config.arkModel);
  config.ikawnEnabled = Boolean(config.ikawnApiKey);
  config.realtimeTryonProvider =
    env.REALTIME_TRYON_PROVIDER ??
    (config.ikawnEnabled
      ? "ikawn"
      : config.decartApiKey
        ? "decart"
        : "unconfigured");
  config.realtimeTryonEnabled =
    env.REALTIME_TRYON_ENABLED === "true" &&
    Boolean(config.ikawnApiKey || config.decartApiKey);
  config.deepResearchEnabled =
    env.DEEP_RESEARCH_ENABLED !== "false" && config.stylingEnabled;
  config.schedulerEnabled = env.SCHEDULER_ENABLED === "true";
  config.sizeConsultantEnabled = env.SIZE_CONSULTANT_ENABLED !== "false";
  if (!config.sessionSecret || config.sessionSecret.length < 24)
    throw new Error("SESSION_SECRET must contain at least 24 characters");
  if (production && !teamDemo)
    throw new Error(
      "This development release needs an OIDC provider and production object storage before public deployment",
    );
  return config;
}
