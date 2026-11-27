# 12 · Preguntas frecuentes

Página pública con las dudas más comunes sobre el beneficio de descuentos: uso del descuento, código de verificación y soporte.

- **Ruta:** `/preguntas-frecuentes`
- **Acceso:** pública, no requiere sesión (no pasa por `ProtectedRoute`)
- **Cómo se llega:** enlace **Preguntas frecuentes** en la pantalla de login, junto a "¿Olvidaste tu contraseña?". La página tiene un enlace **Volver al inicio de sesión**.

## Archivos

| Archivo | Responsabilidad |
| --- | --- |
| [components/PreguntasFrecuentes/PreguntasFrecuentes.tsx](../src/components/PreguntasFrecuentes/PreguntasFrecuentes.tsx) | Página: `AuthLayout` con panel de marca, grupos de preguntas y pie |
| [components/PreguntasFrecuentes/PreguntasFrecuentes.css](../src/components/PreguntasFrecuentes/PreguntasFrecuentes.css) | Estilos (tokens de [index.css](../src/index.css)) |
| [components/PreguntasFrecuentes/preguntasFrecuentes.data.ts](../src/components/PreguntasFrecuentes/preguntasFrecuentes.data.ts) | Contenido: grupos, preguntas y respuestas |

## Contenido

Las preguntas están en `PREGUNTAS_FRECUENTES`, agrupadas por tema (`titulo` + `preguntas`). Cada pregunta tiene:

- `respuesta`: texto único, o
- `casos`: respuestas distintas según el tipo de usuario (`titulo` + `texto`). Hoy lo usa la pregunta de datos desactualizados (Personal EDM / socios comerciales).

Para agregar, quitar o editar una pregunta solo se cambia ese archivo.

## Comportamiento

- Cada pregunta es un `<details>/<summary>` nativo: se abre y cierra con clic, **Enter** o **Espacio**, y muestra `+` / `−` según su estado.
- Todas inician cerradas.
- Sin sesión no se muestra la barra de cuenta; con sesión se ve igual que en las demás pantallas.
