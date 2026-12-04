import * as XLSX from 'xlsx'
import { api } from '../../../services/api.service'
import type { InvoiceCheckSource, KpisRango, OtpKpis } from '../../../models/kpis'
import {
  CLOSURE_LABEL,
  diferenciaFactura,
  erpCompleto,
  formatUmbral,
  hayDiferencia,
  muchasTiendas,
  muchosAnulados,
} from '../utils/kpis.utils'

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

// Estado efectivo de los códigos, en el mismo orden que la dona del tablero
const ESTADOS: Array<{
  clave: keyof OtpKpis['statusBreakdown']
  etiqueta: string
}> = [
  { clave: 'redeemed', etiqueta: 'Redimidos' },
  { clave: 'expired', etiqueta: 'Expirados' },
  { clave: 'pending', etiqueta: 'Pendientes' },
  { clave: 'blocked', etiqueta: 'Bloqueados' },
  { clave: 'annulled', etiqueta: 'Anulados' },
]

// Porcentaje con un decimal, como número para poder operar en Excel
function porcentaje(parte: number, total: number) {
  return total > 0 ? Math.round((parte / total) * 1000) / 10 : 0
}

type Fila = Record<string, string | number | Date | null>

// Fecha real (no texto) para que Excel la ordene y filtre como fecha; vacía si no hay dato
function fecha(valor: string | null | undefined) {
  return valor ? new Date(valor) : null
}

function agregarHoja(libro: XLSX.WorkBook, nombre: string, encabezados: string[], filas: Fila[]) {
  // Se pasan los encabezados para que una hoja sin filas los tenga igual
  const hoja = XLSX.utils.json_to_sheet(filas, {
    header: encabezados,
    dateNF: 'yyyy-mm-dd hh:mm',
  })
  XLSX.utils.book_append_sheet(libro, hoja, nombre)
}

// Mismo patrón que exportHistorialAdminToExcel (otp.service): un libro con una hoja por
// bloque del tablero, con todas las filas que llegaron del backend. Montos y cantidades
// van como números (no como texto formateado) para poder sumar y filtrar.
export function exportTableroToExcel(data: OtpKpis): void {
  const libro = XLSX.utils.book_new()
  const { totals, stores } = data
  const erp = erpCompleto(data.totals_erp) ? data.totals_erp : undefined
  const personas = data.persons?.top ?? []
  const personasConSenal = data.persons?.top
    ? personas.filter((p) => muchosAnulados(p) || muchasTiendas(p)).length
    : null
  const facturasErp = data.invoicesFound?.items ?? []

  const resumen: Fila[] = [
    { Indicador: 'Desde', Valor: data.range.from },
    { Indicador: 'Hasta', Valor: data.range.to },
    { Indicador: 'Venta con código (COP)', Valor: totals.totalSales },
    { Indicador: 'Códigos generados', Valor: totals.generated },
    { Indicador: 'Códigos redimidos', Valor: totals.redeemed },
    {
      Indicador: 'Tasa de redención (%)',
      Valor: Math.round(totals.redemptionRate * 1000) / 10,
    },
    { Indicador: 'Ticket promedio (COP)', Valor: totals.averageTicket },
    {
      Indicador: 'Tiempo promedio a redención (min)',
      Valor: totals.avgMinutesToRedeem,
    },
    { Indicador: 'Reportes de uso indebido', Valor: totals.misuseReports },
    { Indicador: 'Tiendas activas', Valor: stores.activeStores },
    { Indicador: 'Tiendas con uso en el rango', Valor: stores.storesWithUsage },
    {
      Indicador: 'Cobertura de tiendas (%)',
      Valor: porcentaje(stores.storesWithUsage, stores.activeStores),
    },
    {
      Indicador: 'Personas con códigos generados',
      Valor: data.persons?.top?.length ?? null,
    },
    { Indicador: 'Personas con alguna señal', Valor: personasConSenal },
    {
      Indicador: 'Facturas no encontradas en el ERP (estado actual)',
      Valor: data.invoicesNotFound?.total ?? null,
    },
    {
      Indicador: 'Facturas en el ERP (estado actual)',
      Valor: data.invoicesFound?.total ?? null,
    },
    {
      Indicador: 'Facturas en el ERP con diferencia frente a la BD',
      Valor: facturasErp.filter((f) => hayDiferencia(diferenciaFactura(f))).length,
    },
    {
      Indicador: 'Facturas en el ERP sin código redimido en la BD',
      Valor: facturasErp.filter((f) => f.dbValue == null).length,
    },
  ]
  if (erp) {
    resumen.push(
      {
        Indicador: 'Redimidos con número de factura',
        Valor: erp.redeemedWithInvoice,
      },
      {
        Indicador: 'De esos, con factura en el ERP',
        Valor: erp.founded_invoices,
      },
      {
        Indicador: 'Cobertura de facturas en el ERP (%)',
        Valor: porcentaje(erp.founded_invoices, erp.redeemedWithInvoice),
      },
      {
        Indicador: 'Redimidos sin número de factura',
        Valor: Math.max(totals.redeemed - erp.redeemedWithInvoice, 0),
      },
      {
        Indicador: 'Venta según la BD en esas facturas (COP)',
        Valor: erp.dbSalesFound,
      },
      {
        Indicador: 'Venta neta según el ERP en esas facturas (COP)',
        Valor: erp.totalSales,
      },
      {
        Indicador: 'Diferencia ERP − BD (COP)',
        Valor: erp.totalSales - erp.dbSalesFound,
      },
      { Indicador: 'Ticket promedio ERP (COP)', Valor: erp.averageTicket },
    )
  }
  agregarHoja(libro, 'Resumen', ['Indicador', 'Valor'], resumen)

  const totalEstados = ESTADOS.reduce((acc, estado) => acc + data.statusBreakdown[estado.clave], 0)
  agregarHoja(
    libro,
    'Estado de los códigos',
    ['Estado', 'Cantidad', '%'],
    ESTADOS.map((estado) => ({
      Estado: estado.etiqueta,
      Cantidad: data.statusBreakdown[estado.clave],
      '%': porcentaje(data.statusBreakdown[estado.clave], totalEstados),
    })),
  )

  const totalCerrados = data.closureReasons.reduce((acc, item) => acc + item.count, 0)
  const { immediate, withinValidity, unknown, thresholdSeconds } = data.annulmentTiming
  const filaCierre = (causa: string, cantidad: number): Fila => ({
    Causa: causa,
    Cantidad: cantidad,
    '% de los cerrados': porcentaje(cantidad, totalCerrados),
  })
  agregarHoja(
    libro,
    'Cierre de códigos',
    ['Causa', 'Cantidad', '% de los cerrados'],
    [
      ...data.closureReasons.map((item) => filaCierre(CLOSURE_LABEL[item.reason] ?? item.reason, item.count)),
      filaCierre(`Anulados por generación inmediata (antes de ${formatUmbral(thresholdSeconds)})`, immediate),
      filaCierre(`Anulados dentro de su vigencia (después de ${formatUmbral(thresholdSeconds)})`, withinValidity),
      ...(unknown > 0 ? [filaCierre('Anulados sin dato de tiempo', unknown)] : []),
    ],
  )

  agregarHoja(
    libro,
    'Diario',
    ['Fecha', 'Generados', 'Redimidos', 'Ventas (COP)'],
    data.daily.map((dia) => ({
      Fecha: dia.date,
      Generados: dia.generated,
      Redimidos: dia.redeemed,
      'Ventas (COP)': dia.sales,
    })),
  )

  agregarHoja(
    libro,
    'Tiendas',
    ['Tienda', 'Ciudad', 'Generados', 'Redimidos', 'Ventas (COP)'],
    stores.top.map((tienda) => ({
      Tienda: tienda.storeName,
      Ciudad: tienda.city ?? '',
      Generados: tienda.generated,
      Redimidos: tienda.redeemed,
      'Ventas (COP)': tienda.sales,
    })),
  )

  agregarHoja(
    libro,
    'Tiendas que anulan',
    ['Tienda', 'Ciudad', 'Anulados', 'Inmediatos', 'Generados', '% anulación'],
    (stores.topAnnulling ?? []).map((tienda) => ({
      Tienda: tienda.storeName,
      Ciudad: tienda.city ?? '',
      Anulados: tienda.annulled,
      Inmediatos: tienda.immediate,
      Generados: tienda.generated,
      '% anulación': Math.round(tienda.annulmentRate * 1000) / 10,
    })),
  )

  agregarHoja(
    libro,
    'Tiendas sin uso',
    ['Tienda', 'Ciudad'],
    stores.neverUsed.map((tienda) => ({
      Tienda: tienda.storeName,
      Ciudad: tienda.city ?? '',
    })),
  )

  agregarHoja(
    libro,
    'Personas',
    ['Nombre', 'Cedula', 'Generados', 'Redimidos', 'Anulados', 'Tiendas', 'Senales'],
    personas.map((persona) => ({
      Nombre: persona.fullName,
      Cedula: persona.document ?? '',
      Generados: persona.generated,
      Redimidos: persona.redeemed,
      Anulados: persona.annulled,
      Tiendas: persona.storesCount,
      Senales: [muchosAnulados(persona) ? 'Muchos anulados' : '', muchasTiendas(persona) ? 'Varias tiendas' : '']
        .filter(Boolean)
        .join(', '),
    })),
  )

  agregarHoja(
    libro,
    'Facturas no encontradas',
    [
      '# Factura',
      'Cedula',
      'Nombre',
      'Tienda',
      'Valor (COP)',
      'Redimido el',
      'Primera validacion',
      'Ultima validacion',
      'Intentos',
      'Origen',
    ],
    (data.invoicesNotFound?.items ?? []).map((factura) => ({
      '# Factura': factura.invoiceNumber,
      Cedula: factura.document,
      Nombre: factura.personName ?? '',
      Tienda: factura.storeName ?? '',
      'Valor (COP)': factura.purchaseValue ?? null,
      'Redimido el': fecha(factura.redeemedAt),
      'Primera validacion': fecha(factura.firstCheckedAt),
      'Ultima validacion': fecha(factura.lastCheckedAt),
      Intentos: factura.attempts,
      Origen: origenValidacionLabel(factura.lastSource),
    })),
  )
  XLSX.writeFile(libro, `tablero-kpis-${data.range.from}_a_${data.range.to}.xlsx`)
}

export function forzarActualizacionFacturas() {
  // Se fuerza la actualización de los KPIs en el backend, para que la próxima vez que se consulte
  // el tablero se obtenga un resultado actualizado. No devuelve nada, el backend responde 204.
  return api.post('/synchronization/invoices')
}
