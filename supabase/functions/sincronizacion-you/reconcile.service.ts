import type { AuthService } from "./auth.service.ts";
import type { DatabaseService } from "./database.service.ts";
import type { GraphService } from "./graph.service.ts";
import type { LogService } from "./log.service.ts";
import type { NotificationService } from "./notification.service.ts";
import type { ManagedUserRow, ReconciliationResult, RemovedUserDetail } from "./types.ts";
import {
  normalizeCedula,
  normalizeEmail,
  normalizePublicStatus,
  normalizeSharePointRecord,
  nowIso,
  sanitizeErrorMessage,
} from "./utils.ts";

const MISSING_REASON = "No aparece en la lista YOU";

export interface ReconcileOptions {
  dryRun: boolean;
  roleId: number;
  maxDisablePercent: number;
}

function toDetail(
  row: ManagedUserRow,
  accion: RemovedUserDetail["accion"],
  error: string | null,
): RemovedUserDetail {
  const nombre = [row.persona?.nombres, row.persona?.apellidos]
    .map((value) => value?.trim())
    .filter((value) => !!value)
    .join(" ");
  return {
    usuarioId: row.usuario.id,
    numeroDocumento: row.persona?.numero_documento ?? null,
    nombre: nombre || null,
    correo: row.usuario.correo ?? row.persona?.correo ?? null,
    accion,
    error,
  };
}

export function emptyReconciliation(reason: string | null): ReconciliationResult {
  return {
    executed: false,
    reason,
    sharePointRecords: 0,
    activeUsersWithRole: 0,
    missing: 0,
    disabled: 0,
    roleDisabled: 0,
    skipped: 0,
    errors: 0,
  };
}

/**
 * En YOU las personas retiradas se eliminan de la lista. Este servicio
 * inactiva a los empleados (rol de la sincronización ACTIVO) cuya cédula y
 * correo ya no aparecen en la lista completa.
 */
export class ReconcileService {
  constructor(
    private readonly graphService: GraphService,
    private readonly authService: AuthService,
    private readonly databaseService: DatabaseService,
    private readonly logService: LogService,
    private readonly notificationService: NotificationService,
  ) {}

  /**
   * Concilia sin enviar correo y devuelve el detalle de cada persona sacada; lo usa
   * la pasada completa, que lo incluye en el correo de resumen de la ejecución.
   */
  async runWithDetails(
    options: ReconcileOptions,
  ): Promise<{ result: ReconciliationResult; details: RemovedUserDetail[] }> {
    const details: RemovedUserDetail[] = [];
    const result = await this.reconcile(options, details);
    return { result, details };
  }

  async run(options: ReconcileOptions): Promise<ReconciliationResult> {
    const details: RemovedUserDetail[] = [];
    const result = await this.reconcile(options, details);
    await this.notificationService.sendReconcileReport({ dryRun: options.dryRun, result, details });
    return result;
  }

  private async reconcile(options: ReconcileOptions, details: RemovedUserDetail[]): Promise<ReconciliationResult> {
    const result = emptyReconciliation(null);

    // Si Graph falla aquí, lanza y no se inactiva a nadie.
    const records = (await this.graphService.fetchAllItems()).map((item) => normalizeSharePointRecord(item));
    result.sharePointRecords = records.length;

    if (records.length === 0) {
      result.reason = "La lista YOU llegó vacía; no se inactiva a nadie";
      return result;
    }

    const cedulasInYou = new Set(records.map((record) => record.cedula).filter((value): value is string => !!value));
    const emailsInYou = new Set(records.map((record) => record.email).filter((value): value is string => !!value));

    const managed = await this.databaseService.findActiveAssignmentsWithUser(options.roleId);
    result.activeUsersWithRole = managed.length;

    const missing: ManagedUserRow[] = [];
    for (const row of managed) {
      const presence = this.checkPresence(row, cedulasInYou, emailsInYou);
      if (presence === "unknown") {
        result.skipped += 1;
      } else if (presence === "missing") {
        missing.push(row);
      }
    }
    result.missing = missing.length;

    const missingPercent = managed.length > 0 ? (missing.length * 100) / managed.length : 0;
    if (missingPercent > options.maxDisablePercent) {
      result.reason =
        `Se abortó: ${missing.length} de ${managed.length} empleados (${missingPercent.toFixed(1)}%) ` +
        `no aparecen en YOU y el máximo permitido es ${options.maxDisablePercent}%. ` +
        "Revise la lista o reintente con reconcileMaxDisablePercent.";
      await this.logService.writeLog({
        usuario: null,
        accion: "ERROR_SHAREPOINT",
        entidad: "SINCRONIZACION_YOU",
        resultado: "ERROR",
        mensaje: { fase: "CONCILIACION", message: result.reason },
      });
      details.push(...missing.map((row) => toDetail(row, "PENDIENTE", null)));
      return result;
    }

    result.executed = true;

    if (missing.length === 0) {
      return result;
    }

    const usersWithOtherRoles = await this.databaseService.findUserIdsWithOtherActiveRoles(
      missing.map((row) => row.usuario.id),
      options.roleId,
    );

    for (const row of missing) {
      try {
        if (usersWithOtherRoles.has(row.usuario.id)) {
          await this.disableRoleOnly(row, options.dryRun);
          result.roleDisabled += 1;
          details.push(toDetail(row, "ROL_INACTIVADO", null));
        } else {
          await this.disableUser(row, options.dryRun);
          result.disabled += 1;
          details.push(toDetail(row, "USUARIO_INACTIVADO", null));
        }
      } catch (error) {
        result.errors += 1;
        details.push(toDetail(row, "ERROR", sanitizeErrorMessage(error)));
        await this.logService.writeLog({
          usuario: row.usuario.id,
          accion: "ERROR_BASE_DATOS",
          entidad: "SINCRONIZACION_YOU",
          resultado: "ERROR",
          mensaje: {
            fase: "CONCILIACION",
            numeroDocumento: row.persona?.numero_documento ?? null,
            email: row.usuario.correo,
            message: sanitizeErrorMessage(error),
          },
        });
      }
    }

    return result;
  }

  /*
   * Se busca por cédula y, como respaldo, por correo: un registro de YOU con la
   * cédula vacía o mal escrita no debe dejar sin acceso a su dueño.
   */
  private checkPresence(
    row: ManagedUserRow,
    cedulasInYou: Set<string>,
    emailsInYou: Set<string>,
  ): "present" | "missing" | "unknown" {
    const cedula = normalizeCedula(row.persona?.numero_documento);
    const emails = [normalizeEmail(row.usuario.correo), normalizeEmail(row.persona?.correo)].filter(
      (value): value is string => !!value,
    );

    if (!cedula && emails.length === 0) {
      return "unknown";
    }
    if (cedula && cedulasInYou.has(cedula)) {
      return "present";
    }
    if (emails.some((email) => emailsInYou.has(email))) {
      return "present";
    }
    return "missing";
  }

  /*
   * Tiene otro rol activo (TIENDA, CONTROL_INTERNO, SOCIO...): conserva la
   * cuenta y solo pierde el rol que asigna la sincronización.
   */
  private async disableRoleOnly(row: ManagedUserRow, dryRun: boolean): Promise<void> {
    if (!dryRun) {
      await this.databaseService.updateRoleAssignment(row.idUsuarioRol, { estado: "INACTIVO" });
    }

    await this.logService.writeLog({
      usuario: row.usuario.id,
      accion: "ROL_ACTUALIZADO",
      entidad: "SINCRONIZACION_YOU",
      resultado: dryRun ? "SIMULADO" : "EXITOSO",
      mensaje: {
        fase: "CONCILIACION",
        numeroDocumento: row.persona?.numero_documento ?? null,
        email: row.usuario.correo,
        motivo: `${MISSING_REASON}; conserva otros roles activos`,
        changedFields: ["USUARIOS_ROLES.estado"],
      },
    });
  }

  private async disableUser(row: ManagedUserRow, dryRun: boolean): Promise<void> {
    const authUser = await this.authService.getUserById(row.usuario.auth_user_id);
    const authNeedsUpdate = authUser !== null && !this.authService.isBanned(authUser);
    const personaNeedsUpdate = row.persona !== null && normalizePublicStatus(row.persona.estado) !== "INACTIVO";
    const usuarioNeedsUpdate = normalizePublicStatus(row.usuario.estado) !== "INACTIVO";

    if (!dryRun) {
      if (authNeedsUpdate && authUser) {
        await this.authService.disableMissingUser(authUser);
      }
      if (personaNeedsUpdate && row.persona) {
        await this.databaseService.updatePersona(row.persona.id, {
          estado: "INACTIVO",
          fecha_actualizacion: nowIso(),
        });
      }
      if (usuarioNeedsUpdate) {
        await this.databaseService.updateUsuario(row.usuario.id, {
          estado: "INACTIVO",
          fecha_actualizacion: nowIso(),
        });
      }
      await this.databaseService.updateRoleAssignment(row.idUsuarioRol, { estado: "INACTIVO" });
    }

    await this.logService.writeLog({
      usuario: row.usuario.id,
      accion: "USUARIO_DESHABILITADO",
      entidad: "SINCRONIZACION_YOU",
      resultado: dryRun ? "SIMULADO" : "EXITOSO",
      mensaje: {
        fase: "CONCILIACION",
        numeroDocumento: row.persona?.numero_documento ?? null,
        email: row.usuario.correo,
        motivo: MISSING_REASON,
        changedFields: [
          ...(authNeedsUpdate ? ["AUTH_USERS.estado"] : []),
          ...(personaNeedsUpdate ? ["PERSONAS.estado"] : []),
          ...(usuarioNeedsUpdate ? ["USUARIOS.estado"] : []),
          "USUARIOS_ROLES.estado",
        ],
      },
    });
  }
}
