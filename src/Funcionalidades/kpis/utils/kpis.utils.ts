import { formatFechaHistorial } from '../../code/utils/otp.utils'
import type { InvoiceFound, OtpClosureReason, OtpKpis, PersonUsage } from '../../../models/kpis'

// Un backend anterior manda totals_erp sin todos los campos: se trata como no disponible
export function erpCompleto(erp: OtpKpis['totals_erp']): erp is NonNullable<OtpKpis['totals_erp']> {
  return (
    !!erp &&
    [erp.totalSales, erp.averageTicket, erp.founded_invoices, erp.redeemedWithInvoice, erp.dbSalesFound].every(
      (valor) => typeof valor === 'number' && Number.isFinite(valor),
    )
  )
}

export function formatNumero(value: number) {
  return value.toLocaleString('es-CO')
}

export function formatPorcentaje(parte: number, total: number) {
  const proporcion = total > 0 ? parte / total : 0
  return formatProporcion(proporcion)
}

export function formatProporcion(proporcion: number) {
  return proporcion.toLocaleString('es-CO', { style: 'percent', maximumFractionDigits: 1 })
}

// Las fechas del contrato llegan como AAAA-MM-DD; se leen como fecha local para no
// correr un día por la zona horaria.
export function formatFechaCorta(isoDate: string) {
  return formatFechaHistorial(`${isoDate}T00:00:00`)
}

export function formatDiaEje(isoDate: string) {
  return new Date(`${isoDate}T00:00:00`).toLocaleDateString('es-CO', {
    day: 'numeric',
    month: 'short',
  })
}

export function formatMinutos(minutos: number) {
  return `${minutos.toLocaleString('es-CO', { maximumFractionDigits: 1 })} min`
}

// "60 segundos", "2 minutos"
export function formatUmbral(segundos: number) {
  if (segundos < 120) return `${segundos} segundos`
  const minutos = Math.round(segundos / 60)
  return `${minutos} minutos`
}

// ---------------------------------------------------------------------------
// Reglas compartidas por el tablero y la exportación a Excel (una sola definición)
// ---------------------------------------------------------------------------

export const CLOSURE_LABEL: Record<OtpClosureReason, string> = {
  REDIMIDO: 'Redimido',
  ANULADO_NUEVO_CODIGO: 'Anulado por nuevo código',
  EXPIRADO_TIEMPO: 'Expirado por tiempo',
  BLOQUEADO_INTENTOS: 'Bloqueado por intentos',
}

// Señales de posible uso indebido: criterios de lectura, no una regla de negocio del backend
export const MIN_ANULADOS_SENAL = 3
export const MIN_PROPORCION_ANULADOS_SENAL = 0.3
export const MIN_TIENDAS_SENAL = 3

export function muchosAnulados(persona: PersonUsage) {
  return (
    persona.annulled >= MIN_ANULADOS_SENAL &&
    persona.generated > 0 &&
    persona.annulled / persona.generated >= MIN_PROPORCION_ANULADOS_SENAL
  )
}

export function muchasTiendas(persona: PersonUsage) {
  return persona.storesCount >= MIN_TIENDAS_SENAL
}

// Valor de la factura en el ERP: bruto menos descuento (null si no trae bruto)
export function valorErp(factura: InvoiceFound) {
  return factura.grossValue == null ? null : factura.grossValue - (factura.discountValue ?? 0)
}

// ERP − BD; null si falta alguno de los dos
export function diferenciaFactura(factura: InvoiceFound) {
  const erp = valorErp(factura)
  return erp == null || factura.dbValue == null ? null : erp - factura.dbValue
}

// formatCop muestra pesos enteros: menos de $1 no cuenta como diferencia
export function hayDiferencia(valor: number | null) {
  return valor != null && Math.abs(valor) >= 1
}
