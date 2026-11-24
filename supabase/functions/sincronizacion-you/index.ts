import { parseChainState, runStepInBackground, startChain } from "./chain.ts";
import { loadConfig } from "./config.ts";
import { createAdminClient, createSyncService } from "./sync-factory.ts";
import {
  AppError,
  AuthorizationError,
  RequestValidationError,
} from "./types.ts";
import { buildEmptyResponse, buildJsonResponse, getBearerToken, sanitizeErrorMessage } from "./utils.ts";
import { parseRequestBody } from "./validators.ts";

function authorize(request: Request, expectedSecret: string): void {
  const bearerToken = getBearerToken(request.headers.get("authorization"));
  const headerSecret = request.headers.get("x-migration-secret");
  const providedSecret = bearerToken ?? headerSecret;

  if (!providedSecret || providedSecret !== expectedSecret) {
    throw new AuthorizationError();
  }
}

async function readChainStep(request: Request): Promise<unknown> {
  try {
    const raw = await request.clone().json();
    return raw && typeof raw === "object" && "chainStep" in raw ? (raw as { chainStep: unknown }).chainStep : undefined;
  } catch {
    return undefined;
  }
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") {
    return buildEmptyResponse();
  }

  if (request.method !== "POST") {
    return buildJsonResponse({ success: false, error: "Metodo no permitido" }, 405);
  }

  try {
    const config = loadConfig();
    authorize(request, config.migrationSecret);

    // Paso intermedio de una pasada completa (auto-invocación de chain.ts).
    const chainStep = await readChainStep(request);
    if (chainStep !== undefined) {
      const state = parseChainState(chainStep);
      runStepInBackground(config, createAdminClient(config), state);
      return buildJsonResponse({ success: true, runId: state.runId, step: state.step }, 202);
    }

    const body = await parseRequestBody(request);
    const roleId = body.roleId ?? config.defaultRoleId;

    if (!Number.isInteger(roleId) || roleId <= 0) {
      throw new RequestValidationError("roleId debe ser un entero positivo");
    }

    const isFullPass = !body.email && !body.cedula && !body.sharePointItemId &&
      body.limit === null && body.offset === null;

    // Pasada completa: se encadena en segundo plano hasta recorrer toda la lista.
    if (isFullPass) {
      const result = await startChain(config, createAdminClient(config), {
        source: "sincronizacion-you",
        dryRun: body.dryRun,
        roleId,
        reconcileMissing: body.reconcileMissing,
        reconcileMaxDisablePercent: body.reconcileMaxDisablePercent,
      });
      if (!result.started) {
        return buildJsonResponse(
          {
            success: false,
            error: "Ya hay una sincronizacion en curso o termino hace muy poco.",
            code: "SYNC_IN_PROGRESS",
            lockSeconds: result.lockSeconds,
          },
          409,
        );
      }
      return buildJsonResponse(
        { success: true, message: "Sincronizacion iniciada", runId: result.runId, startedAt: result.startedAt },
        202,
      );
    }

    // Ejecución puntual (email, cédula, item o limit/offset manual): síncrona como antes.
    const syncService = createSyncService(config);
    const startedAt = new Date().toISOString();
    const response = await syncService.run({
      dryRun: body.dryRun,
      filters: body,
      startedAt,
      roleId,
    });

    return buildJsonResponse(response, 200);
  } catch (error) {
    if (error instanceof AppError) {
      const responseBody = {
        success: false,
        error: error.message,
        code: error.code,
      };
      return buildJsonResponse(responseBody, error.status);
    }

    const message = sanitizeErrorMessage(error);
    return buildJsonResponse(
      {
        success: false,
        error: message,
      },
      500,
    );
  }
});
