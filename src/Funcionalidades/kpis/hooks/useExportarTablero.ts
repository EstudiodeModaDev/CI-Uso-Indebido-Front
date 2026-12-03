import { useCallback, useState } from 'react'
import toast from 'react-hot-toast'
import type { OtpKpis } from '../../../models/kpis'
import { exportTableroToExcel } from '../services/kpis.service'

interface UseExportarTableroResult {
  isExporting: boolean
  // Exporta todo lo que muestra el tablero para el rango cargado: una hoja por bloque
  exportar: (data: OtpKpis) => void
}

export function useExportarTablero(): UseExportarTableroResult {
  const [isExporting, setIsExporting] = useState(false)

  const exportar = useCallback((data: OtpKpis) => {
    setIsExporting(true)
    // Generar el libro bloquea el hilo: se espera un cuadro para que se pinte "Exportando..."
    requestAnimationFrame(() => {
      setTimeout(() => {
        try {
          exportTableroToExcel(data)
          toast.success('Tablero exportado a Excel.')
        } catch (err) {
          toast.error(err instanceof Error ? err.message : 'No se pudo exportar el archivo.')
        } finally {
          setIsExporting(false)
        }
      }, 0)
    })
  }, [])

  return { isExporting, exportar }
}
