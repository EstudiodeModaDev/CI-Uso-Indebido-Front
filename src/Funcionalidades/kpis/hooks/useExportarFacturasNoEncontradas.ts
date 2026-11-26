import { useCallback, useState } from 'react'
import toast from 'react-hot-toast'
import type { InvoiceNotFound } from '../../../models/kpis'
import { exportFacturasNoEncontradasToExcel } from '../services/kpis.service'

interface UseExportarFacturasNoEncontradasResult {
  isExporting: boolean
  // total: facturas sin encontrar en el ERP; puede ser mayor que las filas recibidas (máx. 200)
  exportar: (rows: InvoiceNotFound[], total: number) => void
}

export function useExportarFacturasNoEncontradas(): UseExportarFacturasNoEncontradasResult {
  const [isExporting, setIsExporting] = useState(false)

  const exportar = useCallback((rows: InvoiceNotFound[], total: number) => {
    if (rows.length === 0) {
      toast.error('No hay facturas para exportar.')
      return
    }

    setIsExporting(true)
    try {
      exportFacturasNoEncontradasToExcel(rows)
      toast.success(
        total > rows.length
          ? `Se exportaron las ${rows.length} facturas más recientes de ${total}.`
          : `${rows.length} factura(s) exportada(s).`,
      )
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo exportar el archivo.')
    } finally {
      setIsExporting(false)
    }
  }, [])

  return { isExporting, exportar }
}
