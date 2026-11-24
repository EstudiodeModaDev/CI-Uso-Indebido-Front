import type {
  EnvConfig,
  GraphBatchResult,
  GraphListResponse,
  GraphTokenResponse,
  SharePointItem,
} from "./types.ts";
import { createAbortSignal, getSharePointFieldMap, sanitizeErrorMessage } from "./utils.ts";
import { MicrosoftGraphError, MicrosoftOAuthError } from "./types.ts";

const GRAPH_MAX_RETRIES = 5;
const RETRYABLE_STATUS = new Set([429, 500, 502, 503, 504]);

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Solo se piden las columnas mapeadas (no las ~50 de la lista): menos memoria y CPU.
 */
function expandFields(): string {
  const columns = [...new Set(Object.values(getSharePointFieldMap()).filter((name) => name))];
  return `fields($select=${columns.join(",")})`;
}

/** Ordena ids de SharePoint (enteros en texto) de forma numérica. */
export function compareItemIds(a: string, b: string): number {
  const na = Number(a);
  const nb = Number(b);
  if (Number.isFinite(na) && Number.isFinite(nb)) {
    return na - nb;
  }
  return a.localeCompare(b);
}

export class GraphService {
  constructor(private readonly config: EnvConfig) {}

  async fetchItemsBatch(
    sharePointItemId: string | null,
    offset: number,
    limit: number,
  ): Promise<GraphBatchResult> {
    const token = await this.getAccessToken();
    if (sharePointItemId) {
      const item = await this.fetchItemById(token, sharePointItemId);
      return {
        items: item ? [item] : [],
        totalAvailable: item ? 1 : 0,
        hasMore: false,
        nextOffset: 0,
        offsetUsed: 0,
      };
    }
    return await this.fetchBatchByOffset(token, offset, limit);
  }

  /**
   * Lee la lista completa siguiendo todas las páginas (@odata.nextLink) hasta que
   * Graph no devuelva más. Cada página se reintenta ante throttling (429) y errores
   * transitorios; si una página falla definitivamente, lanza: nunca devuelve una
   * lista parcial. Valida que no haya ids repetidos ni elementos sin id y devuelve
   * los elementos ordenados por id numérico (orden estable entre invocaciones).
   */
  async fetchAllItems(): Promise<SharePointItem[]> {
    const token = await this.getAccessToken();
    const batch = await this.fetchBatchByOffset(token, 0, Number.POSITIVE_INFINITY);
    if (batch.hasMore) {
      throw new MicrosoftGraphError("La lectura completa de SharePoint terminó con páginas pendientes");
    }

    const seen = new Set<string>();
    for (const item of batch.items) {
      if (!item.id) {
        throw new MicrosoftGraphError("SharePoint devolvió un elemento sin id");
      }
      if (seen.has(item.id)) {
        throw new MicrosoftGraphError(`SharePoint devolvió el elemento ${item.id} repetido entre páginas`);
      }
      seen.add(item.id);
    }

    return [...batch.items].sort((a, b) => compareItemIds(a.id, b.id));
  }

  /**
   * Envía un correo HTML con permisos de aplicación (requiere Mail.Send).
   */
  async sendMail(from: string, to: string[], subject: string, html: string): Promise<void> {
    const token = await this.getAccessToken();
    const url = `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(from)}/sendMail`;

    let response: Response;
    try {
      response = await fetch(url, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          message: {
            subject,
            body: { contentType: "HTML", content: html },
            toRecipients: to.map((address) => ({ emailAddress: { address } })),
          },
          saveToSentItems: false,
        }),
        signal: createAbortSignal(this.config.graphTimeoutMs),
      });
    } catch (error) {
      throw new MicrosoftGraphError(sanitizeErrorMessage(error));
    }

    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      throw new MicrosoftGraphError(`sendMail respondio ${response.status} ${detail.slice(0, 300)}`);
    }
  }

  private async getAccessToken(): Promise<string> {
    const url = `https://login.microsoftonline.com/${this.config.msTenantId}/oauth2/v2.0/token`;
    const body = new URLSearchParams({
      client_id: this.config.msClientId,
      client_secret: this.config.msClientSecret,
      grant_type: "client_credentials",
      scope: "https://graph.microsoft.com/.default",
    });

    let response: Response;
    try {
      response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body,
        signal: createAbortSignal(this.config.graphTimeoutMs),
      });
    } catch (error) {
      throw new MicrosoftOAuthError(sanitizeErrorMessage(error));
    }

    if (!response.ok) {
      // Microsoft explica el motivo en error / error_description (p. ej. AADSTS7000222 = secreto vencido).
      let detail = "";
      try {
        const errorBody = (await response.json()) as { error?: string; error_description?: string };
        const description = (errorBody.error_description ?? "").split(/\r?\n/)[0];
        detail = [errorBody.error, description].filter(Boolean).join(": ");
      } catch {
        // cuerpo no JSON: se deja solo el status
      }
      throw new MicrosoftOAuthError(
        `Microsoft OAuth respondio ${response.status}${detail ? ` (${detail.slice(0, 300)})` : ""}`,
      );
    }

    const payload = (await response.json()) as GraphTokenResponse;
    if (!payload.access_token) {
      throw new MicrosoftOAuthError();
    }
    return payload.access_token;
  }

  private async fetchItemById(token: string, itemId: string): Promise<SharePointItem | null> {
    const url =
      `https://graph.microsoft.com/v1.0/sites/${this.config.msSiteId}/lists/${this.config.msListId}/items/${encodeURIComponent(itemId)}?$expand=${expandFields()}`;

    const response = await this.fetchWithRetry(url, token);

    if (response.status === 404) {
      return null;
    }

    if (!response.ok) {
      throw new MicrosoftGraphError(`SharePoint respondio ${response.status}${await graphErrorDetail(response)}`);
    }

    const item = (await response.json()) as { id: string; fields?: Record<string, unknown> };
    return { id: item.id, fields: item.fields ?? {} };
  }

  private async fetchBatchByOffset(token: string, offset: number, limit: number): Promise<GraphBatchResult> {
    const items: SharePointItem[] = [];
    let nextUrl =
      `https://graph.microsoft.com/v1.0/sites/${this.config.msSiteId}/lists/${this.config.msListId}/items?$expand=${expandFields()}`;
    let currentIndex = 0;

    while (nextUrl) {
      this.ensureGraphNextLink(nextUrl);

      const response = await this.fetchWithRetry(nextUrl, token);
      if (!response.ok) {
        throw new MicrosoftGraphError(`SharePoint respondio ${response.status}${await graphErrorDetail(response)}`);
      }

      const payload = (await response.json()) as GraphListResponse;
      // Una página sin "value" no es una página vacía: es una respuesta inválida.
      if (!Array.isArray(payload.value)) {
        throw new MicrosoftGraphError("SharePoint devolvió una página sin 'value'");
      }
      const pageItems = payload.value;

      for (const rawItem of pageItems) {
        if (currentIndex >= offset && items.length < limit) {
          items.push({
            id: rawItem.id,
            fields: rawItem.fields ?? {},
          });
        }
        currentIndex += 1;
      }

      const followingUrl = payload["@odata.nextLink"] ?? "";
      const hasMoreInCurrentPage = currentIndex > offset + items.length;
      if (items.length >= limit) {
        const hasMore = hasMoreInCurrentPage || Boolean(followingUrl);
        return {
          items,
          totalAvailable: null,
          hasMore,
          nextOffset: hasMore ? offset + items.length : 0,
          offsetUsed: offset,
        };
      }

      nextUrl = followingUrl;
    }

    return {
      items,
      totalAvailable: currentIndex,
      hasMore: false,
      nextOffset: 0,
      offsetUsed: offset,
    };
  }

  /**
   * GET a Graph con reintentos ante fallas de red/timeout, 429 y 5xx transitorios.
   * Respeta Retry-After; si no viene, espera 1s, 2s, 4s, 8s, 16s.
   */
  private async fetchWithRetry(url: string, token: string): Promise<Response> {
    let lastError = "";
    for (let attempt = 0; attempt <= GRAPH_MAX_RETRIES; attempt++) {
      if (attempt > 0) {
        await sleep(this.retryDelayMs(attempt, lastError));
      }
      try {
        const response = await fetch(url, {
          headers: { Authorization: `Bearer ${token}` },
          signal: createAbortSignal(this.config.graphTimeoutMs),
        });
        if (!RETRYABLE_STATUS.has(response.status)) {
          return response;
        }
        const retryAfter = response.headers.get("retry-after");
        await response.body?.cancel();
        lastError = `status ${response.status}${retryAfter ? `|retry-after=${retryAfter}` : ""}`;
      } catch (error) {
        lastError = sanitizeErrorMessage(error);
      }
    }
    throw new MicrosoftGraphError(
      `SharePoint no respondió tras ${GRAPH_MAX_RETRIES + 1} intentos (${lastError.split("|")[0]})`,
    );
  }

  private retryDelayMs(attempt: number, lastError: string): number {
    const match = /retry-after=(\d+)/.exec(lastError);
    if (match) {
      return Math.min(Number(match[1]), 60) * 1000;
    }
    return 1000 * 2 ** (attempt - 1);
  }

  private ensureGraphNextLink(url: string): void {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" || parsed.hostname !== "graph.microsoft.com") {
      throw new MicrosoftGraphError("Se rechazo un @odata.nextLink invalido");
    }
  }
}

/** Extrae error.code / error.message de una respuesta de Graph para el LOG. */
async function graphErrorDetail(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { error?: { code?: string; message?: string } };
    const detail = [body.error?.code, body.error?.message].filter(Boolean).join(": ");
    return detail ? ` (${detail.slice(0, 300)})` : "";
  } catch {
    return "";
  }
}
