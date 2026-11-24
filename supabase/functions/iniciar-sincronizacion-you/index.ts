// Endpoint PUBLICO (sin JWT ni secreto) para disparar la sincronizacion de usuarios
// desde SharePoint. Por ser publico:
// - Ignora cualquier body: siempre es una pasada completa real con el rol por
//   defecto (no se puede cambiar roleId, filtros ni dryRun).
// - Solo una pasada a la vez: usa el candado de migration_cursor. Ademas exige que
//   hayan pasado PUBLIC_SYNC_COOLDOWN_SECONDS (default 300) desde el ultimo latido.
// - Responde 202 de inmediato; la pasada se encadena en segundo plano (ver
//   ../sincronizacion-you/chain.ts) hasta recorrer toda la lista.

import { startChain } from "../sincronizacion-you/chain.ts";
import { loadConfig } from "../sincronizacion-you/config.ts";
import { createAdminClient } from "../sincronizacion-you/sync-factory.ts";
import { AppError } from "../sincronizacion-you/types.ts";
import { sanitizeErrorMessage } from "../sincronizacion-you/utils.ts";

const DEFAULT_COOLDOWN_SECONDS = 300;

const CORS_HEADERS: HeadersInit = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

function json(body: Record<string, unknown>, status: number, extraHeaders: HeadersInit = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, ...extraHeaders },
  });
}

function getCooldownSeconds(): number {
  const raw = Deno.env.get("PUBLIC_SYNC_COOLDOWN_SECONDS");
  const parsed = raw ? Number(raw) : DEFAULT_COOLDOWN_SECONDS;
  return Number.isInteger(parsed) && parsed > 0 ? parsed : DEFAULT_COOLDOWN_SECONDS;
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  if (request.method !== "POST") {
    return json({ success: false, error: "Metodo no permitido" }, 405);
  }

  try {
    const config = loadConfig();
    const result = await startChain(config, createAdminClient(config), {
      source: "iniciar-sincronizacion-you",
      dryRun: false,
      roleId: config.defaultRoleId,
      reconcileMissing: null,
      reconcileMaxDisablePercent: null,
      lockSeconds: getCooldownSeconds(),
    });

    if (!result.started) {
      return json(
        {
          success: false,
          error: "Ya hay una sincronizacion en curso o termino hace muy poco. Intenta de nuevo mas tarde.",
          code: "SYNC_IN_PROGRESS",
          lockSeconds: result.lockSeconds,
        },
        429,
        { "Retry-After": String(result.lockSeconds) },
      );
    }

    return json(
      {
        success: true,
        message: "Sincronizacion iniciada",
        runId: result.runId,
        startedAt: result.startedAt,
      },
      202,
    );
  } catch (error) {
    if (error instanceof AppError) {
      return json({ success: false, error: error.message, code: error.code }, error.status);
    }
    console.error("Error al iniciar la sincronizacion publica:", sanitizeErrorMessage(error));
    return json({ success: false, error: "No se pudo iniciar la sincronizacion" }, 500);
  }
});
