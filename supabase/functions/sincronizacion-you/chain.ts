import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { LogService } from "./log.service.ts";
import { DatabaseService } from "./database.service.ts";
import { createNotificationService, createSyncService } from "./sync-factory.ts";
import { StructureError } from "./sync.service.ts";
import type { EnvConfig, ReconciliationResult, RemovedUserDetail, SyncChainState, SyncSummary } from "./types.ts";
import { RequestValidationError } from "./types.ts";
import { emptyReconciliation } from "./reconcile.service.ts";
import { nowIso, sanitizeErrorMessage } from "./utils.ts";

/**
 * Pasada completa encadenada.
 *
 * Una Edge Function se corta a los 150s (gratis) / 400s (pago). Para recorrer toda
 * la lista YOU sin importar cuánto tarde, cada invocación:
 *   1. lee la lista COMPLETA de SharePoint (todas las páginas, orden por id),
 *   2. procesa desde el último id hecho hasta agotar SYNC_STEP_BUDGET_SECONDS,
 *   3. registra el avance (LOG "SINCRONIZACION_LOTE" + migration_cursor) y
 *   4. se auto-invoca (POST protegido con MIGRATION_SECRET) para seguir.
 * Al terminar la lista corre la conciliación en una invocación propia y escribe
 * "SINCRONIZACION_FINALIZADA". Toda la cadena tiene un tope de SYNC_MAX_TOTAL_MINUTES.
 *
 * migration_cursor sirve de candado/latido: updated_at = último latido y
 * next_offset = registros ya procesados en la pasada en curso.
 */

declare const EdgeRuntime: { waitUntil(promise: Promise<unknown>): void };

const MAX_STEP_ATTEMPTS = 3;
const MAX_ERROR_SAMPLES_IN_LOG = 50;
const FUNCTION_NAME = "sincronizacion-you";

export interface StartChainInput {
  source: string;
  dryRun: boolean;
  roleId: number;
  reconcileMissing: boolean | null;
  reconcileMaxDisablePercent: number | null;
  /** Segundos sin latido para considerar libre el candado (mínimo config.syncLockSeconds). */
  lockSeconds?: number;
}

export type StartChainResult =
  | { started: true; runId: string; startedAt: string }
  | { started: false; lockSeconds: number };

function emptySummary(): SyncSummary {
  return {
    sharePointRecords: null,
    processed: 0,
    created: 0,
    updated: 0,
    disabled: 0,
    reactivated: 0,
    repaired: 0,
    unchanged: 0,
    skipped: 0,
    errors: 0,
  };
}

/**
 * Toma el candado (si no hay otra pasada viva) y arranca el primer paso en segundo plano.
 */
export async function startChain(
  config: EnvConfig,
  supabase: SupabaseClient,
  input: StartChainInput,
): Promise<StartChainResult> {
  const lockSeconds = Math.max(input.lockSeconds ?? 0, config.syncLockSeconds);
  const now = new Date();
  const threshold = new Date(now.getTime() - lockSeconds * 1000).toISOString();

  // Compare-and-set atómico: solo una petición mueve updated_at si el candado está libre.
  const { data: claimed, error } = await supabase
    .from("migration_cursor")
    .update({ updated_at: now.toISOString(), next_offset: 0 })
    .eq("id", 1)
    .lt("updated_at", threshold)
    .select("id");

  if (error) {
    throw new Error(`No se pudo tomar el candado de sincronizacion: ${error.message}`);
  }
  if (!claimed || claimed.length === 0) {
    return { started: false, lockSeconds };
  }

  const state: SyncChainState = {
    runId: crypto.randomUUID(),
    phase: "process",
    step: 1,
    attempt: 0,
    chainStartedAt: now.toISOString(),
    source: input.source,
    dryRun: input.dryRun,
    roleId: input.roleId,
    afterItemId: null,
    reconcileMissing: input.reconcileMissing,
    reconcileMaxDisablePercent: input.reconcileMaxDisablePercent,
    summary: emptySummary(),
    errorSamples: [],
  };

  const logService = new LogService(new DatabaseService(supabase));
  await logService.writeLog({
    usuario: null,
    accion: "SINCRONIZACION_INICIADA",
    entidad: "SINCRONIZACION_YOU",
    resultado: state.dryRun ? "SIMULADO" : "EXITOSO",
    mensaje: {
      modo: "PASADA_COMPLETA",
      runId: state.runId,
      origen: state.source,
      dryRun: state.dryRun,
      roleId: state.roleId,
      presupuestoPorPasoSegundos: config.syncStepBudgetSeconds,
      maximoRegistrosPorPaso: config.syncStepMaxRecords,
      maximoTotalMinutos: config.syncMaxTotalMinutes,
    },
  });

  runStepInBackground(config, supabase, state, now.getTime());
  return { started: true, runId: state.runId, startedAt: state.chainStartedAt };
}

/** Ejecuta un paso sin bloquear la respuesta HTTP. */
export function runStepInBackground(
  config: EnvConfig,
  supabase: SupabaseClient,
  state: SyncChainState,
  invocationStartedMs = Date.now(),
): void {
  EdgeRuntime.waitUntil(
    executeStep(config, supabase, state, invocationStartedMs).catch((error) => {
      console.error(`[${state.runId}] Error no controlado en el paso ${state.step}:`, sanitizeErrorMessage(error));
    }),
  );
}

async function executeStep(
  config: EnvConfig,
  supabase: SupabaseClient,
  original: SyncChainState,
  invocationStartedMs: number,
): Promise<void> {
  const database = new DatabaseService(supabase);
  const logService = new LogService(database);
  const elapsedTotalMs = Date.now() - new Date(original.chainStartedAt).getTime();

  if (elapsedTotalMs > config.syncMaxTotalMinutes * 60_000) {
    await fail(config, supabase, logService, original, `Se superó el tiempo máximo de ${config.syncMaxTotalMinutes} minutos`);
    return;
  }

  await heartbeat(supabase, null);

  // Se trabaja sobre una copia: si el paso falla, el reintento parte del estado original.
  const state: SyncChainState = structuredClone(original);
  const syncService = createSyncService(config, supabase);
  const deadlineMs = invocationStartedMs + config.syncStepBudgetSeconds * 1000;

  try {
    if (state.phase === "reconcile") {
      const { result: reconciliation, details } = await syncService.reconcilePass(state);
      await finish(config, supabase, logService, state, reconciliation, details);
      return;
    }

    const result = await syncService.processPass(state, deadlineMs, config.syncStepMaxRecords);
    state.afterItemId = result.lastItemId;

    await logService.writeLog({
      usuario: null,
      accion: "SINCRONIZACION_LOTE",
      entidad: "SINCRONIZACION_YOU",
      resultado: state.dryRun ? "SIMULADO" : "EXITOSO",
      mensaje: {
        runId: state.runId,
        paso: state.step,
        procesadosEnPaso: result.processedThisStep,
        avance: `${result.position}/${result.total}`,
        porcentaje: result.total > 0 ? Math.round((result.position * 1000) / result.total) / 10 : 100,
        ultimoItemId: result.lastItemId,
        acumulado: state.summary,
      },
    });
    await heartbeat(supabase, result.done ? result.total : result.position);

    if (!result.done) {
      await invokeNext(config, supabase, logService, { ...state, step: state.step + 1, attempt: 0 });
      return;
    }

    if (shouldReconcile(state)) {
      await invokeNext(config, supabase, logService, { ...state, phase: "reconcile", step: state.step + 1, attempt: 0 });
      return;
    }

    await finish(
      config,
      supabase,
      logService,
      state,
      emptyReconciliation(
        state.reconcileMissing === false ? "Omitida por reconcileMissing = false" : "No aplica",
      ),
    );
  } catch (error) {
    const message = sanitizeErrorMessage(error);
    if (!(error instanceof StructureError) && original.attempt + 1 < MAX_STEP_ATTEMPTS) {
      console.error(`[${original.runId}] Paso ${original.step} falló (intento ${original.attempt + 1}): ${message}`);
      await new Promise((resolve) => setTimeout(resolve, 5000 * (original.attempt + 1)));
      await invokeNext(config, supabase, logService, { ...original, attempt: original.attempt + 1 });
      return;
    }
    await fail(config, supabase, logService, original, message);
  }
}

function shouldReconcile(state: SyncChainState): boolean {
  return state.reconcileMissing !== false;
}

async function finish(
  config: EnvConfig,
  supabase: SupabaseClient,
  logService: LogService,
  state: SyncChainState,
  reconciliation: ReconciliationResult,
  removed: RemovedUserDetail[] = [],
): Promise<void> {
  const finishedAt = nowIso();
  const partialErrors = state.summary.errors > 0 || reconciliation.errors > 0;

  await logService.writeLog({
    usuario: null,
    accion: "SINCRONIZACION_FINALIZADA",
    entidad: "SINCRONIZACION_YOU",
    resultado: state.dryRun ? "SIMULADO" : partialErrors ? "ERROR" : "EXITOSO",
    mensaje: {
      modo: "PASADA_COMPLETA",
      runId: state.runId,
      origen: state.source,
      startedAt: state.chainStartedAt,
      finishedAt,
      durationMs: new Date(finishedAt).getTime() - new Date(state.chainStartedAt).getTime(),
      pasos: state.step,
      summary: state.summary,
      reconciliation,
      partialErrors,
      errores: state.errorSamples.slice(0, MAX_ERROR_SAMPLES_IN_LOG),
    },
  });

  // Pasada terminada: reinicia el contador de avance.
  await heartbeat(supabase, 0);

  await createNotificationService(config, supabase).sendRunReport({
    status: "FINALIZADA",
    runId: state.runId,
    source: state.source,
    dryRun: state.dryRun,
    startedAt: state.chainStartedAt,
    durationMs: new Date(finishedAt).getTime() - new Date(state.chainStartedAt).getTime(),
    steps: state.step,
    summary: state.summary,
    reconciliation,
    removed,
    errors: state.errorSamples,
    failureMessage: null,
  });
}

async function fail(
  config: EnvConfig,
  supabase: SupabaseClient,
  logService: LogService,
  state: SyncChainState,
  message: string,
): Promise<void> {
  console.error(`[${state.runId}] Sincronizacion detenida en el paso ${state.step}: ${message}`);
  await logService.writeLog({
    usuario: null,
    accion: "SINCRONIZACION_FALLIDA",
    entidad: "SINCRONIZACION_YOU",
    resultado: "ERROR",
    mensaje: {
      runId: state.runId,
      fase: state.phase,
      paso: state.step,
      intentos: state.attempt + 1,
      ultimoItemId: state.afterItemId,
      acumulado: state.summary,
      message,
    },
  });

  await createNotificationService(config, supabase).sendRunReport({
    status: "FALLIDA",
    runId: state.runId,
    source: state.source,
    dryRun: state.dryRun,
    startedAt: state.chainStartedAt,
    durationMs: Date.now() - new Date(state.chainStartedAt).getTime(),
    steps: state.step,
    summary: state.summary,
    reconciliation: null,
    removed: [],
    errors: state.errorSamples,
    failureMessage: message,
  });
}

/** Latido del candado; opcionalmente guarda cuántos registros van procesados. */
async function heartbeat(supabase: SupabaseClient, processed: number | null): Promise<void> {
  const payload: Record<string, unknown> = { updated_at: nowIso() };
  if (processed !== null) {
    payload.next_offset = processed;
  }
  const { error } = await supabase.from("migration_cursor").update(payload).eq("id", 1);
  if (error) {
    console.error("No se pudo actualizar migration_cursor:", error.message);
  }
}

/**
 * Lanza la siguiente invocación y espera solo su 202 (ella trabaja en segundo plano).
 * Reintenta errores de conexión y 5xx; no reintenta timeouts, porque la invocación
 * pudo haber arrancado y se duplicaría el paso.
 */
async function invokeNext(
  config: EnvConfig,
  supabase: SupabaseClient,
  logService: LogService,
  next: SyncChainState,
): Promise<void> {
  const url = `${config.supabaseUrl}/functions/v1/${FUNCTION_NAME}`;
  let lastError = "";

  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${config.migrationSecret}`,
        },
        body: JSON.stringify({ chainStep: next }),
        signal: AbortSignal.timeout(30_000),
      });
      await response.body?.cancel();
      if (response.ok) {
        return;
      }
      lastError = `status ${response.status}`;
      if (response.status < 500) {
        break;
      }
    } catch (error) {
      lastError = sanitizeErrorMessage(error);
      if (error instanceof DOMException && (error.name === "TimeoutError" || error.name === "AbortError")) {
        break;
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 2000 * attempt));
  }

  await fail(config, supabase, logService, next, `No se pudo encadenar la siguiente invocación: ${lastError}`);
}

/** Valida el estado recibido en una auto-invocación (ya autenticada con MIGRATION_SECRET). */
export function parseChainState(raw: unknown): SyncChainState {
  const value = raw as Partial<SyncChainState> | null;
  const isInt = (n: unknown) => Number.isInteger(n) && (n as number) >= 0;
  if (
    !value || typeof value !== "object" ||
    typeof value.runId !== "string" ||
    (value.phase !== "process" && value.phase !== "reconcile") ||
    !isInt(value.step) || !isInt(value.attempt) ||
    typeof value.chainStartedAt !== "string" || Number.isNaN(Date.parse(value.chainStartedAt)) ||
    typeof value.source !== "string" ||
    typeof value.dryRun !== "boolean" ||
    !Number.isInteger(value.roleId) || (value.roleId as number) <= 0 ||
    (value.afterItemId !== null && typeof value.afterItemId !== "string") ||
    !value.summary || typeof value.summary !== "object" ||
    !Array.isArray(value.errorSamples)
  ) {
    throw new RequestValidationError("chainStep invalido");
  }
  return value as SyncChainState;
}
