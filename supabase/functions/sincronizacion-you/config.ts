import { ConfigError } from "./types.ts";
import type { EnvConfig } from "./types.ts";

function requireEnv(name: string): string {
  const value = Deno.env.get(name);
  if (!value) {
    throw new ConfigError(name);
  }
  return value;
}

function parsePositiveInt(raw: string, variableName: string): number {
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new ConfigError(variableName);
  }
  return parsed;
}

function optionalPositiveInt(name: string, fallback: number): number {
  const raw = Deno.env.get(name);
  return raw ? parsePositiveInt(raw, name) : fallback;
}

function parsePercent(raw: string, variableName: string): number {
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 100) {
    throw new ConfigError(variableName);
  }
  return parsed;
}

function getSupabaseServiceRoleKey(): string {
  const direct = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (direct) {
    return direct;
  }

  const secretKeysRaw = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (!secretKeysRaw) {
    throw new ConfigError("SUPABASE_SERVICE_ROLE_KEY");
  }

  try {
    const secretKeys = JSON.parse(secretKeysRaw) as Record<string, string>;
    const firstKey = Object.values(secretKeys)[0];
    if (!firstKey) {
      throw new Error("No default secret key");
    }
    return firstKey;
  } catch {
    throw new ConfigError("SUPABASE_SERVICE_ROLE_KEY");
  }
}

const DEFAULT_NOTIFY_TO = "dpalacios@estudiodemoda.com.co";

function parseEmailList(raw: string): string[] {
  return raw
    .split(/[,;]/)
    .map((value) => value.trim())
    .filter((value) => value.length > 0);
}

export function loadConfig(): EnvConfig {
  const defaultRoleIdRaw = requireEnv("DEFAULT_ROLE_ID");
  const graphTimeoutMsRaw = Deno.env.get("GRAPH_TIMEOUT_MS");
  const authMinimumPasswordLengthRaw = Deno.env.get("AUTH_MINIMUM_PASSWORD_LENGTH");
  const reconcileMaxDisablePercentRaw = Deno.env.get("RECONCILE_MAX_DISABLE_PERCENT");

  return {
    msTenantId: requireEnv("MS_TENANT_ID"),
    msClientId: requireEnv("MS_CLIENT_ID"),
    msClientSecret: requireEnv("MS_CLIENT_SECRET"),
    msSiteId: requireEnv("MS_SITE_ID"),
    msListId: requireEnv("MS_LIST_ID"),
    migrationSecret: requireEnv("MIGRATION_SECRET"),
    supabaseUrl: requireEnv("SUPABASE_URL"),
    supabaseServiceRoleKey: getSupabaseServiceRoleKey(),
    defaultRoleId: parsePositiveInt(defaultRoleIdRaw, "DEFAULT_ROLE_ID"),
    graphTimeoutMs: graphTimeoutMsRaw ? parsePositiveInt(graphTimeoutMsRaw, "GRAPH_TIMEOUT_MS") : 15000,
    authMinimumPasswordLength: authMinimumPasswordLengthRaw
      ? parsePositiveInt(authMinimumPasswordLengthRaw, "AUTH_MINIMUM_PASSWORD_LENGTH")
      : 6,
    authPasswordRequirements: Deno.env.get("AUTH_PASSWORD_REQUIREMENTS") ?? "",
    // Si en una conciliación saldrían más empleados que este porcentaje, se aborta:
    // suele indicar una lectura incompleta de SharePoint y no bajas reales.
    reconcileMaxDisablePercent: reconcileMaxDisablePercentRaw
      ? parsePercent(reconcileMaxDisablePercentRaw, "RECONCILE_MAX_DISABLE_PERCENT")
      : 35,
    reconcileNotifyTo: parseEmailList(Deno.env.get("RECONCILE_NOTIFY_TO") ?? DEFAULT_NOTIFY_TO),
    reconcileNotifyFrom: Deno.env.get("RECONCILE_NOTIFY_FROM")?.trim() || DEFAULT_NOTIFY_TO,
    // Las Edge Functions se cortan a los 150s (gratis) / 400s (pago): cada invocación
    // trabaja este tiempo y luego encadena la siguiente.
    syncStepBudgetSeconds: optionalPositiveInt("SYNC_STEP_BUDGET_SECONDS", 40),
    // Tope de registros por invocación para no pasar el límite de CPU (2s) de Edge Functions.
    syncStepMaxRecords: optionalPositiveInt("SYNC_STEP_MAX_RECORDS", 40),
    syncMaxTotalMinutes: optionalPositiveInt("SYNC_MAX_TOTAL_MINUTES", 240),
    syncLockSeconds: optionalPositiveInt("SYNC_LOCK_SECONDS", 600),
  };
}
