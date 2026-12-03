import { useState } from 'react'
import type { KeyboardEvent, ReactNode } from 'react'
import { formatCop, formatFechaHistorial } from '../../Funcionalidades/code/utils/otp.utils'
import { origenValidacionLabel } from '../../Funcionalidades/kpis/services/kpis.service'
import {
  CLOSURE_LABEL,
  MIN_ANULADOS_SENAL,
  MIN_PROPORCION_ANULADOS_SENAL,
  MIN_TIENDAS_SENAL,
  diferenciaFactura,
  erpCompleto,
  formatNumero,
  formatPorcentaje,
  formatProporcion,
  formatUmbral,
  hayDiferencia,
  muchasTiendas,
  muchosAnulados,
  valorErp,
} from '../../Funcionalidades/kpis/utils/kpis.utils'
import type { OtpClosureReason, OtpKpis, PersonUsage, StoreAnnulment, StoreUsage } from '../../models/kpis'

// Secciones del tablero de KPIs (TableroKpis). Las tablas usan la clase
// kpis__table--stacked: en móvil cada fila se apila (celda principal arriba y el resto
// con su etiqueta, tomada de data-label) para no necesitar scroll horizontal.
// Todas las tablas reciben la lista completa del backend y se paginan aquí.

const SIN_DATO = '—'
const PAGE_SIZE = 20

// ---------------------------------------------------------------------------
// Piezas comunes de las tablas: paginación y selector de vistas
// ---------------------------------------------------------------------------

function usePaginado<T>(items: T[]) {
  const [page, setPage] = useState(1)
  const totalPages = Math.max(Math.ceil(items.length / PAGE_SIZE), 1)
  // Si la lista se acorta (otro rango), la página se ajusta sola
  const paginaActual = Math.min(page, totalPages)
  const visibles = items.slice((paginaActual - 1) * PAGE_SIZE, paginaActual * PAGE_SIZE)
  return { visibles, paginaActual, totalPages, setPage }
}

function Paginacion({
  paginaActual,
  totalPages,
  total,
  unidad,
  onChange,
}: {
  paginaActual: number
  totalPages: number
  total: number
  unidad: string
  onChange: (pagina: number) => void
}) {
  // Con una sola página no hay nada que navegar
  if (totalPages <= 1) return null

  return (
    <div className="kpis__pagination">
      <span>
        Página {paginaActual} de {totalPages} — {formatNumero(total)} {unidad}
      </span>
      <div className="kpis__pagination-actions">
        <button type="button" onClick={() => onChange(paginaActual - 1)} disabled={paginaActual <= 1}>
          Anterior
        </button>
        <button type="button" onClick={() => onChange(paginaActual + 1)} disabled={paginaActual >= totalPages}>
          Siguiente
        </button>
      </div>
    </div>
  )
}

interface OpcionSelector<K extends string> {
  clave: K
  etiqueta: string
  conteo?: number
}

// Pestañas (patrón ARIA de tabs): flechas, Inicio y Fin; un solo panel que cambia de contenido
function Selector<K extends string>({
  id,
  etiqueta,
  opciones,
  valor,
  onChange,
  children,
}: {
  id: string
  etiqueta: string
  opciones: OpcionSelector<K>[]
  valor: K
  onChange: (clave: K) => void
  children: ReactNode
}) {
  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const actual = opciones.findIndex((opcion) => opcion.clave === valor)
    const total = opciones.length
    const destino: Record<string, number> = {
      ArrowRight: (actual + 1) % total,
      ArrowLeft: (actual - 1 + total) % total,
      Home: 0,
      End: total - 1,
    }
    if (!(event.key in destino)) return
    event.preventDefault()
    const siguiente = opciones[destino[event.key]].clave
    onChange(siguiente)
    document.getElementById(`${id}-tab-${siguiente}`)?.focus()
  }

  return (
    <>
      <div className="kpis__segmented" role="tablist" aria-label={etiqueta}>
        {opciones.map((opcion) => (
          <button
            key={opcion.clave}
            type="button"
            role="tab"
            id={`${id}-tab-${opcion.clave}`}
            aria-selected={valor === opcion.clave}
            aria-controls={`${id}-panel`}
            tabIndex={valor === opcion.clave ? 0 : -1}
            className="kpis__segmented-option"
            onClick={() => onChange(opcion.clave)}
            onKeyDown={handleKeyDown}
          >
            {opcion.etiqueta}
            {opcion.conteo !== undefined && (
              <>
                {' '}
                <span className="kpis__segmented-count">{formatNumero(opcion.conteo)}</span>
              </>
            )}
          </button>
        ))}
      </div>

      <div
        id={`${id}-panel`}
        className="kpis__tabpanel"
        role="tabpanel"
        tabIndex={0}
        aria-labelledby={`${id}-tab-${valor}`}
      >
        {children}
      </div>
    </>
  )
}

// ---------------------------------------------------------------------------
// ¿Por qué se cierran los códigos?
// ---------------------------------------------------------------------------

const CLOSURE_COLOR: Record<OtpClosureReason, string> = {
  REDIMIDO: 'var(--kpis-color-redimido)',
  ANULADO_NUEVO_CODIGO: 'var(--kpis-color-anulado)',
  EXPIRADO_TIEMPO: 'var(--kpis-color-expirado)',
  BLOQUEADO_INTENTOS: 'var(--kpis-color-bloqueado)',
}

const CLOSURE_ORDER: OtpClosureReason[] = ['REDIMIDO', 'ANULADO_NUEVO_CODIGO', 'EXPIRADO_TIEMPO', 'BLOQUEADO_INTENTOS']

export function CierreCodigos({ data }: { data: OtpKpis }) {
  const conteo = (reason: OtpClosureReason) => data.closureReasons.find((item) => item.reason === reason)?.count ?? 0

  const totalCerrados = CLOSURE_ORDER.reduce((acc, reason) => acc + conteo(reason), 0)
  const maximo = Math.max(...CLOSURE_ORDER.map(conteo), 1)
  const { immediate, withinValidity, unknown, thresholdSeconds } = data.annulmentTiming
  const umbral = formatUmbral(thresholdSeconds)

  if (totalCerrados === 0) {
    return <p className="kpis__empty">No hay códigos cerrados en este rango.</p>
  }

  return (
    <>
      <p className="kpis__note">
        {formatNumero(totalCerrados)} códigos cerrados en el rango, por causa. El porcentaje es sobre los cerrados.
      </p>

      <ul className="kpis__reasons">
        {CLOSURE_ORDER.map((reason) => {
          const valor = conteo(reason)
          return (
            <li key={reason} className="kpis__reason">
              <div className="kpis__reason-head">
                <span className="kpis__reason-label">
                  <span className="kpis__swatch" style={{ background: CLOSURE_COLOR[reason] }} aria-hidden="true" />
                  {CLOSURE_LABEL[reason]}
                </span>
                <span className="kpis__reason-value">
                  {formatNumero(valor)}
                  <span className="kpis__reason-share">{formatPorcentaje(valor, totalCerrados)}</span>
                </span>
              </div>
              <div className="kpis__bar-track" aria-hidden="true">
                <span
                  className="kpis__bar-fill"
                  style={{
                    width: `${(valor / maximo) * 100}%`,
                    background: CLOSURE_COLOR[reason],
                  }}
                />
              </div>
            </li>
          )
        })}
      </ul>

      <h3>¿Cuándo se anulan?</h3>
      <ul className="kpis__compare">
        <li className="kpis__compare-item kpis__compare-item--highlight">
          <span className="kpis__compare-label">Anulados por generación inmediata</span>
          <span className="kpis__compare-value">{formatNumero(immediate)}</span>
          <span className="kpis__compare-detail">
            Se generó otro código antes de {umbral} · {formatPorcentaje(immediate, totalCerrados)} de los cerrados
          </span>
        </li>
        <li className="kpis__compare-item">
          <span className="kpis__compare-label">Anulados dentro de su vigencia</span>
          <span className="kpis__compare-value">{formatNumero(withinValidity)}</span>
          <span className="kpis__compare-detail">
            Se generó otro código después de {umbral} · {formatPorcentaje(withinValidity, totalCerrados)} de los
            cerrados
          </span>
        </li>
        {unknown > 0 && (
          <li className="kpis__compare-item">
            <span className="kpis__compare-label">Anulados sin dato de tiempo</span>
            <span className="kpis__compare-value">{formatNumero(unknown)}</span>
            <span className="kpis__compare-detail">
              Sin fecha de cierre registrada · {formatPorcentaje(unknown, totalCerrados)} de los cerrados
            </span>
          </li>
        )}
      </ul>
    </>
  )
}

// ---------------------------------------------------------------------------
// Tiendas que anulan
// ---------------------------------------------------------------------------

export function TiendasQueAnulan({
  tiendas,
  thresholdSeconds,
}: {
  tiendas: StoreAnnulment[] | undefined
  thresholdSeconds: number
}) {
  const { visibles, paginaActual, totalPages, setPage } = usePaginado(tiendas ?? [])

  return (
    <div className="kpis__block">
      <h3>Tiendas que anulan códigos</h3>
      <p className="kpis__note">
        Todas las tiendas con anulaciones en el rango, de la que más anula a la que menos. Se cuenta la tienda que
        generó el código de reemplazo. Inmediatos: anulados en menos de {formatUmbral(thresholdSeconds)}.
      </p>
      {!tiendas || tiendas.length === 0 ? (
        <p className="kpis__empty">
          {tiendas ? 'Ninguna tienda anuló códigos en este rango.' : 'Esta información aún no está disponible.'}
        </p>
      ) : (
        <>
          <div className="kpis__table-wrapper">
            <table className="kpis__table kpis__table--stacked">
              <thead>
                <tr>
                  <th>Tienda</th>
                  <th className="kpis__num">Anulados</th>
                  <th className="kpis__num">Inmediatos</th>
                  <th className="kpis__num">Generados</th>
                  <th className="kpis__num">% anulación</th>
                </tr>
              </thead>
              <tbody>
                {visibles.map((tienda) => (
                  <tr key={tienda.storeId}>
                    <td className="kpis__cell-main">
                      <span className="kpis__cell-title">{tienda.storeName}</span>
                      <span className="kpis__cell-sub">{tienda.city ?? SIN_DATO}</span>
                    </td>
                    <td className="kpis__num" data-label="Anulados">
                      {formatNumero(tienda.annulled)}
                    </td>
                    <td className="kpis__num" data-label="Inmediatos">
                      {formatNumero(tienda.immediate)}
                    </td>
                    <td className="kpis__num" data-label="Generados">
                      {formatNumero(tienda.generated)}
                    </td>
                    <td className="kpis__num" data-label="% anulación">
                      {formatProporcion(tienda.annulmentRate)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Paginacion
            paginaActual={paginaActual}
            totalPages={totalPages}
            total={tiendas.length}
            unidad="tienda(s)"
            onChange={setPage}
          />
        </>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Uso por tienda: todas, ordenadas por más o por menos uso
// ---------------------------------------------------------------------------

type OrdenTiendas = 'mas' | 'menos'

// "Menos uso" conserva el criterio anterior del backend: solo tiendas con al menos un
// código generado (una tienda que solo redimió no cuenta como de poco uso)
function ordenarTiendas(tiendas: StoreUsage[], orden: OrdenTiendas) {
  if (orden === 'mas') return tiendas
  return tiendas
    .filter((tienda) => tienda.generated >= 1)
    .sort((a, b) => a.generated - b.generated || a.sales - b.sales || a.storeName.localeCompare(b.storeName))
}

export function TiendasUso({ tiendas }: { tiendas: StoreUsage[] }) {
  const [orden, setOrden] = useState<OrdenTiendas>('mas')
  const lista = ordenarTiendas([...tiendas], orden)
  const { visibles, paginaActual, totalPages, setPage } = usePaginado(lista)

  const cambiarOrden = (nuevo: OrdenTiendas) => {
    setOrden(nuevo)
    setPage(1)
  }

  return (
    <div className="kpis__block">
      <h3>Uso por tienda</h3>
      {tiendas.length === 0 ? (
        <p className="kpis__empty">Ninguna tienda generó códigos en este rango.</p>
      ) : (
        <Selector
          id="kpis-tiendas"
          etiqueta="Orden de las tiendas"
          opciones={[
            { clave: 'mas', etiqueta: 'Más uso' },
            { clave: 'menos', etiqueta: 'Menos uso' },
          ]}
          valor={orden}
          onChange={cambiarOrden}
        >
          {lista.length === 0 ? (
            <p className="kpis__empty">Ninguna tienda generó códigos en este rango.</p>
          ) : (
            <>
              <div className="kpis__table-wrapper">
                <table className="kpis__table kpis__table--stacked">
                  <thead>
                    <tr>
                      <th>Tienda</th>
                      <th className="kpis__num">Generados</th>
                      <th className="kpis__num">Redimidos</th>
                      <th className="kpis__num">Ventas</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibles.map((tienda) => (
                      <tr key={tienda.storeId}>
                        <td className="kpis__cell-main">
                          <span className="kpis__cell-title">{tienda.storeName}</span>
                          <span className="kpis__cell-sub">{tienda.city ?? SIN_DATO}</span>
                        </td>
                        <td className="kpis__num" data-label="Generados">
                          {formatNumero(tienda.generated)}
                        </td>
                        <td className="kpis__num" data-label="Redimidos">
                          {formatNumero(tienda.redeemed)}
                        </td>
                        <td className="kpis__num" data-label="Ventas">
                          {formatCop(tienda.sales)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Paginacion
                paginaActual={paginaActual}
                totalPages={totalPages}
                total={lista.length}
                unidad="tienda(s)"
                onChange={setPage}
              />
            </>
          )}
        </Selector>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Personas con códigos generados
// ---------------------------------------------------------------------------

export function Personas({ personas }: { personas: PersonUsage[] | undefined }) {
  const { visibles, paginaActual, totalPages, setPage } = usePaginado(personas ?? [])

  if (!personas || personas.length === 0) {
    return (
      <p className="kpis__empty">
        {personas ? 'No se generaron códigos a personas en este rango.' : 'Esta información aún no está disponible.'}
      </p>
    )
  }

  const conSenal = personas.filter((p) => muchosAnulados(p) || muchasTiendas(p)).length

  return (
    <>
      <p className="kpis__note">
        Todas las personas a las que se les generaron códigos en el rango, de más a menos códigos. Se marca{' '}
        <strong>Muchos anulados</strong> con {MIN_ANULADOS_SENAL} o más anulados que sean al menos el{' '}
        {formatProporcion(MIN_PROPORCION_ANULADOS_SENAL)} de sus códigos, y <strong>Varias tiendas</strong> con códigos
        en {MIN_TIENDAS_SENAL} o más tiendas distintas.{' '}
        {conSenal > 0
          ? `${formatNumero(conSenal)} de ${formatNumero(personas.length)} con alguna señal.`
          : 'Ninguna presenta señales.'}
      </p>
      <div className="kpis__table-wrapper">
        <table className="kpis__table kpis__table--stacked">
          <thead>
            <tr>
              <th>Persona</th>
              <th className="kpis__num">Generados</th>
              <th className="kpis__num">Redimidos</th>
              <th className="kpis__num">Anulados</th>
              <th className="kpis__num">Tiendas</th>
              <th>Señales</th>
            </tr>
          </thead>
          <tbody>
            {visibles.map((persona) => {
              const senalAnulados = muchosAnulados(persona)
              const senalTiendas = muchasTiendas(persona)
              return (
                <tr key={persona.personId}>
                  <td className="kpis__cell-main">
                    <span className="kpis__cell-title">{persona.fullName || SIN_DATO}</span>
                    <span className="kpis__cell-sub">{persona.document || SIN_DATO}</span>
                  </td>
                  <td className="kpis__num" data-label="Generados">
                    {formatNumero(persona.generated)}
                  </td>
                  <td className="kpis__num" data-label="Redimidos">
                    {formatNumero(persona.redeemed)}
                  </td>
                  <td className={`kpis__num${senalAnulados ? ' kpis__num--flag' : ''}`} data-label="Anulados">
                    {formatNumero(persona.annulled)}
                  </td>
                  <td className={`kpis__num${senalTiendas ? ' kpis__num--flag' : ''}`} data-label="Tiendas">
                    {formatNumero(persona.storesCount)}
                  </td>
                  <td data-label="Señales" className="kpis__cell-flags">
                    {!senalAnulados && !senalTiendas && <span className="kpis__placeholder">{SIN_DATO}</span>}
                    {senalAnulados && <span className="kpis__flag">Muchos anulados</span>}
                    {senalTiendas && <span className="kpis__flag">Varias tiendas</span>}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <Paginacion
        paginaActual={paginaActual}
        totalPages={totalPages}
        total={personas.length}
        unidad="persona(s)"
        onChange={setPage}
      />
    </>
  )
}

// ---------------------------------------------------------------------------
// Ventas: ERP frente a la BD
// ---------------------------------------------------------------------------

// Diferencia con signo: + cuando el ERP registra más que la BD
function formatDiferencia(valor: number) {
  return `${valor > 0 ? '+' : ''}${formatCop(valor)}`
}

export function ErpFrenteBd({ data }: { data: OtpKpis }) {
  const erp = data.totals_erp

  if (!erpCompleto(erp)) {
    return <p className="kpis__empty">Esta información aún no está disponible.</p>
  }

  const { redeemedWithInvoice, founded_invoices: encontradas, totalSales: ventasErp, dbSalesFound: ventasBd } = erp

  if (redeemedWithInvoice === 0) {
    return <p className="kpis__empty">No hay códigos redimidos con número de factura en este rango.</p>
  }

  const sinNumero = Math.max(data.totals.redeemed - redeemedWithInvoice, 0)
  const diferencia = ventasErp - ventasBd

  return (
    <>
      <div className="kpis__coverage">
        <p>
          <strong>{formatNumero(encontradas)}</strong> de {formatNumero(redeemedWithInvoice)} códigos redimidos con
          número de factura tienen su factura en el ERP ({formatPorcentaje(encontradas, redeemedWithInvoice)})
          {sinNumero > 0 && <>. Otros {formatNumero(sinNumero)} no tienen número de factura</>}
        </p>
        <div
          className="kpis__meter"
          role="meter"
          aria-label="Facturas encontradas en el ERP"
          aria-valuemin={0}
          aria-valuemax={redeemedWithInvoice}
          aria-valuenow={encontradas}
        >
          <span className="kpis__meter-fill" style={{ width: `${(encontradas / redeemedWithInvoice) * 100}%` }} />
        </div>
      </div>

      <ul className="kpis__compare">
        <li className="kpis__compare-item">
          <span className="kpis__compare-label">Venta según la BD</span>
          <span className="kpis__compare-value">{formatCop(ventasBd)}</span>
          <span className="kpis__compare-detail">Valor registrado al redimir, en esas mismas facturas</span>
        </li>
        <li className="kpis__compare-item">
          <span className="kpis__compare-label">Venta según el ERP</span>
          <span className="kpis__compare-value">{formatCop(ventasErp)}</span>
          <span className="kpis__compare-detail">Valor bruto menos descuento, antes de impuestos</span>
        </li>
        <li className={`kpis__compare-item${hayDiferencia(diferencia) ? ' kpis__compare-item--highlight' : ''}`}>
          <span className="kpis__compare-label">Diferencia (ERP − BD)</span>
          <span className="kpis__compare-value">{formatDiferencia(diferencia)}</span>
          <span className="kpis__compare-detail">
            {!hayDiferencia(diferencia)
              ? 'Las dos fuentes coinciden'
              : ventasBd > 0
                ? `El ERP registra ${diferencia < 0 ? 'menos' : 'más'} que la BD · ${formatPorcentaje(Math.abs(diferencia), ventasBd)} de la venta en la BD`
                : 'Sin venta en la BD para comparar'}
          </span>
        </li>
      </ul>
    </>
  )
}

// ---------------------------------------------------------------------------
// Facturas encontradas en el ERP
// ---------------------------------------------------------------------------

function FacturasEncontradas({ facturas }: { facturas: OtpKpis['invoicesFound'] }) {
  const { visibles, paginaActual, totalPages, setPage } = usePaginado(facturas?.items ?? [])

  if (!facturas) {
    return <p className="kpis__empty">Esta información aún no está disponible.</p>
  }

  const { total, items } = facturas
  if (items.length === 0) {
    return (
      <p className="kpis__empty">
        {total > 0
          ? `Hay ${formatNumero(total)} factura(s) en el ERP, pero no llegó el detalle.`
          : 'Todavía no hay facturas sincronizadas desde el ERP.'}
      </p>
    )
  }

  const conDiferencia = items.filter((factura) => hayDiferencia(diferenciaFactura(factura))).length
  const sinCodigo = items.filter((factura) => factura.dbValue == null).length

  return (
    <>
      <p className="kpis__note">
        Facturas que el ERP sí tiene, de la más reciente a la más antigua, frente al valor que registró la BD al redimir
        el código. Valor ERP: bruto menos descuento. Se marca la diferencia cuando no coinciden.{' '}
        {conDiferencia > 0
          ? `${formatNumero(conDiferencia)} de ${formatNumero(items.length)} con diferencia.`
          : 'Ninguna presenta diferencias.'}
        {sinCodigo > 0 && ` ${formatNumero(sinCodigo)} sin código redimido asociado en la BD.`}
      </p>

      <div className="kpis__table-wrapper">
        <table className="kpis__table kpis__table--stacked kpis__table--wide">
          <thead>
            <tr>
              <th># Factura</th>
              <th>Fecha</th>
              <th>Cédula</th>
              <th>Nombre</th>
              <th>Tienda</th>
              <th>Estado</th>
              <th className="kpis__num">Valor ERP</th>
              <th className="kpis__num">Valor BD</th>
              <th className="kpis__num">Diferencia</th>
            </tr>
          </thead>
          <tbody>
            {visibles.map((factura) => {
              const erp = valorErp(factura)
              const diferencia = diferenciaFactura(factura)
              const marcar = hayDiferencia(diferencia)
              return (
                <tr key={`${factura.storeCode ?? ''}-${factura.invoiceNumber}`}>
                  <td className="kpis__cell-main">
                    <span className="kpis__cell-title">{factura.invoiceNumber}</span>
                  </td>
                  <td data-label="Fecha">{formatFechaHistorial(factura.invoiceDate)}</td>
                  <td data-label="Cédula">{factura.document || SIN_DATO}</td>
                  <td data-label="Nombre">{factura.buyerName || SIN_DATO}</td>
                  <td data-label="Tienda">{factura.storeName || SIN_DATO}</td>
                  <td data-label="Estado">{factura.status ?? SIN_DATO}</td>
                  <td className="kpis__num" data-label="Valor ERP">
                    {erp == null ? SIN_DATO : formatCop(erp)}
                  </td>
                  <td className="kpis__num" data-label="Valor BD">
                    {factura.dbValue == null ? SIN_DATO : formatCop(factura.dbValue)}
                  </td>
                  <td className={`kpis__num${marcar ? ' kpis__num--flag' : ''}`} data-label="Diferencia">
                    {diferencia == null ? SIN_DATO : formatDiferencia(diferencia)}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      <Paginacion
        paginaActual={paginaActual}
        totalPages={totalPages}
        total={items.length}
        unidad="factura(s)"
        onChange={setPage}
      />
    </>
  )
}

// ---------------------------------------------------------------------------
// Facturas no encontradas en el ERP
// ---------------------------------------------------------------------------

function FacturasNoEncontradas({ facturas }: { facturas: OtpKpis['invoicesNotFound'] }) {
  const { visibles, paginaActual, totalPages, setPage } = usePaginado(facturas?.items ?? [])

  if (!facturas) {
    return <p className="kpis__empty">Esta información aún no está disponible.</p>
  }

  const { total, items } = facturas
  if (items.length === 0) {
    return (
      <p className="kpis__empty">
        {total > 0
          ? `Hay ${formatNumero(total)} factura(s) sin encontrar, pero no llegó el detalle.`
          : 'No hay facturas redimidas pendientes de encontrar en el ERP.'}
      </p>
    )
  }

  return (
    <>
      <p className="kpis__note">
        Facturas de códigos redimidos que el ERP todavía no encuentra, de la validación más reciente a la más antigua.
      </p>

      <div className="kpis__table-wrapper">
        <table className="kpis__table kpis__table--stacked kpis__table--wide">
          <thead>
            <tr>
              <th># Factura</th>
              <th>Cédula</th>
              <th>Nombre</th>
              <th>Tienda</th>
              <th className="kpis__num">Valor</th>
              <th>Redimido el</th>
              <th>Última validación</th>
              <th className="kpis__num">Intentos</th>
              <th>Origen</th>
            </tr>
          </thead>
          <tbody>
            {visibles.map((factura) => (
              <tr key={`${factura.invoiceNumber}-${factura.document}`}>
                <td className="kpis__cell-main">
                  <span className="kpis__cell-title">{factura.invoiceNumber}</span>
                </td>
                <td data-label="Cédula">{factura.document || SIN_DATO}</td>
                <td data-label="Nombre">{factura.personName ?? SIN_DATO}</td>
                <td data-label="Tienda">{factura.storeName ?? SIN_DATO}</td>
                <td className="kpis__num" data-label="Valor">
                  {factura.purchaseValue === null ? SIN_DATO : formatCop(factura.purchaseValue)}
                </td>
                <td data-label="Redimido el">{formatFechaHistorial(factura.redeemedAt)}</td>
                <td data-label="Última validación" className="kpis__cell-strong">
                  {formatFechaHistorial(factura.lastCheckedAt)}
                </td>
                <td className="kpis__num" data-label="Intentos">
                  {formatNumero(factura.attempts)}
                </td>
                <td data-label="Origen">{origenValidacionLabel(factura.lastSource)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Paginacion
        paginaActual={paginaActual}
        totalPages={totalPages}
        total={items.length}
        unidad="factura(s)"
        onChange={setPage}
      />
    </>
  )
}

// ---------------------------------------------------------------------------
// Facturas frente al ERP: una tabla con selector (no encontradas | encontradas)
// ---------------------------------------------------------------------------

type VistaFacturas = 'no-encontradas' | 'encontradas'

export function FacturasErp({
  noEncontradas,
  encontradas,
}: {
  noEncontradas: OtpKpis['invoicesNotFound']
  encontradas: OtpKpis['invoicesFound']
}) {
  const [vista, setVista] = useState<VistaFacturas>('no-encontradas')

  return (
    <Selector
      id="kpis-facturas"
      etiqueta="Facturas"
      opciones={[
        {
          clave: 'no-encontradas',
          etiqueta: 'No encontradas',
          conteo: noEncontradas?.total,
        },
        {
          clave: 'encontradas',
          etiqueta: 'Encontradas',
          conteo: encontradas?.total,
        },
      ]}
      valor={vista}
      onChange={setVista}
    >
      {vista === 'no-encontradas' ? (
        <FacturasNoEncontradas facturas={noEncontradas} />
      ) : (
        <FacturasEncontradas facturas={encontradas} />
      )}
    </Selector>
  )
}
