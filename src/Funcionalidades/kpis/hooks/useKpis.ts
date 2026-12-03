import { useCallback, useEffect, useState } from 'react'
import type { KpisRango, OtpKpis } from '../../../models/kpis'
import { KPIS_MAX_RANGE_DAYS, obtenerKpisRequest } from '../services/kpis.service'

const DIA_MS = 24 * 60 * 60 * 1000

export interface ErroresRango {
  from?: string
  to?: string
}

function diasEntre(from: string, to: string) {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DIA_MS) + 1
}

// Misma regla que el backend (400 OTP_KPIS_INVALID_RANGE): from <= to y como máximo 366 días
function validarRango(from: string, to: string): ErroresRango {
  const errores: ErroresRango = {}
  if (!from) errores.from = 'Selecciona la fecha inicial.'
  if (!to) errores.to = 'Selecciona la fecha final.'
  if (from && to && from > to) errores.to = 'La fecha final debe ser igual o posterior a la inicial.'
  else if (from && to && diasEntre(from, to) > KPIS_MAX_RANGE_DAYS) {
    errores.to = `El rango no puede superar ${KPIS_MAX_RANGE_DAYS} días.`
  }
  return errores
}

// Rango por defecto: los últimos 30 días, hoy incluido
const DIAS_POR_DEFECTO = 30

function toIsoDate(fecha: Date) {
  const mes = String(fecha.getMonth() + 1).padStart(2, '0')
  const dia = String(fecha.getDate()).padStart(2, '0')
  return `${fecha.getFullYear()}-${mes}-${dia}`
}

function rangoPorDefecto(): KpisRango {
  const hoy = new Date()
  const desde = new Date(hoy)
  desde.setDate(hoy.getDate() - (DIAS_POR_DEFECTO - 1))
  return { from: toIsoDate(desde), to: toIsoDate(hoy) }
}

interface UseKpisResult {
  data: OtpKpis | null
  isLoading: boolean
  error: string | null
  from: string
  setFrom: (value: string) => void
  to: string
  setTo: (value: string) => void
  // Errores de validación del rango escrito, uno por campo
  erroresRango: ErroresRango
  appliedRange: KpisRango
  aplicar: () => void
  hoy: string
}

export function useKpis(): UseKpisResult {
  const [inicial] = useState(rangoPorDefecto)
  const [from, setFrom] = useState(inicial.from)
  const [to, setTo] = useState(inicial.to)
  const [appliedRange, setAppliedRange] = useState<KpisRango>(inicial)
  const [erroresRango, setErroresRango] = useState<ErroresRango>({})

  const [data, setData] = useState<OtpKpis | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false

    async function cargar() {
      setIsLoading(true)
      setError(null)

      try {
        const resultado = await obtenerKpisRequest(appliedRange)
        console.log('Kpis obtenidos', resultado.totals_erp)
        if (!cancelled) {
          setData(resultado)
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'No se pudieron obtener los indicadores.')
          setData(null)
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false)
        }
      }
    }

    void cargar()

    return () => {
      cancelled = true
    }
  }, [appliedRange])

  const aplicar = useCallback(() => {
    const errores = validarRango(from, to)
    setErroresRango(errores)
    if (errores.from || errores.to) return
    setAppliedRange({ from, to })
  }, [from, to])

  return {
    data,
    isLoading,
    error,
    from,
    setFrom,
    to,
    setTo,
    erroresRango,
    appliedRange,
    aplicar,
    hoy: inicial.to,
  }
}
