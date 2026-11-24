import type { NormalizedSharePointRecord, PublicStatus } from "./types.ts";

export const CORS_HEADERS: HeadersInit = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-migration-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

export function buildJsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body, null, 2), {
    status,
    headers: CORS_HEADERS,
  });
}

export function buildEmptyResponse(status = 204): Response {
  return new Response(null, {
    status,
    headers: CORS_HEADERS,
  });
}

export function normalizeNullableString(value: unknown): string | null {
  if (value === null || value === undefined) {
    return null;
  }
  const normalized = String(value).trim();
  return normalized.length > 0 ? normalized : null;
}

export function normalizeEmail(value: unknown): string | null {
  const normalized = normalizeNullableString(value);
  return normalized ? normalized.toLowerCase() : null;
}

export function normalizeCedula(value: unknown): string | null {
  return normalizeNullableString(value);
}

export function normalizePhone(value: unknown): string | null {
  return normalizeNullableString(value);
}

export function joinLastNames(
  firstLastName: string | null,
  secondLastName: string | null,
): string | null {
  const parts = [firstLastName, secondLastName]
    .map((part) => normalizeNullableString(part))
    .filter((part): part is string => Boolean(part));
  return parts.length > 0 ? parts.join(" ") : null;
}

export function removeDiacritics(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

export function normalizeComparableText(value: unknown): string | null {
  const normalized = normalizeNullableString(value);
  if (!normalized) {
    return null;
  }
  return removeDiacritics(normalized).toLowerCase().replace(/\s+/g, " ").trim();
}

export function isActiveContract(estadoContrato: unknown): boolean | null {
  const normalized = normalizeComparableText(estadoContrato);
  if (!normalized) {
    return null;
  }

  const activeValues = new Set(["activo", "active", "habilitado", "true", "1", "si"]);
  const inactiveValues = new Set([
    "inactivo",
    "inactive",
    "deshabilitado",
    "false",
    "0",
    "no",
    "terminado",
    "retirado",
  ]);

  if (activeValues.has(normalized)) {
    return true;
  }
  if (inactiveValues.has(normalized)) {
    return false;
  }
  return null;
}

export function maskDocument(value: string | null): string | null {
  if (!value) {
    return null;
  }
  if (value.length <= 4) {
    return "*".repeat(value.length);
  }
  return `${value.slice(0, 2)}***${value.slice(-2)}`;
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function areSameNullable(a: unknown, b: unknown): boolean {
  return normalizeNullableString(a) === normalizeNullableString(b);
}

export function areSameEmail(a: unknown, b: unknown): boolean {
  return normalizeEmail(a) === normalizeEmail(b);
}

export function normalizePublicStatus(value: unknown): PublicStatus | null {
  const normalized = normalizeComparableText(value);
  if (normalized === "activo") {
    return "ACTIVO";
  }
  if (normalized === "inactivo") {
    return "INACTIVO";
  }
  return null;
}

export type SharePointField =
  | "cedula"
  | "nombres"
  | "primer_apellido"
  | "segundo_apellido"
  | "telefono"
  | "email"
  | "estado_contrato";

const SHAREPOINT_FIELDS: SharePointField[] = [
  "cedula",
  "nombres",
  "primer_apellido",
  "segundo_apellido",
  "telefono",
  "email",
  "estado_contrato",
];

/** Columnas que pueden no existir en la lista (se mapean a ""). */
const OPTIONAL_FIELDS: SharePointField[] = ["primer_apellido", "segundo_apellido", "telefono"];

let cachedFieldMap: Record<SharePointField, string> | null = null;

/**
 * Nombre interno de cada columna en la lista de SharePoint. Por defecto es el mismo
 * nombre lógico; se sobrescribe con el secreto SHAREPOINT_FIELD_MAP (JSON), p. ej.
 * {"cedula":"Cedula","email":"field_5"}. Así un cambio de columnas no requiere código.
 */
export function getSharePointFieldMap(): Record<SharePointField, string> {
  if (cachedFieldMap) {
    return cachedFieldMap;
  }
  const map = Object.fromEntries(SHAREPOINT_FIELDS.map((field) => [field, field])) as Record<SharePointField, string>;
  const raw = Deno.env.get("SHAREPOINT_FIELD_MAP");
  if (raw) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new Error("SHAREPOINT_FIELD_MAP no es un JSON valido");
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("SHAREPOINT_FIELD_MAP debe ser un objeto JSON");
    }
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (!SHAREPOINT_FIELDS.includes(key as SharePointField)) {
        throw new Error(`SHAREPOINT_FIELD_MAP tiene una clave desconocida: ${key}`);
      }
      const optional = OPTIONAL_FIELDS.includes(key as SharePointField);
      if (typeof value !== "string" || (!optional && !value.trim())) {
        throw new Error(`SHAREPOINT_FIELD_MAP.${key} debe ser un texto no vacio`);
      }
      // "" en un campo opcional = la lista no tiene esa columna.
      map[key as SharePointField] = value.trim();
    }
  }
  cachedFieldMap = map;
  return map;
}

export function normalizeSharePointRecord(item: { id: string; fields: Record<string, unknown> }): NormalizedSharePointRecord {
  const fieldMap = getSharePointFieldMap();
  const f = (field: SharePointField): unknown => (fieldMap[field] ? item.fields[fieldMap[field]] : null);
  const fullNameOnly = !fieldMap.primer_apellido && !fieldMap.segundo_apellido;
  const primerApellido = normalizeNullableString(f("primer_apellido"));
  const segundoApellido = normalizeNullableString(f("segundo_apellido"));
  const active = isActiveContract(f("estado_contrato"));

  return {
    sourceId: item.id,
    cedula: normalizeCedula(f("cedula")),
    nombres: normalizeNullableString(f("nombres")),
    primerApellido,
    segundoApellido,
    apellidos: joinLastNames(primerApellido, segundoApellido),
    fullNameOnly,
    telefono: normalizePhone(f("telefono")),
    email: normalizeEmail(f("email")),
    estadoContratoRaw: f("estado_contrato"),
    isActiveContract: active,
    publicStatus: active === true ? "ACTIVO" : active === false ? "INACTIVO" : null,
  };
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function createAbortSignal(timeoutMs: number): AbortSignal {
  return AbortSignal.timeout(timeoutMs);
}

export function getBearerToken(value: string | null): string | null {
  if (!value) {
    return null;
  }
  const match = /^Bearer\s+(.+)$/i.exec(value.trim());
  return match?.[1]?.trim() ?? null;
}

export function sanitizeErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
}

export function toSerializableMessage(message: string | Record<string, unknown>): string {
  return typeof message === "string" ? message : JSON.stringify(message);
}
