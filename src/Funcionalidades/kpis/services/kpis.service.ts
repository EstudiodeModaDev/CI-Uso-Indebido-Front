import * as XLSX from 'xlsx'
import { api } from '../../../services/api.service'
import type { InvoiceCheckSource, InvoiceNotFound, KpisRango, OtpKpis } from '../../../models/kpis'
import { formatFechaHistorial } from '../../code/utils/otp.utils'

// Rango máximo que acepta GET /otp/kpis (el backend responde 400 OTP_KPIS_INVALID_RANGE si se supera)
export const KPIS_MAX_RANGE_DAYS = 366

// Indicadores del tablero de KPIs para el rango [from, to] (fechas AAAA-MM-DD, inclusive).
// Errores del backend: 400 OTP_KPIS_INVALID_RANGE (from > to o rango > 366 días) y
// 500 OTP_KPIS_LOOKUP_FAILED. api.service los lanza como Error con el mensaje del backend.
export function obtenerKpisRequest({ from, to }: KpisRango): Promise<OtpKpis> {
  const params = new URLSearchParams({ from, to })
  return api.get<OtpKpis>(`/otp/kpis?${params.toString()}`)
}

const ORIGEN_LABEL: Record<InvoiceCheckSource, string> = {
  SINCRONIZACION: 'Sincronización',
  CONSULTA: 'Consulta',
}

export function origenValidacionLabel(source: InvoiceCheckSource) {
  return ORIGEN_LABEL[source] ?? source
}

// Mismo patrón que exportHistorialAdminToExcel (otp.service)
export function exportFacturasNoEncontradasToExcel(rows: InvoiceNotFound[]): void {
  const worksheet = XLSX.utils.json_to_sheet(
    rows.map((row) => ({
      '# Factura': row.invoiceNumber,
      Cedula: row.document,
      Nombre: row.personName ?? '',
      Tienda: row.storeName ?? '',
      Valor: row.purchaseValue ?? '',
      'Redimido el': formatFechaHistorial(row.redeemedAt),
      'Primera validacion': formatFechaHistorial(row.firstCheckedAt),
      'Ultima validacion': formatFechaHistorial(row.lastCheckedAt),
      Intentos: row.attempts,
      Origen: origenValidacionLabel(row.lastSource),
    })),
  )

  const workbook = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Facturas no encontradas')

  const fecha = new Date().toISOString().slice(0, 10)
  XLSX.writeFile(workbook, `facturas-no-encontradas-${fecha}.xlsx`)
}
