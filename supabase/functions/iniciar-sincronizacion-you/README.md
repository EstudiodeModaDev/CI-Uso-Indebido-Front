# iniciar-sincronizacion-you

Endpoint **publico** (sin JWT ni secreto) que dispara la sincronizacion de usuarios de `sincronizacion-you`.

```bash
curl -X POST 'https://PROJECT_REF.supabase.co/functions/v1/iniciar-sincronizacion-you'
```

- `202` → `{ "success": true, "message": "Sincronizacion iniciada", "startedAt": "..." }`. La sincronizacion corre en segundo plano; el resultado queda en `LOG` y en los logs de la funcion.
- `429` (`SYNC_COOLDOWN`) → ya se inicio una sincronizacion hace menos de `PUBLIC_SYNC_COOLDOWN_SECONDS` (default `300`). Trae header `Retry-After`.

## Restricciones por ser publico

- El body se ignora: siempre es un lote real (`dryRun: false`), con `DEFAULT_ROLE_ID` y el cursor guardado en `public.migration_cursor`. Para filtros, `roleId`, `offset` o `dryRun` usa `sincronizacion-you` con `MIGRATION_SECRET`.
- El enfriamiento usa `migration_cursor.updated_at` como candado atomico (no requiere migraciones). Ese campo tambien lo actualiza cada lote terminado, asi que el enfriamiento cuenta desde el ultimo inicio o fin de cualquier lote.
- Usa los mismos secretos que `sincronizacion-you`; opcional `PUBLIC_SYNC_COOLDOWN_SECONDS`.

## Despliegue

```bash
supabase functions deploy iniciar-sincronizacion-you --no-verify-jwt
```
