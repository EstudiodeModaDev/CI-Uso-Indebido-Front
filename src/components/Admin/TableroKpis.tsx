import type { FormEvent } from 'react'
import './TableroKpis.css'
import AuthLayout from '../common/AuthLayout'
import { DonaEstados, TendenciaDiaria } from './KpisGraficos'
import {
  CierreCodigos,
  ErpFrenteBd,
  FacturasErp,
  Personas,
  TiendasQueAnulan,
  TiendasUso,
} from './KpisSecciones'
import { useKpis } from '../../Funcionalidades/kpis/hooks/useKpis'
import { useExportarTablero } from '../../Funcionalidades/kpis/hooks/useExportarTablero'
import { formatCop } from '../../Funcionalidades/code/utils/otp.utils'
import {
  erpCompleto,
  formatFechaCorta,
  formatMinutos,
  formatNumero,
  formatPorcentaje,
  formatProporcion,
} from '../../Funcionalidades/kpis/utils/kpis.utils'

function TableroKpis() {
  const { data, isLoading, error, from, setFrom, to, setTo, erroresRango, appliedRange, aplicar, hoy, forzarActualizacion, isSyncing } =
    useKpis()
  const { isExporting, exportar } = useExportarTablero()

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    aplicar()
  }

  const totals = data?.totals
  const stores = data?.stores
  const facturas = data?.invoicesNotFound
  const totalErp = erpCompleto(data?.totals_erp) ? data?.totals_erp : undefined
  // Diferencia ERP − BD en las mismas facturas; null si no hay datos o es menor a $1
  const diferenciaErp =
    totalErp && Math.abs(totalErp.totalSales - totalErp.dbSalesFound) >= 1
      ? totalErp.totalSales - totalErp.dbSalesFound
      : null

  return (
    <AuthLayout
      eyebrow="Control interno"
      title="Indicadores de uso de los códigos."
      description="Resumen de códigos generados, redimidos, ventas y uso por tienda en el rango de fechas seleccionado."
      hideBrandPanel
    >
      <div className="kpis__page">
        <div className="kpis__card">
          <header className="kpis__header">
            <h1>Indicadores (KPIs)</h1>
            <p>Ventas, redención y cierre de los códigos OTP, y uso por tienda y por persona en el rango seleccionado.</p>
          </header>

          <form className="kpis__filters" onSubmit={handleSubmit} noValidate>
            <div className="kpis__field">
              <label htmlFor="kpis-desde">Desde</label>
              <input
                id="kpis-desde"
                type="date"
                value={from}
                max={to || hoy}
                onChange={(event) => setFrom(event.target.value)}
                aria-invalid={erroresRango.from ? true : undefined}
                aria-describedby={erroresRango.from ? 'kpis-desde-error' : undefined}
              />
              {erroresRango.from && (
                <span id="kpis-desde-error" className="kpis__field-error">
                  {erroresRango.from}
                </span>
              )}
            </div>

            <div className="kpis__field">
              <label htmlFor="kpis-hasta">Hasta</label>
              <input
                id="kpis-hasta"
                type="date"
                value={to}
                min={from || undefined}
                max={hoy}
                onChange={(event) => setTo(event.target.value)}
                aria-invalid={erroresRango.to ? true : undefined}
                aria-describedby={erroresRango.to ? 'kpis-hasta-error' : undefined}
              />
              {erroresRango.to && (
                <span id="kpis-hasta-error" className="kpis__field-error">
                  {erroresRango.to}
                </span>
              )}
            </div>

            <button type="submit" className="kpis__submit" disabled={isLoading}>
              {isLoading ? 'Cargando...' : 'Aplicar'}
            </button>
          </form>

          <div className="kpis__range-row">
            <p className="kpis__range">
              Del {formatFechaCorta(appliedRange.from)} al {formatFechaCorta(appliedRange.to)}
            </p>
            <button
              type="button"
              className="kpis__export"
              onClick={() => data && exportar(data)}
              disabled={!data || isLoading || isExporting}
            >
              {isExporting ? 'Exportando...' : 'Exportar a Excel'}
            </button>
            <button
              type="button"
              className="kpis__export"
              onClick={forzarActualizacion}
              disabled={isLoading || isSyncing}
            >
              {isSyncing ? 'Sincronizando...' : 'Sincronizar facturas con ERP'}
            </button>
          </div>

          {error && <p className="kpis__error">{error}</p>}

          {isLoading && !data && <p className="kpis__loading">Cargando indicadores...</p>}

          {data && totals && stores && (
            <div
              // Un rango nuevo vuelve a montar las secciones: tablas en la página 1 y pestañas por defecto
              key={`${data.range.from}_${data.range.to}`}
              className={`kpis__content${isLoading ? ' kpis__content--refreshing' : ''}`} aria-busy={isLoading}>
              <section className="kpis__section" aria-labelledby="kpis-resumen">
                <h2 id="kpis-resumen">Resumen</h2>
                <ul className="kpis__stats">
                  <li className="kpis__stat kpis__stat--hero">
                    <span className="kpis__stat-label">Venta con código</span>
                    <span className="kpis__stat-value">{formatCop(totals.totalSales)}</span>
                    <span className="kpis__stat-detail">Compras con código redimido</span>
                  </li>
                  <li className="kpis__stat">
                    <span className="kpis__stat-label">Códigos redimidos</span>
                    <span className="kpis__stat-value">{formatNumero(totals.redeemed)}</span>
                    <span className="kpis__stat-detail">
                      de {formatNumero(totals.generated)} generados · {formatProporcion(totals.redemptionRate)}
                    </span>
                  </li>
                  <li className="kpis__stat">
                    <span className="kpis__stat-label">Ticket promedio</span>
                    <span className="kpis__stat-value">{formatCop(totals.averageTicket)}</span>
                    <span className="kpis__stat-detail">Venta por código redimido</span>
                  </li>
                  <li className="kpis__stat">
                    <span className="kpis__stat-label">Tiempo a redención</span>
                    <span className="kpis__stat-value">{formatMinutos(totals.avgMinutesToRedeem)}</span>
                    <span className="kpis__stat-detail">Promedio desde que se genera</span>
                  </li>
                </ul>

                <ul className="kpis__alerts" aria-label="Alertas">
                  <li>
                    <span className={`kpis__alert${totals.misuseReports > 0 ? ' kpis__alert--danger' : ''}`}>
                      <strong>{formatNumero(totals.misuseReports)}</strong> reportes de uso indebido
                    </span>
                  </li>
                  {facturas && (
                    <li>
                      <a
                        href="#conciliacion-erp"
                        className={`kpis__alert kpis__alert--link${facturas.total > 0 ? ' kpis__alert--danger' : ''}`}
                      >
                        <strong>{formatNumero(facturas.total)}</strong> facturas no encontradas en el ERP
                        {diferenciaErp !== null &&
                          ` · diferencia ${diferenciaErp > 0 ? '+' : ''}${formatCop(diferenciaErp)}`}
                      </a>
                    </li>
                  )}
                </ul>
              </section>

              <div className="kpis__divider" />

              <div className="kpis__charts">
                <section className="kpis__section" aria-labelledby="kpis-estado">
                  <h2 id="kpis-estado">Estado de los códigos</h2>
                  <DonaEstados breakdown={data.statusBreakdown} />
                </section>

                <section className="kpis__section" aria-labelledby="kpis-tendencia">
                  <h2 id="kpis-tendencia">Tendencia diaria</h2>
                  <TendenciaDiaria daily={data.daily} />
                </section>
              </div>

              <div className="kpis__divider" />

              <section className="kpis__section" aria-labelledby="kpis-cierre">
                <h2 id="kpis-cierre">¿Por qué se cierran los códigos?</h2>
                <CierreCodigos data={data} />
                <TiendasQueAnulan
                  tiendas={stores.topAnnulling}
                  thresholdSeconds={data.annulmentTiming.thresholdSeconds}
                />
              </section>

              <div className="kpis__divider" />

              <section className="kpis__section" aria-labelledby="kpis-tiendas">
                <h2 id="kpis-tiendas">Tiendas</h2>

                <div className="kpis__coverage">
                  <p>
                    <strong>{formatNumero(stores.storesWithUsage)}</strong> de{' '}
                    {formatNumero(stores.activeStores)} tiendas activas generaron al menos un código (
                    {formatPorcentaje(stores.storesWithUsage, stores.activeStores)})
                  </p>
                  <div
                    className="kpis__meter"
                    role="meter"
                    aria-label="Cobertura de tiendas"
                    aria-valuemin={0}
                    aria-valuemax={stores.activeStores}
                    aria-valuenow={stores.storesWithUsage}
                  >
                    <span
                      className="kpis__meter-fill"
                      style={{
                        width: `${stores.activeStores > 0 ? (stores.storesWithUsage / stores.activeStores) * 100 : 0}%`,
                      }}
                    />
                  </div>
                </div>

                <TiendasUso tiendas={stores.top} />

                <div className="kpis__block">
                  <h3>
                    Tiendas que nunca lo han usado{' '}
                    <span className="kpis__count">{formatNumero(stores.neverUsed.length)}</span>
                  </h3>
                  {stores.neverUsed.length === 0 ? (
                    <p className="kpis__empty">Todas las tiendas activas han generado al menos un código.</p>
                  ) : (
                    <ul className="kpis__never-list">
                      {stores.neverUsed.map((tienda) => (
                        <li key={tienda.storeId} className="kpis__never-item">
                          <span className="kpis__cell-title">{tienda.storeName}</span>
                          <span className="kpis__cell-sub">{tienda.city ?? '—'}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </section>

              <div className="kpis__divider" />

              <section className="kpis__section" aria-labelledby="kpis-personas">
                <h2 id="kpis-personas">Personas con códigos generados</h2>
                <Personas personas={data.persons?.top} />
              </section>

              <div className="kpis__divider" />

              <section
                id="conciliacion-erp"
                className="kpis__section kpis__section--anchor"
                aria-labelledby="kpis-erp"
              >
                <h2 id="kpis-erp">Conciliación con el ERP</h2>
                <ErpFrenteBd data={data} />

                <div className="kpis__block">
                  <h3>
                    Facturas <span className="kpis__pill">Estado actual</span>
                  </h3>
                  <FacturasErp noEncontradas={facturas} encontradas={data.invoicesFound} />
                </div>
              </section>
            </div>
          )}

          <p className="kpis__footer">
            © {new Date().getFullYear()} Estudio de Moda. Todos los derechos reservados.
          </p>
        </div>
      </div>
    </AuthLayout>
  )
}

export default TableroKpis
