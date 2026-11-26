import { useState } from 'react'
import { formatCop, formatFechaHistorial } from '../../Funcionalidades/code/utils/otp.utils'
import { useExportarFacturasNoEncontradas } from '../../Funcionalidades/kpis/hooks/useExportarFacturasNoEncontradas'
import { origenValidacionLabel } from '../../Funcionalidades/kpis/services/kpis.service'
import {
  formatNumero,
  formatPorcentaje,
  formatProporcion,
  formatUmbral,
} from '../../Funcionalidades/kpis/utils/kpis.utils'
import type {
  OtpClosureReason,
  OtpKpis,
  PersonUsage,
  StoreAnnulment,
  StoreUsage,
} from '../../models/kpis'

// Secciones del tablero de KPIs (TableroKpis). Las tablas usan la clase
// kpis__table--stacked: en móvil cada fila se apila (celda principal arriba y el resto
// con su etiqueta, tomada de data-label) para no necesitar scroll horizontal.

const SIN_DATO = '—'

// ---------------------------------------------------------------------------
// ¿Por qué se cierran los códigos?
// ---------------------------------------------------------------------------

const CLOSURE_LABEL: Record<OtpClosureReason, string> = {
  REDIMIDO: 'Redimido',
  ANULADO_NUEVO_CODIGO: 'Anulado por nuevo código',
  EXPIRADO_TIEMPO: 'Expirado por tiempo',
  BLOQUEADO_INTENTOS: 'Bloqueado por intentos',
}

const CLOSURE_COLOR: Record<OtpClosureReason, string> = {
  REDIMIDO: 'var(--kpis-color-redimido)',
  ANULADO_NUEVO_CODIGO: 'var(--kpis-color-anulado)',
  EXPIRADO_TIEMPO: 'var(--kpis-color-expirado)',
  BLOQUEADO_INTENTOS: 'var(--kpis-color-bloqueado)',
}

const CLOSURE_ORDER: OtpClosureReason[] = [
  'REDIMIDO',
  'ANULADO_NUEVO_CODIGO',
  'EXPIRADO_TIEMPO',
  'BLOQUEADO_INTENTOS',
]

export function CierreCodigos({ data }: { data: OtpKpis }) {
  const conteo = (reason: OtpClosureReason) =>
    data.closureReasons.find((item) => item.reason === reason)?.count ?? 0

  const totalCerrados = CLOSURE_ORDER.reduce((acc, reason) => acc + conteo(reason), 0)
  const maximo = Math.max(...CLOSURE_ORDER.map(conteo), 1)
  const anulados = conteo('ANULADO_NUEVO_CODIGO')
  const expirados = conteo('EXPIRADO_TIEMPO')
  const { immediate, withinValidity, unknown, thresholdSeconds } = data.annulmentTiming
  const umbral = formatUmbral(thresholdSeconds)

  if (totalCerrados === 0) {
    return <p className="kpis__empty">No hay códigos cerrados en este rango.</p>
  }

  return (
    <>
      <p className="kpis__summary">
        De <strong>{formatNumero(totalCerrados)}</strong> códigos cerrados,{' '}
        <strong>{formatNumero(anulados)}</strong> ({formatPorcentaje(anulados, totalCerrados)}) se
        anularon porque se generó otro código: <strong>{formatNumero(immediate)}</strong> de forma
        inmediata (menos de {umbral}) y <strong>{formatNumero(withinValidity)}</strong> dentro de su
        vigencia
        {unknown > 0 && <> ({formatNumero(unknown)} sin dato de tiempo)</>}. Otros{' '}
        <strong>{formatNumero(expirados)}</strong> ({formatPorcentaje(expirados, totalCerrados)})
        expiraron por tiempo sin usarse.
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
                  style={{ width: `${(valor / maximo) * 100}%`, background: CLOSURE_COLOR[reason] }}
                />
              </div>
            </li>
          )
        })}
      </ul>

      <h3>Anulados por nuevo código frente a expirados</h3>
      <ul className="kpis__compare">
        <li className="kpis__compare-item kpis__compare-item--highlight">
          <span className="kpis__compare-label">Anulados por generación inmediata</span>
          <span className="kpis__compare-value">{formatNumero(immediate)}</span>
          <span className="kpis__compare-detail">
            Se generó otro código antes de {umbral} · {formatPorcentaje(immediate, totalCerrados)} de
            los cerrados
          </span>
        </li>
        <li className="kpis__compare-item">
          <span className="kpis__compare-label">Anulados dentro de su vigencia</span>
          <span className="kpis__compare-value">{formatNumero(withinValidity)}</span>
          <span className="kpis__compare-detail">
            Se generó otro código después de {umbral} · {formatPorcentaje(withinValidity, totalCerrados)}{' '}
            de los cerrados
          </span>
        </li>
        <li className="kpis__compare-item">
          <span className="kpis__compare-label">Expirados por tiempo</span>
          <span className="kpis__compare-value">{formatNumero(expirados)}</span>
          <span className="kpis__compare-detail">
            Vencieron sin usarse · {formatPorcentaje(expirados, totalCerrados)} de los cerrados
          </span>
        </li>
      </ul>
    </>
  )
}

// ---------------------------------------------------------------------------
// Tiendas que más anulan
// ---------------------------------------------------------------------------

export function TiendasQueAnulan({
  tiendas,
  thresholdSeconds,
}: {
  tiendas: StoreAnnulment[] | undefined
  thresholdSeconds: number
}) {
  return (
    <div className="kpis__block">
      <h3>Tiendas que más anulan</h3>
      <p className="kpis__note">
        Se cuenta la tienda que generó el código de reemplazo. Inmediatos: anulados en menos de{' '}
        {formatUmbral(thresholdSeconds)}.
      </p>
      {!tiendas || tiendas.length === 0 ? (
        <p className="kpis__empty">
          {tiendas ? 'Ninguna tienda anuló códigos en este rango.' : 'Esta información aún no está disponible.'}
        </p>
      ) : (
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
              {tiendas.map((tienda) => (
                <tr key={tienda.storeId}>
                  <td className="kpis__cell-main">
                    <span className="kpis__cell-title">{tienda.storeName}</span>
                    <span className="kpis__cell-sub">{tienda.city ?? SIN_DATO}</span>
                  </td>
                  <td className="kpis__num" data-label="Anulados">{formatNumero(tienda.annulled)}</td>
                  <td className="kpis__num" data-label="Inmediatos">{formatNumero(tienda.immediate)}</td>
                  <td className="kpis__num" data-label="Generados">{formatNumero(tienda.generated)}</td>
                  <td className="kpis__num" data-label="% anulación">{formatProporcion(tienda.annulmentRate)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Tiendas por uso
// ---------------------------------------------------------------------------

export function TablaTiendas({ titulo, tiendas, vacio }: { titulo: string; tiendas: StoreUsage[]; vacio: string }) {
  return (
    <div className="kpis__block">
      <h3>{titulo}</h3>
      {tiendas.length === 0 ? (
        <p className="kpis__empty">{vacio}</p>
      ) : (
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
              {tiendas.map((tienda) => (
                <tr key={tienda.storeId}>
                  <td className="kpis__cell-main">
                    <span className="kpis__cell-title">{tienda.storeName}</span>
                    <span className="kpis__cell-sub">{tienda.city ?? SIN_DATO}</span>
                  </td>
                  <td className="kpis__num" data-label="Generados">{formatNumero(tienda.generated)}</td>
                  <td className="kpis__num" data-label="Redimidos">{formatNumero(tienda.redeemed)}</td>
                  <td className="kpis__num" data-label="Ventas">{formatCop(tienda.sales)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Personas con más códigos generados
// ---------------------------------------------------------------------------

// Señales de posible uso indebido: criterios de lectura, no una regla de negocio del backend
const MIN_ANULADOS_SENAL = 3
const MIN_PROPORCION_ANULADOS_SENAL = 0.3
const MIN_TIENDAS_SENAL = 3

function muchosAnulados(persona: PersonUsage) {
  return (
    persona.annulled >= MIN_ANULADOS_SENAL &&
    persona.generated > 0 &&
    persona.annulled / persona.generated >= MIN_PROPORCION_ANULADOS_SENAL
  )
}

function muchasTiendas(persona: PersonUsage) {
  return persona.storesCount >= MIN_TIENDAS_SENAL
}

export function PersonasTop({ personas }: { personas: PersonUsage[] | undefined }) {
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
        Las 10 personas a las que más códigos se les generaron. Se marca <strong>Muchos anulados</strong>{' '}
        con {MIN_ANULADOS_SENAL} o más anulados que sean al menos el{' '}
        {formatProporcion(MIN_PROPORCION_ANULADOS_SENAL)} de sus códigos, y <strong>Varias tiendas</strong>{' '}
        con códigos en {MIN_TIENDAS_SENAL} o más tiendas distintas.{' '}
        {conSenal > 0
          ? `${conSenal} de ${personas.length} con alguna señal.`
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
            {personas.map((persona) => {
              const senalAnulados = muchosAnulados(persona)
              const senalTiendas = muchasTiendas(persona)
              return (
                <tr key={persona.personId}>
                  <td className="kpis__cell-main">
                    <span className="kpis__cell-title">{persona.fullName || SIN_DATO}</span>
                    <span className="kpis__cell-sub">{persona.document || SIN_DATO}</span>
                  </td>
                  <td className="kpis__num" data-label="Generados">{formatNumero(persona.generated)}</td>
                  <td className="kpis__num" data-label="Redimidos">{formatNumero(persona.redeemed)}</td>
                  <td
                    className={`kpis__num${senalAnulados ? ' kpis__num--flag' : ''}`}
                    data-label="Anulados"
                  >
                    {formatNumero(persona.annulled)}
                  </td>
                  <td
                    className={`kpis__num${senalTiendas ? ' kpis__num--flag' : ''}`}
                    data-label="Tiendas"
                  >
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
    </>
  )
}

// ---------------------------------------------------------------------------
// Facturas no encontradas en el ERP
// ---------------------------------------------------------------------------

const FACTURAS_PAGE_SIZE = 20

export function FacturasNoEncontradas({ facturas }: { facturas: OtpKpis['invoicesNotFound'] }) {
  const [page, setPage] = useState(1)
  const { isExporting, exportar } = useExportarFacturasNoEncontradas()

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

  const totalPages = Math.max(Math.ceil(items.length / FACTURAS_PAGE_SIZE), 1)
  const paginaActual = Math.min(page, totalPages)
  const visibles = items.slice((paginaActual - 1) * FACTURAS_PAGE_SIZE, paginaActual * FACTURAS_PAGE_SIZE)

  return (
    <>
      <p className="kpis__note">
        Facturas de códigos redimidos que el ERP todavía no encuentra, de la validación más reciente a la más
        antigua.
        {total > items.length &&
          ` Se muestran las ${formatNumero(items.length)} más recientes de ${formatNumero(total)}.`}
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
                <td className="kpis__num" data-label="Intentos">{formatNumero(factura.attempts)}</td>
                <td data-label="Origen">{origenValidacionLabel(factura.lastSource)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="kpis__pagination">
        <span>
          Página {paginaActual} de {totalPages} — {formatNumero(items.length)} factura(s)
        </span>
        <div className="kpis__pagination-actions">
          <button
            type="button"
            className="kpis__submit"
            onClick={() => exportar(items, total)}
            disabled={isExporting}
          >
            {isExporting ? 'Exportando...' : 'Exportar a Excel'}
          </button>
          <button type="button" onClick={() => setPage(paginaActual - 1)} disabled={paginaActual <= 1}>
            Anterior
          </button>
          <button
            type="button"
            onClick={() => setPage(paginaActual + 1)}
            disabled={paginaActual >= totalPages}
          >
            Siguiente
          </button>
        </div>
      </div>
    </>
  )
}
