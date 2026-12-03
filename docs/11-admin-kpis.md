# 11 · Administración: tablero de KPIs (control interno)

Tablero de indicadores de uso de los códigos OTP en un rango de fechas: ventas, redención, estado y causa de cierre de los códigos, tendencia diaria, uso por tienda, personas con más códigos y facturas que el ERP aún no encuentra.

- **Ruta:** `/admin/kpis`
- **Acceso:** requiere rol `CONTROL_INTERNO` (enlace **KPIs** en la barra de cuenta de `AuthLayout`)
- Se carga con `React.lazy`. Usa `AuthLayout` con `hideBrandPanel` para ocupar todo el ancho.
- Datos reales desde `GET /otp/kpis` (sin mockup).

## Archivos

| Archivo | Responsabilidad |
| --- | --- |
| [components/Admin/TableroKpis.tsx](../src/components/Admin/TableroKpis.tsx) | Página: filtro de rango, tarjetas KPI y orden de las secciones |
| [components/Admin/KpisSecciones.tsx](../src/components/Admin/KpisSecciones.tsx) | Cierre de códigos, tiendas que anulan, uso por tienda, personas, conciliación con el ERP y facturas; paginación de 20 y selector de pestañas compartidos |
| [components/Admin/KpisGraficos.tsx](../src/components/Admin/KpisGraficos.tsx) | Gráficos en SVG propio: dona de estados y tendencia diaria |
| [components/Admin/TableroKpis.css](../src/components/Admin/TableroKpis.css) | Estilos y colores de los gráficos (`--kpis-color-*`) |
| [Funcionalidades/kpis/hooks/useKpis.ts](../src/Funcionalidades/kpis/hooks/useKpis.ts) | Rango escrito y aplicado, validación por campo, carga y error |
| [Funcionalidades/kpis/hooks/useExportarTablero.ts](../src/Funcionalidades/kpis/hooks/useExportarTablero.ts) | Exportación a Excel de todo el tablero (toasts) |
| [Funcionalidades/kpis/services/kpis.service.ts](../src/Funcionalidades/kpis/services/kpis.service.ts) | `obtenerKpisRequest` (`GET /otp/kpis`), `KPIS_MAX_RANGE_DAYS`, `exportTableroToExcel` |
| [Funcionalidades/kpis/utils/kpis.utils.ts](../src/Funcionalidades/kpis/utils/kpis.utils.ts) | Formato de números, porcentajes, fechas y minutos; reglas compartidas por el tablero y el Excel (etiquetas de cierre, señales, valor ERP y diferencia por factura) |
| [Funcionalidades/code/utils/otp.utils.ts](../src/Funcionalidades/code/utils/otp.utils.ts) | `formatCop` (montos COP; 0 se muestra como `$ 0`) |
| [models/kpis.ts](../src/models/kpis.ts) | `OtpKpis`, `StoreUsage`, `StoreAnnulment`, `PersonUsage`, `InvoiceNotFound`, `OtpClosureReason`, `KpisRango` |

## Filtro de rango

| Campo | Enviado como | Notas |
| --- | --- | --- |
| Desde | `from` | `AAAA-MM-DD`, inclusive |
| Hasta | `to` | `AAAA-MM-DD`, inclusive; no puede ser posterior a hoy |

- Por defecto: **últimos 30 días** (hoy incluido). Se cargan al abrir la pantalla.
- El rango se aplica **solo al pulsar "Aplicar"**.
- Validación antes de pedir (misma regla que el backend): fecha vacía → error bajo ese campo; *Desde* posterior a *Hasta* o rango de más de **366 días** → error bajo *Hasta*. Los errores usan `aria-invalid` y `aria-describedby`.
- Mientras se recarga, el contenido anterior se mantiene atenuado (sin saltos de layout) y el botón muestra "Cargando...". En la primera carga se muestra "Cargando indicadores...".
- Las peticiones obsoletas se descartan (`cancelled`), como en el tablero de códigos.

## Errores del backend

`api.service` lanza un `Error` con el `message` del cuerpo de la respuesta; el hook lo muestra en rojo sobre el contenido (como el tablero de códigos).

| Estado | `code` | Cuándo | Mensaje mostrado |
| --- | --- | --- | --- |
| 400 | `OTP_KPIS_INVALID_RANGE` | `from > to` o rango > 366 días (no debería llegar: el filtro lo valida antes) | El del backend, p. ej. "La fecha inicial no puede ser posterior a la final." |
| 500 | `OTP_KPIS_LOOKUP_FAILED` | Falla la consulta de indicadores | "No fue posible consultar los indicadores de códigos." |
| 401/403 | — | Sesión vencida o sin rol | El del backend |

## Contenido

| Sección | Campos | Notas |
| --- | --- | --- |
| Resumen (tarjetas) | `totals.*`, `invoicesNotFound.total` | Venta total (destacada), códigos redimidos (de N generados), tasa de redención, ticket promedio, tiempo promedio a redención, reportes de uso indebido y **facturas no encontradas en el ERP** (estado actual, no depende del rango; `—` si no viene) |
| Estado de los códigos (dona) | `statusBreakdown` | Redimidos, expirados, pendientes, bloqueados y anulados, con cantidad y % sobre el total. La leyenda es también la tabla de datos |
| Tendencia diaria (líneas) | `daily` | Generados vs redimidos en un solo eje. Tooltip al pasar el mouse o con las flechas del teclado; "Ver datos por día" abre la tabla (incluye ventas) |
| ¿Por qué se cierran los códigos? | `closureReasons`, `annulmentTiming`, `stores.topAnnulling` | Texto resumen, una barra por causal (% sobre los cerrados), tres cifras comparadas (anulados por generación inmediata < `thresholdSeconds`, anulados dentro de su vigencia, expirados por tiempo) y la tabla **Tiendas que anulan** (todas, 20 por página): anulados, inmediatos, generados y % de anulación |
| Tiendas | `stores` | Cobertura `storesWithUsage` / `activeStores`, tabla **Uso por tienda** con todas las tiendas y selector **Más uso | Menos uso** (generados, redimidos, ventas; 20 por página; "Menos uso" solo cuenta tiendas con ≥ 1 código generado) y lista con contador de tiendas sin uso (scroll propio si son muchas) |
| Personas con códigos generados | `persons.top` | Todas, de más a menos códigos, 20 por página: nombre, documento, generados, redimidos, anulados y tiendas distintas, con columna **Señales** |
| Facturas no encontradas en el ERP | `invoicesNotFound` | Estado actual. # factura, cédula, nombre, tienda, valor, redimido el, **última validación**, intentos y origen. 20 por página en el cliente |

Etiquetas de `OtpClosureReason`: `REDIMIDO` → Redimido, `ANULADO_NUEVO_CODIGO` → Anulado por nuevo código, `EXPIRADO_TIEMPO` → Expirado por tiempo, `BLOQUEADO_INTENTOS` → Bloqueado por intentos. Origen de validación: `SINCRONIZACION` → Sincronización, `CONSULTA` → Consulta.

### Señales en personas

Criterios de lectura del front (constantes en `kpis.utils.ts`, usadas también en el Excel), no una regla del backend:

- **Muchos anulados**: 3 o más anulados y al menos el 30 % de los códigos de la persona.
- **Varias tiendas**: códigos generados en 3 o más tiendas distintas.

La señal se muestra con una etiqueta de texto y la cifra en negrita y en color de alerta (no depende solo del color). El texto sobre la tabla explica los criterios y cuántas personas tienen alguna señal.

### Campos opcionales

`persons`, `stores.topAnnulling` e `invoicesNotFound` se leen como opcionales: si el backend aún no los envía, cada sección muestra *"Esta información aún no está disponible."* y la tarjeta de facturas muestra `—`.

## Contrato

```
GET /otp/kpis?from=AAAA-MM-DD&to=AAAA-MM-DD   →   OtpKpis
```

La forma exacta está en [models/kpis.ts](../src/models/kpis.ts) y coincide con `src/otp/interfaces/otp-kpis.interface.ts` del backend. `redemptionRate` y `annulmentRate` son proporciones 0–1. Las listas llegan ya ordenadas (`stores.top`: todas, más uso primero; `stores.topAnnulling` y `persons.top`: todas; `stores.bottom`: 5 con menos uso, ya no se usa; `invoicesNotFound.items`: todas, `lastCheckedAt` descendente).

## Exportación a Excel (todo el tablero)

Botón **Exportar a Excel** junto al rango aplicado (contorneado, como Anterior/Siguiente; deshabilitado mientras carga o sin datos). `exportTableroToExcel` genera `tablero-kpis-<desde>_a_<hasta>.xlsx` con una hoja por bloque y todas las filas recibidas: **Resumen** (incluye la conciliación con el ERP si viene `totals_erp`), **Estado de los códigos**, **Cierre de códigos**, **Diario**, **Tiendas**, **Tiendas que anulan**, **Tiendas sin uso**, **Personas** (con señales), **Facturas no encontradas** y **Facturas en el ERP** (valor ERP, valor BD y diferencia). Montos y cantidades van como números; los porcentajes como número con un decimal.

## Gráficos y accesibilidad

- SVG propio, sin librerías de gráficos (el proyecto no tiene ninguna).
- Colores por estado desde los tokens del tema (`--color-success`, `--color-warning`, `--color-primary`, `--color-danger`, `--color-text-muted`) en un orden fijo validado para daltonismo; en modo oscuro expirado, pendiente y anulado usan pasos propios definidos en `TableroKpis.css`.
- La identidad nunca depende solo del color: leyendas con nombre, cantidades y porcentajes visibles, y tablas de datos.
- En móvil (≤ 600px) las tablas se apilan por fila, cada valor con su etiqueta, sin scroll horizontal de página.
