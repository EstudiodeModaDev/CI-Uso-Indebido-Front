import type { GraphService } from "./graph.service.ts";
import type { LogService } from "./log.service.ts";
import type { ProcessingIssue, ReconciliationResult, RemovedUserDetail, SyncSummary } from "./types.ts";
import { sanitizeErrorMessage } from "./utils.ts";

export interface ReconcileReport {
  dryRun: boolean;
  result: ReconciliationResult;
  details: RemovedUserDetail[];
}

export interface RunReport {
  status: "FINALIZADA" | "FALLIDA";
  runId: string;
  source: string;
  dryRun: boolean;
  startedAt: string;
  durationMs: number;
  steps: number;
  summary: SyncSummary;
  reconciliation: ReconciliationResult | null;
  /** Personas que la conciliación inactivó, les quitó el rol, dejó pendientes o falló. */
  removed: RemovedUserDetail[];
  errors: ProcessingIssue[];
  failureMessage: string | null;
}

const ACTION_LABELS: Record<RemovedUserDetail["accion"], string> = {
  USUARIO_INACTIVADO: "Usuario inactivado",
  ROL_INACTIVADO: "Solo se quitó el rol (conserva otros roles)",
  PENDIENTE: "No se tocó (conciliación abortada)",
  ERROR: "Error al inactivar",
};

function escapeHtml(value: string | null | undefined): string {
  return (value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Envía por correo qué registros sacó la conciliación de la lista YOU.
 * Nunca lanza: si el correo falla, queda en LOG y la sincronización sigue.
 */
export class NotificationService {
  constructor(
    private readonly graphService: GraphService,
    private readonly logService: LogService,
    private readonly from: string,
    private readonly to: string[],
  ) {}

  /**
   * Resumen de cada ejecución completa (terminada o detenida por un fallo).
   * Nunca lanza: si el correo falla, queda en LOG.
   */
  async sendRunReport(report: RunReport): Promise<void> {
    if (this.to.length === 0) {
      return;
    }
    try {
      await this.graphService.sendMail(this.from, this.to, this.buildRunSubject(report), this.buildRunHtml(report));
    } catch (error) {
      await this.logService.writeLog({
        usuario: null,
        accion: "ERROR_SHAREPOINT",
        entidad: "SINCRONIZACION_YOU",
        resultado: "ERROR",
        mensaje: {
          fase: "NOTIFICACION_EJECUCION",
          runId: report.runId,
          destinatarios: this.to,
          message: sanitizeErrorMessage(error),
        },
      });
    }
  }

  private buildRunSubject(report: RunReport): string {
    const prefix = report.dryRun ? "[SIMULACIÓN] " : "";
    if (report.status === "FALLIDA") {
      return `${prefix}Sincronización YOU FALLIDA: ${report.failureMessage?.slice(0, 80) ?? "error"}`;
    }
    const s = report.summary;
    const conErrores = s.errors > 0 || (report.reconciliation?.errors ?? 0) > 0 ? " (con errores)" : "";
    return `${prefix}Sincronización YOU finalizada${conErrores}: ${s.created} creados, ${s.updated} actualizados, ${s.disabled + (report.reconciliation?.disabled ?? 0)} inactivados`;
  }

  private buildRunHtml(report: RunReport): string {
    const s = report.summary;
    const r = report.reconciliation;
    const minutes = (report.durationMs / 60000).toFixed(1);
    const statusLine = report.status === "FALLIDA"
      ? `<p style="color:#b00020"><strong>La sincronización se detuvo:</strong> ${escapeHtml(report.failureMessage)}</p>`
      : "<p><strong>La sincronización terminó de recorrer toda la lista.</strong></p>";
    const dryRun = report.dryRun
      ? "<p><strong>Modo simulación (dryRun): no se modificó ningún registro.</strong></p>"
      : "";

    const reconciliation = r
      ? `<h3 style="margin:16px 0 4px">Conciliación (empleados que ya no están en YOU)</h3>
        <ul>
          <li>Ejecutada: ${r.executed ? "sí" : "no"}${r.reason ? ` — ${escapeHtml(r.reason)}` : ""}</li>
          <li>No encontrados en YOU: ${r.missing}</li>
          <li>Usuarios inactivados: ${r.disabled}</li>
          <li>Solo rol inactivado: ${r.roleDisabled}</li>
          <li>Errores: ${r.errors}</li>
        </ul>`
      : "";

    const removedRows = report.removed
      .map(
        (detail) => `
        <tr>
          <td>${escapeHtml(detail.numeroDocumento)}</td>
          <td>${escapeHtml(detail.nombre)}</td>
          <td>${escapeHtml(detail.correo)}</td>
          <td>${escapeHtml(ACTION_LABELS[detail.accion])}${detail.error ? `<br><small>${escapeHtml(detail.error)}</small>` : ""}</td>
        </tr>`,
      )
      .join("");
    const removedTable = removedRows
      ? `<h3 style="margin:16px 0 4px">Personas que ya no están en YOU</h3>
        <table cellpadding="6" cellspacing="0" border="1" style="border-collapse:collapse;border-color:#ccc">
          <thead style="background:#f2f2f2">
            <tr><th>Cédula</th><th>Nombre</th><th>Correo</th><th>Acción</th></tr>
          </thead>
          <tbody>${removedRows}</tbody>
        </table>`
      : "";

    const errorRows = report.errors
      .slice(0, 50)
      .map(
        (issue) => `
        <tr>
          <td>${escapeHtml(issue.sourceId)}</td>
          <td>${escapeHtml(issue.numeroDocumento)}</td>
          <td>${escapeHtml(issue.email)}</td>
          <td>${escapeHtml(issue.message)}</td>
        </tr>`,
      )
      .join("");
    const errorsTable = errorRows
      ? `<h3 style="margin:16px 0 4px">Registros con error${report.errors.length > 50 ? " (primeros 50)" : ""}</h3>
        <table cellpadding="6" cellspacing="0" border="1" style="border-collapse:collapse;border-color:#ccc">
          <thead style="background:#f2f2f2">
            <tr><th>Item SharePoint</th><th>Cédula</th><th>Correo</th><th>Error</th></tr>
          </thead>
          <tbody>${errorRows}</tbody>
        </table>`
      : "";

    return `
      <div style="font-family:Segoe UI,Arial,sans-serif;font-size:14px;color:#222">
        ${statusLine}
        ${dryRun}
        <p>Origen: ${escapeHtml(report.source)} · Inicio: ${escapeHtml(report.startedAt)} · Duración: ${minutes} min · Pasos: ${report.steps}<br>
        <small>runId: ${escapeHtml(report.runId)}</small></p>
        <h3 style="margin:16px 0 4px">Sincronización</h3>
        <ul>
          <li>Registros en YOU: ${s.sharePointRecords ?? "—"}</li>
          <li>Procesados: ${s.processed}</li>
          <li>Creados: ${s.created}</li>
          <li>Actualizados: ${s.updated}</li>
          <li>Deshabilitados (retirados en YOU): ${s.disabled}</li>
          <li>Reactivados: ${s.reactivated}</li>
          <li>Reparados: ${s.repaired}</li>
          <li>Sin cambios: ${s.unchanged}</li>
          <li>Omitidos: ${s.skipped}</li>
          <li>Errores: ${s.errors}</li>
        </ul>
        ${reconciliation}
        ${removedTable}
        ${errorsTable}
      </div>`;
  }

  async sendReconcileReport(report: ReconcileReport): Promise<void> {
    if (report.details.length === 0 || this.to.length === 0) {
      return;
    }

    try {
      await this.graphService.sendMail(this.from, this.to, this.buildSubject(report), this.buildHtml(report));
    } catch (error) {
      await this.logService.writeLog({
        usuario: null,
        accion: "ERROR_SHAREPOINT",
        entidad: "SINCRONIZACION_YOU",
        resultado: "ERROR",
        mensaje: {
          fase: "NOTIFICACION_CONCILIACION",
          destinatarios: this.to,
          message: sanitizeErrorMessage(error),
        },
      });
    }
  }

  private buildSubject(report: ReconcileReport): string {
    const prefix = report.dryRun ? "[SIMULACIÓN] " : "";
    if (!report.result.executed) {
      return `${prefix}Sincronización YOU: conciliación abortada (${report.details.length} pendientes)`;
    }
    return `${prefix}Sincronización YOU: ${report.details.length} registro(s) sacados de la lista`;
  }

  private buildHtml(report: ReconcileReport): string {
    const { result } = report;
    const rows = report.details
      .map(
        (detail) => `
        <tr>
          <td>${escapeHtml(detail.numeroDocumento)}</td>
          <td>${escapeHtml(detail.nombre)}</td>
          <td>${escapeHtml(detail.correo)}</td>
          <td>${escapeHtml(ACTION_LABELS[detail.accion])}${detail.error ? `<br><small>${escapeHtml(detail.error)}</small>` : ""}</td>
        </tr>`,
      )
      .join("");

    const intro = report.dryRun
      ? "<p><strong>Ejecución en modo simulación (dryRun): no se modificó ningún registro.</strong></p>"
      : "";
    const reason = result.reason ? `<p><strong>Motivo:</strong> ${escapeHtml(result.reason)}</p>` : "";

    return `
      <div style="font-family:Segoe UI,Arial,sans-serif;font-size:14px;color:#222">
        <p>La sincronización con la lista YOU encontró empleados que ya no aparecen en la lista.</p>
        ${intro}
        ${reason}
        <ul>
          <li>Registros en YOU: ${result.sharePointRecords}</li>
          <li>Empleados activos con el rol: ${result.activeUsersWithRole}</li>
          <li>No encontrados en YOU: ${result.missing}</li>
          <li>Usuarios inactivados: ${result.disabled}</li>
          <li>Solo rol inactivado: ${result.roleDisabled}</li>
          <li>Errores: ${result.errors}</li>
        </ul>
        <table cellpadding="6" cellspacing="0" border="1" style="border-collapse:collapse;border-color:#ccc">
          <thead style="background:#f2f2f2">
            <tr><th>Cédula</th><th>Nombre</th><th>Correo</th><th>Acción</th></tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>`;
  }
}
