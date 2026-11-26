export const OTP_LENGTH = 6

export function formatFechaHistorial(value: string | null) {
  if (!value) return '—'
  return new Date(value).toLocaleDateString('es-CO', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}

// Moneda COP sin decimales. A diferencia de formatValorCompra, 0 se muestra como $ 0
// (útil para totales e indicadores, donde 0 es un valor válido).
export function formatCop(value: number) {
  return value.toLocaleString('es-CO', {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0,
  })
}

export function formatValorCompra(value: number) {
  if(!value) return "No canjeado"

  return formatCop(value)
}
