import { formatFechaHistorial } from '../../code/utils/otp.utils'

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
