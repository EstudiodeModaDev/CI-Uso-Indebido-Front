// Contrato de GET /otp/kpis?from=AAAA-MM-DD&to=AAAA-MM-DD (tablero de KPIs de control interno).
// Debe coincidir exactamente con lo que devuelve el backend.

// Causa por la que un código OTP dejó de estar vigente
export type OtpClosureReason =
  | 'REDIMIDO'
  | 'ANULADO_NUEVO_CODIGO'
  | 'EXPIRADO_TIEMPO'
  | 'BLOQUEADO_INTENTOS'

export interface StoreUsage {
  storeId: number
  storeName: string
  city: string | null
  generated: number
  redeemed: number
  sales: number
}

export interface StoreSinUso {
  storeId: number
  storeName: string
  city: string | null
}

// Tienda que anula: la que generó el código de reemplazo (o, sin reemplazo registrado,
// la que generó el código anulado)
export interface StoreAnnulment {
  storeId: number
  storeName: string
  city: string | null
  annulled: number
  // De esas anulaciones, las de vida menor a annulmentTiming.thresholdSeconds
  immediate: number
  generated: number
  // annulled / generated, 0–1
  annulmentRate: number
}

export interface PersonUsage {
  personId: string
  document: string | null
  fullName: string
  generated: number
  redeemed: number
  annulled: number
  // Tiendas distintas donde se le generaron códigos
  storesCount: number
}

// Origen de la última validación de la factura contra el ERP
export type InvoiceCheckSource = 'SINCRONIZACION' | 'CONSULTA'

// Factura de un código redimido que el ERP todavía no encuentra
export interface InvoiceNotFound {
  invoiceNumber: string
  document: string
  personName: string | null
  storeName: string | null
  purchaseValue: number | null
  redeemedAt: string | null
  firstCheckedAt: string
  // Última fecha de validación contra el ERP
  lastCheckedAt: string
  attempts: number
  lastSource: InvoiceCheckSource
}

export interface OtpKpis {
  range: { from: string; to: string }
  totals: {
    generated: number
    redeemed: number
    totalSales: number
    averageTicket: number
    // Proporción redimidos / generados, 0–1
    redemptionRate: number
    avgMinutesToRedeem: number
    misuseReports: number
  }
  statusBreakdown: {
    redeemed: number
    blocked: number
    pending: number
    expired: number
    annulled: number
  }
  closureReasons: Array<{ reason: OtpClosureReason; count: number }>
  // Anulados por generación de un código nuevo, según cuánto vivió el código anulado
  annulmentTiming: {
    thresholdSeconds: number
    immediate: number
    withinValidity: number
    unknown: number
  }
  stores: {
    top: StoreUsage[]
    bottom: StoreUsage[]
    neverUsed: StoreSinUso[]
    activeStores: number
    storesWithUsage: number
    // Top 5 tiendas que más anulan. Opcional al leer: puede no venir si el backend aún no lo despliega
    topAnnulling?: StoreAnnulment[]
  }
  // Top 10 personas a las que más códigos se les generan. Opcional al leer (ver topAnnulling)
  persons?: {
    top?: PersonUsage[]
  }
  // Estado actual (NO depende del rango). items: ordenados por lastCheckedAt desc, máx. 200.
  // Opcional al leer: puede no venir si el backend aún no lo despliega
  invoicesNotFound?: {
    total: number
    items: InvoiceNotFound[]
  }
  daily: Array<{ date: string; generated: number; redeemed: number; sales: number }>
}

export interface KpisRango {
  from: string
  to: string
}
