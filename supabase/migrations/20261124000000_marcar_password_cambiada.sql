-- Marca que el usuario autenticado ya cambió su contraseña.
--
-- El front no puede depender de un UPDATE directo sobre "USUARIOS": con RLS, si la
-- política no permite editar la fila, Supabase no da error y actualiza 0 filas, y el
-- usuario queda obligado a cambiar la contraseña en cada ingreso.
--
-- Esta función corre con los permisos de su dueño (security definer), pero solo
-- toca la fila del propio usuario (auth.uid()) y solo esas dos columnas, así que no
-- hace falta dar a "authenticated" permiso general de UPDATE sobre "USUARIOS".

create or replace function public.marcar_password_cambiada()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'No hay una sesion activa';
  end if;

  update public."USUARIOS"
  set requiere_cambio_password = false,
      fecha_actualizacion = now()
  where auth_user_id::text = auth.uid()::text;

  if not found then
    raise exception 'No se encontro el usuario de la sesion';
  end if;
end;
$$;

revoke all on function public.marcar_password_cambiada() from public, anon;
grant execute on function public.marcar_password_cambiada() to authenticated;
