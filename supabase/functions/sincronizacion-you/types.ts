import type { User } from "npm:@supabase/supabase-js@2";

export type PublicStatus = "ACTIVO" | "INACTIVO";
export type LogResult = "EXITOSO" | "ERROR" | "OMITIDO" | "SIN_CAMBIOS" | "SIMULADO";
export type LogEntity =
  | "SINCRONIZACION_YOU"
  | "SHAREPOINT"
  | "AUTH_USERS"
  | "PERSONAS"
  | "USUARIOS"
  | "USUARIOS_ROLES";
export type LogAction =
  | "SINCRONIZACION_INICIADA"
  | "SINCRONIZACION_FINALIZADA"
  | "SINCRONIZACION_LOTE"
  | "SINCRONIZACION_FALLIDA"
  | "USUARIO_CREADO"
  | "USUARIO_ACTUALIZADO"
  | "USUARIO_DESHABILITADO"
  | "USUARIO_REACTIVADO"
  | "ROL_ASIGNADO"
  | "ROL_ACTUALIZADO"
  | "REGISTRO_REPARADO"
  | "REGISTRO_OMITIDO"
  | "ERROR_VALIDACION"
  | "ERROR_SHAREPOINT"
  | "ERROR_AUTH"
  | "ERROR_BASE_DATOS"
  | "COMPENSACION_EJECUTADA"
  | "ERROR_COMPENSACION";

export interface EnvConfig {
  msTenantId: string;
  msClientId: string;
  msClientSecret: string;
  msSiteId: string;
  msListId: string;
  migrationSecret: string;
  supabaseUrl: string;
  supabaseServiceRoleKey: string;
  defaultRoleId: number;
  graphTimeoutMs: number;
  authMinimumPasswordLength: number;
  authPasswordRequirements: string;
  reconcileMaxDisablePercent: number;
  /**
   * Destinatarios del reporte de la conciliación (registros sacados de la lista).
   */
  reconcileNotifyTo: string[];
  /**
   * Buzón desde el que se envía el reporte (Graph /users/{sender}/sendMail).
   */
  reconcileNotifyFrom: string;
  /** Segundos de trabajo por invocación antes de encadenar la siguiente. */
  syncStepBudgetSeconds: number;
  /** Máximo de registros procesados por invocación. */
  syncStepMaxRecords: number;
  /** Duración máxima de una pasada completa encadenada, en minutos. */
  syncMaxTotalMinutes: number;
  /** Una pasada sin latido en este tiempo se considera muerta y se puede iniciar otra. */
  syncLockSeconds: number;
}

export interface SyncRequestBody {
  dryRun: boolean;
  email: string | null;
  cedula: string | null;
  sharePointItemId: string | null;
  limit: number | null;
  offset: number | null;
  roleId: number | null;
  /**
   * null: la conciliación corre sola al terminar de recorrer la lista.
   * true: se fuerza en esta ejecución. false: se omite.
   */
  reconcileMissing: boolean | null;
  /**
   * Sobrescribe RECONCILE_MAX_DISABLE_PERCENT solo para esta ejecución.
   */
  reconcileMaxDisablePercent: number | null;
}

export interface SharePointListItemFields {
  cedula?: unknown;
  nombres?: unknown;
  primer_apellido?: unknown;
  segundo_apellido?: unknown;
  telefono?: unknown;
  email?: unknown;
  estado_contrato?: unknown;
  [key: string]: unknown;
}

export interface SharePointItem {
  id: string;
  fields: SharePointListItemFields;
}

export interface GraphListResponse {
  value: Array<{
    id: string;
    fields?: SharePointListItemFields;
  }>;
  "@odata.nextLink"?: string;
}

export interface GraphTokenResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
}

export interface NormalizedSharePointRecord {
  sourceId: string;
  cedula: string | null;
  nombres: string | null;
  primerApellido: string | null;
  segundoApellido: string | null;
  apellidos: string | null;
  /** La lista trae el nombre completo en "nombres" y no tiene columnas de apellidos. */
  fullNameOnly: boolean;
  telefono: string | null;
  email: string | null;
  estadoContratoRaw: unknown;
  isActiveContract: boolean | null;
  publicStatus: PublicStatus | null;
}

export interface PersonaRow {
  id: string;
  tipo_documento: string | null;
  numero_documento: string;
  nombres: string | null;
  apellidos: string | null;
  correo: string;
  telefono: string | null;
  estado: string | null;
  created_at: string;
  fecha_actualizacion: string | null;
}

export interface UsuarioRow {
  id: number;
  id_persona: string;
  correo: string;
  estado: string | null;
  requiere_cambio_password: boolean | null;
  intentos_fallidos: number | null;
  ultimo_ingreso: string | null;
  fecha_creacion: string | null;
  fecha_actualizacion: string | null;
  auth_user_id: string;
}

export interface UsuarioRolRow {
  id_usuario_rol: number;
  id_usuario: number | null;
  id_rol: number | null;
  estado: string | null;
  fecha_asignacion: string | null;
}

export interface LogWriteInput {
  usuario: number | null;
  accion: LogAction;
  entidad: LogEntity;
  resultado: LogResult;
  mensaje: string | Record<string, unknown>;
}

export interface ProcessingIssue {
  sourceId: string;
  numeroDocumento: string | null;
  email: string | null;
  message: string;
}

export interface SyncSummary {
  sharePointRecords: number | null;
  processed: number;
  created: number;
  updated: number;
  disabled: number;
  reactivated: number;
  repaired: number;
  unchanged: number;
  skipped: number;
  errors: number;
}

export interface SyncResponseBody {
  success: boolean;
  dryRun: boolean;
  startedAt: string;
  finishedAt: string;
  durationMs: number;
  filters: {
    email: string | null;
    cedula: string | null;
    sharePointItemId: string | null;
    limit: number | null;
    offset: number | null;
    roleId: number;
  };
  cursor: {
    source: "default" | "manual" | "stored";
    offsetUsed: number;
    nextOffset: number;
    hasMore: boolean;
    batchSize: number;
  };
  summary: SyncSummary;
  reconciliation: ReconciliationResult;
  partialErrors: boolean;
  errors: ProcessingIssue[];
}

/**
 * Empleado con el rol de la sincronización activo, con su usuario y persona.
 */
export interface ManagedUserRow {
  idUsuarioRol: number;
  usuario: {
    id: number;
    correo: string | null;
    estado: string | null;
    auth_user_id: string | null;
  };
  persona: {
    id: string;
    numero_documento: string | null;
    nombres: string | null;
    apellidos: string | null;
    correo: string | null;
    estado: string | null;
  } | null;
}

/**
 * Un empleado que la conciliación sacó (o intentó sacar) por no estar en YOU.
 */
export interface RemovedUserDetail {
  usuarioId: number;
  numeroDocumento: string | null;
  nombre: string | null;
  correo: string | null;
  /**
   * PENDIENTE: la conciliación se abortó por el tope de porcentaje y no se tocó.
   */
  accion: "USUARIO_INACTIVADO" | "ROL_INACTIVADO" | "PENDIENTE" | "ERROR";
  error: string | null;
}

/**
 * Resultado de inactivar a quienes ya no aparecen en la lista YOU.
 */
export interface ReconciliationResult {
  executed: boolean;
  /**
   * Motivo por el que no se ejecutó o se abortó; null si terminó normal.
   */
  reason: string | null;
  sharePointRecords: number;
  activeUsersWithRole: number;
  missing: number;
  /**
   * Usuario bloqueado en Auth e INACTIVO en PERSONAS, USUARIOS y el rol.
   */
  disabled: number;
  /**
   * Tenía otro rol activo: solo se inactivó el rol de la sincronización.
   */
  roleDisabled: number;
  /**
   * Sin cédula ni correo para comparar; no se tocan.
   */
  skipped: number;
  errors: number;
}

export interface LocatedIdentity {
  persona: PersonaRow | null;
  usuario: UsuarioRow | null;
  authUser: User | null;
  authUserByEmail: User | null;
}

export interface ProcessRecordResult {
  kind: "created" | "updated" | "disabled" | "reactivated" | "repaired" | "unchanged" | "skipped" | "error";
  issue?: ProcessingIssue;
}

export interface SyncRunOptions {
  dryRun: boolean;
  filters: SyncRequestBody;
  startedAt: string;
  roleId: number;
}

/**
 * Estado de una pasada completa encadenada. Viaja en el body de cada
 * auto-invocación (protegida con MIGRATION_SECRET).
 */
export interface SyncChainState {
  runId: string;
  phase: "process" | "reconcile";
  /** Número de invocación dentro de la cadena (empieza en 1). */
  step: number;
  /** Reintento del mismo paso tras un error (empieza en 0). */
  attempt: number;
  chainStartedAt: string;
  source: string;
  dryRun: boolean;
  roleId: number;
  /** Último id de SharePoint procesado; null = desde el principio. */
  afterItemId: string | null;
  reconcileMissing: boolean | null;
  reconcileMaxDisablePercent: number | null;
  summary: SyncSummary;
  errorSamples: ProcessingIssue[];
}

export interface PassStepResult {
  done: boolean;
  lastItemId: string | null;
  total: number;
  position: number;
  processedThisStep: number;
}

export interface GraphBatchResult {
  items: SharePointItem[];
  totalAvailable: number | null;
  hasMore: boolean;
  nextOffset: number;
  offsetUsed: number;
}

export class AppError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status = 500, code = "APP_ERROR") {
    super(message);
    this.name = "AppError";
    this.status = status;
    this.code = code;
  }
}

export class ConfigError extends AppError {
  constructor(variableName: string) {
    super(variableName, 500, "CONFIG_ERROR");
    this.name = "ConfigError";
  }
}

export class AuthorizationError extends AppError {
  constructor(message = "No autorizado") {
    super(message, 401, "AUTHORIZATION_ERROR");
    this.name = "AuthorizationError";
  }
}

export class RequestValidationError extends AppError {
  constructor(message: string) {
    super(message, 400, "REQUEST_VALIDATION_ERROR");
    this.name = "RequestValidationError";
  }
}

export class MicrosoftOAuthError extends AppError {
  constructor(message = "No se pudo obtener el token de Microsoft Graph") {
    super(message, 502, "MICROSOFT_OAUTH_ERROR");
    this.name = "MicrosoftOAuthError";
  }
}

export class MicrosoftGraphError extends AppError {
  constructor(message = "No se pudo consultar SharePoint") {
    super(message, 502, "MICROSOFT_GRAPH_ERROR");
    this.name = "MicrosoftGraphError";
  }
}

export class SupabaseAuthError extends AppError {
  constructor(message = "Error en Supabase Auth") {
    super(message, 500, "SUPABASE_AUTH_ERROR");
    this.name = "SupabaseAuthError";
  }
}

export class DatabaseError extends AppError {
  constructor(message = "Error en base de datos") {
    super(message, 500, "DATABASE_ERROR");
    this.name = "DatabaseError";
  }
}

export class CompensationError extends AppError {
  constructor(message = "Error de compensacion") {
    super(message, 500, "COMPENSATION_ERROR");
    this.name = "CompensationError";
  }
}
