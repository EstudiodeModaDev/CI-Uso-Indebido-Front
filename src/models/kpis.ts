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

// Factura que el ERP sí tiene (Invoices_Copy), con el valor que registró la BD al redimir
export interface InvoiceFound {
  invoiceNumber: string
  storeCode: string | null
  storeName: string | null
  invoiceDate: string | null
  status: string | null
  document: string | null
  buyerName: string | null
  sellerName: string | null
  cashier: string | null
  grossValue: number | null
  discountValue: number | null
  // ValorNeto: valor ERP de los KPI. Opcional al leer: un backend anterior no lo envía
  netValue?: number | null
  itemsSold: string | null
  // valor_compra del código REDIMIDO con ese número de factura y esa cédula (null si no hay)
  dbValue: number | null
  redeemedAt: string | null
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
  // ERP frente a la BD sobre los mismos códigos: redimidos generados en el rango con número
  // de factura. Opcional al leer: puede no venir si el backend aún no lo despliega
  totals_erp?: {
    // ERP: suma de ValorNeto de las facturas encontradas que lo traen
    totalSales: number
    averageTicket: number
    // Redimidos cuya factura está en el ERP
    founded_invoices: number
    // Redimidos con número de factura
    redeemedWithInvoice: number
    // BD: valor registrado al redimir, en esas mismas facturas encontradas
    dbSalesFound: number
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
    // Todas las tiendas con uso en el rango, de más a menos uso (el tablero ordena "menos uso" en el cliente)
    top: StoreUsage[]
    // 5 con menos uso; se conserva por compatibilidad, el tablero ya no lo usa
    bottom: StoreUsage[]
    neverUsed: StoreSinUso[]
    activeStores: number
    storesWithUsage: number
    // Todas las tiendas con anulaciones, de la que más anula a la que menos. Opcional al leer: puede no venir si el backend aún no lo despliega
    topAnnulling?: StoreAnnulment[]
  }
  // Todas las personas con códigos generados en el rango, de más a menos. Opcional al leer (ver topAnnulling)
  persons?: {
    top?: PersonUsage[]
  }
  // Estado actual (NO depende del rango). items: ordenados por lastCheckedAt desc, todos.
  // Opcional al leer: puede no venir si el backend aún no lo despliega
  invoicesNotFound?: {
    total: number
    items: InvoiceNotFound[]
  }
  // Todas las facturas del ERP (NO depende del rango), por invoiceDate desc.
  // Opcional al leer (ver invoicesNotFound)
  invoicesFound?: {
    total: number
    items: InvoiceFound[]
  }
  daily: Array<{ date: string; generated: number; redeemed: number; sales: number }>
}

export interface KpisRango {
  from: string
  to: string
}
