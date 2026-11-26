import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent, PointerEvent } from 'react'
import type { OtpKpis } from '../../models/kpis'
import { formatCop } from '../../Funcionalidades/code/utils/otp.utils'
import {
  formatDiaEje,
  formatFechaCorta,
  formatNumero,
  formatPorcentaje,
} from '../../Funcionalidades/kpis/utils/kpis.utils'

// Gráficos del tablero de KPIs en SVG propio (sin librerías). Los colores salen de las
// variables --kpis-color-* definidas en TableroKpis.css a partir de los tokens del tema.

// ---------------------------------------------------------------------------
// Dona: estado de los códigos generados
// ---------------------------------------------------------------------------

interface SegmentoDona {
  key: string
  label: string
  value: number
  color: string
}

const RADIO = 48
const GROSOR = 14
const CIRCUNFERENCIA = 2 * Math.PI * RADIO
// Separación de 2px (en unidades del viewBox de 120) entre segmentos, en el color de la superficie
const SEPARACION = 2

export function DonaEstados({ breakdown }: { breakdown: OtpKpis['statusBreakdown'] }) {
  const [activo, setActivo] = useState<string | null>(null)

  // Orden fijo (no por tamaño): validado para que los vecinos se distingan, incluso con daltonismo
  const segmentos: SegmentoDona[] = [
    { key: 'redimido', label: 'Redimidos', value: breakdown.redeemed, color: 'var(--kpis-color-redimido)' },
    { key: 'expirado', label: 'Expirados', value: breakdown.expired, color: 'var(--kpis-color-expirado)' },
    { key: 'pendiente', label: 'Pendientes', value: breakdown.pending, color: 'var(--kpis-color-pendiente)' },
    { key: 'bloqueado', label: 'Bloqueados', value: breakdown.blocked, color: 'var(--kpis-color-bloqueado)' },
    { key: 'anulado', label: 'Anulados', value: breakdown.annulled, color: 'var(--kpis-color-anulado)' },
  ]

  const total = segmentos.reduce((acc, s) => acc + s.value, 0)
  const visibles = segmentos.filter((s) => s.value > 0)
  const conSeparacion = visibles.length > 1

  let acumulado = 0
  const arcos = visibles.map((segmento) => {
    const largo = (segmento.value / total) * CIRCUNFERENCIA
    const inicio = acumulado
    acumulado += largo
    const visible = Math.max(largo - (conSeparacion ? SEPARACION : 0), 0.5)
    return { ...segmento, inicio, visible }
  })

  const seleccionado = segmentos.find((s) => s.key === activo) ?? null
  const resumen = segmentos.map((s) => `${s.label}: ${formatNumero(s.value)}`).join(', ')

  return (
    <div className="kpis__donut">
      <div className="kpis__donut-figure">
        <svg viewBox="0 0 120 120" role="img" aria-label={`Estado de ${formatNumero(total)} códigos. ${resumen}.`}>
          <circle cx="60" cy="60" r={RADIO} fill="none" style={{ stroke: 'var(--color-surface-alt)' }} strokeWidth={GROSOR} />
          {arcos.map((arco) => (
            <circle
              key={arco.key}
              cx="60"
              cy="60"
              r={RADIO}
              fill="none"
              style={{ stroke: arco.color }}
              strokeWidth={activo === arco.key ? GROSOR + 3 : GROSOR}
              strokeDasharray={`${arco.visible} ${CIRCUNFERENCIA - arco.visible}`}
              strokeDashoffset={-arco.inicio}
              transform="rotate(-90 60 60)"
              className="kpis__donut-segment"
              onPointerEnter={() => setActivo(arco.key)}
              onPointerLeave={() => setActivo(null)}
            >
              <title>{`${arco.label}: ${formatNumero(arco.value)} (${formatPorcentaje(arco.value, total)})`}</title>
            </circle>
          ))}
        </svg>
        <div className="kpis__donut-center" aria-hidden="true">
          <span className="kpis__donut-value">
            {formatNumero(seleccionado ? seleccionado.value : total)}
          </span>
          <span className="kpis__donut-label">
            {seleccionado
              ? `${seleccionado.label} · ${formatPorcentaje(seleccionado.value, total)}`
              : 'Códigos generados'}
          </span>
        </div>
      </div>

      {/* Leyenda con valores: también es la vista en tabla del gráfico */}
      <ul className="kpis__legend">
        {segmentos.map((segmento) => (
          <li
            key={segmento.key}
            className={`kpis__legend-item${activo === segmento.key ? ' kpis__legend-item--active' : ''}`}
            onPointerEnter={() => setActivo(segmento.key)}
            onPointerLeave={() => setActivo(null)}
          >
            <span className="kpis__swatch" style={{ background: segmento.color }} aria-hidden="true" />
            <span className="kpis__legend-label">{segmento.label}</span>
            <span className="kpis__legend-value">{formatNumero(segmento.value)}</span>
            <span className="kpis__legend-share">{formatPorcentaje(segmento.value, total)}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Tendencia diaria: generados vs redimidos (un solo eje)
// ---------------------------------------------------------------------------

const ALTO = 220
const MARGEN = { top: 12, right: 12, bottom: 28, left: 36 }

function useAnchoContenedor<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [ancho, setAncho] = useState(0)

  useEffect(() => {
    const elemento = ref.current
    if (!elemento) return
    // Medida inicial: no se espera al primer aviso del ResizeObserver
    setAncho(Math.floor(elemento.getBoundingClientRect().width))
    const observer = new ResizeObserver(([entrada]) => {
      setAncho(Math.floor(entrada.contentRect.width))
    })
    observer.observe(elemento)
    return () => observer.disconnect()
  }, [])

  return { ref, ancho }
}

// Divisiones "limpias" del eje Y (1, 2, 5 × 10^n)
function ticksEje(maximo: number) {
  if (maximo <= 0) return [0, 1]
  const pasoBruto = maximo / 4
  const magnitud = 10 ** Math.floor(Math.log10(pasoBruto))
  const normalizado = pasoBruto / magnitud
  const paso = (normalizado <= 1 ? 1 : normalizado <= 2 ? 2 : normalizado <= 5 ? 5 : 10) * magnitud
  const ticks: number[] = []
  for (let v = 0; v <= maximo + paso * 0.001; v += paso) ticks.push(v)
  if (ticks[ticks.length - 1] < maximo) ticks.push(ticks[ticks.length - 1] + paso)
  return ticks
}

export function TendenciaDiaria({ daily }: { daily: OtpKpis['daily'] }) {
  const { ref, ancho } = useAnchoContenedor<HTMLDivElement>()
  const [indice, setIndice] = useState<number | null>(null)

  const anchoPlot = Math.max(ancho - MARGEN.left - MARGEN.right, 0)
  const altoPlot = ALTO - MARGEN.top - MARGEN.bottom
  const maximo = Math.max(...daily.map((d) => Math.max(d.generated, d.redeemed)), 0)
  const ticks = ticksEje(maximo)
  const topeY = ticks[ticks.length - 1]

  const x = (i: number) =>
    MARGEN.left + (daily.length <= 1 ? anchoPlot / 2 : (i / (daily.length - 1)) * anchoPlot)
  const y = (v: number) => MARGEN.top + altoPlot - (v / topeY) * altoPlot

  const linea = (campo: 'generated' | 'redeemed') =>
    daily.map((d, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(d[campo]).toFixed(1)}`).join(' ')

  // Etiquetas del eje X: unas 6 como máximo, según el ancho disponible
  const maxEtiquetas = Math.max(2, Math.min(6, Math.floor(anchoPlot / 90)))
  const pasoX = Math.max(1, Math.ceil(daily.length / maxEtiquetas))

  const handlePointerMove = (event: PointerEvent<SVGRectElement>) => {
    const caja = event.currentTarget.getBoundingClientRect()
    const relativo = (event.clientX - caja.left) / Math.max(caja.width, 1)
    const nuevo = Math.round(relativo * (daily.length - 1))
    setIndice(Math.min(Math.max(nuevo, 0), daily.length - 1))
  }

  const handleKeyDown = (event: KeyboardEvent<SVGSVGElement>) => {
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault()
      const delta = event.key === 'ArrowRight' ? 1 : -1
      setIndice((actual) =>
        Math.min(Math.max((actual ?? (delta > 0 ? -1 : daily.length)) + delta, 0), daily.length - 1),
      )
    }
    if (event.key === 'Escape') setIndice(null)
  }

  const punto = indice !== null ? daily[indice] : null
  const totalGenerados = daily.reduce((acc, d) => acc + d.generated, 0)
  const totalRedimidos = daily.reduce((acc, d) => acc + d.redeemed, 0)

  return (
    <div className="kpis__trend">
      <ul className="kpis__trend-legend">
        <li>
          <span className="kpis__line-key" style={{ background: 'var(--kpis-color-generado)' }} aria-hidden="true" />
          Generados
        </li>
        <li>
          <span className="kpis__line-key" style={{ background: 'var(--kpis-color-redimido)' }} aria-hidden="true" />
          Redimidos
        </li>
      </ul>

      <div className="kpis__trend-plot" ref={ref}>
        {ancho > 0 && daily.length > 0 && (
          <svg
            width={ancho}
            height={ALTO}
            role="img"
            tabIndex={0}
            aria-label={`Tendencia diaria: ${formatNumero(totalGenerados)} códigos generados y ${formatNumero(totalRedimidos)} redimidos en ${daily.length} días. Usa las flechas para recorrer los días.`}
            onKeyDown={handleKeyDown}
            onBlur={() => setIndice(null)}
            className="kpis__trend-svg"
          >
            {ticks.map((tick) => (
              <g key={tick}>
                <line
                  x1={MARGEN.left}
                  x2={MARGEN.left + anchoPlot}
                  y1={y(tick)}
                  y2={y(tick)}
                  style={{ stroke: 'var(--color-border)' }}
                  strokeWidth={1}
                />
                <text x={MARGEN.left - 8} y={y(tick)} dy="0.32em" textAnchor="end" className="kpis__axis-text">
                  {formatNumero(tick)}
                </text>
              </g>
            ))}

            {daily.map((d, i) =>
              i % pasoX === 0 || i === daily.length - 1 ? (
                i !== daily.length - 1 && daily.length - 1 - i < pasoX / 2 ? null : (
                  <text
                    key={d.date}
                    x={x(i)}
                    y={ALTO - 8}
                    textAnchor={i === 0 ? 'start' : i === daily.length - 1 ? 'end' : 'middle'}
                    className="kpis__axis-text"
                  >
                    {formatDiaEje(d.date)}
                  </text>
                )
              ) : null,
            )}

            <path d={linea('generated')} fill="none" style={{ stroke: 'var(--kpis-color-generado)' }} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            <path d={linea('redeemed')} fill="none" style={{ stroke: 'var(--kpis-color-redimido)' }} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />

            {punto && indice !== null && (
              <g>
                <line
                  x1={x(indice)}
                  x2={x(indice)}
                  y1={MARGEN.top}
                  y2={MARGEN.top + altoPlot}
                  style={{ stroke: 'var(--color-border-strong)' }}
                  strokeWidth={1}
                />
                <circle cx={x(indice)} cy={y(punto.generated)} r={4} style={{ fill: 'var(--kpis-color-generado)', stroke: 'var(--color-surface)' }} strokeWidth={2} />
                <circle cx={x(indice)} cy={y(punto.redeemed)} r={4} style={{ fill: 'var(--kpis-color-redimido)', stroke: 'var(--color-surface)' }} strokeWidth={2} />
              </g>
            )}

            <rect
              x={MARGEN.left}
              y={MARGEN.top}
              width={anchoPlot}
              height={altoPlot}
              fill="transparent"
              onPointerMove={handlePointerMove}
              onPointerLeave={() => setIndice(null)}
            />
          </svg>
        )}

        {punto && indice !== null && (
          <div
            className="kpis__tooltip"
            style={{
              left: Math.min(Math.max(x(indice), 90), Math.max(ancho - 90, 90)),
            }}
            role="status"
          >
            <strong>{formatFechaCorta(punto.date)}</strong>
            <span>
              <span className="kpis__line-key" style={{ background: 'var(--kpis-color-generado)' }} aria-hidden="true" />
              Generados: {formatNumero(punto.generated)}
            </span>
            <span>
              <span className="kpis__line-key" style={{ background: 'var(--kpis-color-redimido)' }} aria-hidden="true" />
              Redimidos: {formatNumero(punto.redeemed)}
            </span>
            <span>Ventas: {formatCop(punto.sales)}</span>
          </div>
        )}
      </div>

      <details className="kpis__details">
        <summary>Ver datos por día</summary>
        <div className="kpis__table-wrapper kpis__table-wrapper--scroll">
          <table className="kpis__table">
            <thead>
              <tr>
                <th>Fecha</th>
                <th className="kpis__num">Generados</th>
                <th className="kpis__num">Redimidos</th>
                <th className="kpis__num">Ventas</th>
              </tr>
            </thead>
            <tbody>
              {daily.map((d) => (
                <tr key={d.date}>
                  <td>{formatFechaCorta(d.date)}</td>
                  <td className="kpis__num">{formatNumero(d.generated)}</td>
                  <td className="kpis__num">{formatNumero(d.redeemed)}</td>
                  <td className="kpis__num">{formatCop(d.sales)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  )
}
