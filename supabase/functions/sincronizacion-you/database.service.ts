import type {
  ManagedUserRow,
  PersonaRow,
  UsuarioRolRow,
  UsuarioRow,
} from "./types.ts";
import { DatabaseError } from "./types.ts";
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";

// PostgREST devuelve un embed como objeto o arreglo según la relación.
function firstOrNull(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value[0] ?? null;
  }
  return value ?? null;
}

export class DatabaseService {
  constructor(private readonly supabase: SupabaseClient) {}

  async findPersonaByDocument(numeroDocumento: string): Promise<PersonaRow | null> {
    const { data, error } = await this.supabase
      .from("PERSONAS")
      .select("*")
      .eq("numero_documento", numeroDocumento)
      .maybeSingle();

    if (error) {
      throw new DatabaseError(`No se pudo consultar PERSONAS: ${error.message}`);
    }

    return data as PersonaRow | null;
  }

  async findPersonaById(personaId: string): Promise<PersonaRow | null> {
    const { data, error } = await this.supabase
      .from("PERSONAS")
      .select("*")
      .eq("id", personaId)
      .maybeSingle();

    if (error) {
      throw new DatabaseError(`No se pudo consultar PERSONAS por id: ${error.message}`);
    }

    return data as PersonaRow | null;
  }

  async createPersona(payload: Record<string, unknown>): Promise<PersonaRow> {
    const { data, error } = await this.supabase.from("PERSONAS").insert(payload).select("*").single();
    if (error) {
      throw new DatabaseError(`No se pudo crear PERSONAS: ${error.message}`);
    }
    return data as PersonaRow;
  }

  async updatePersona(id: string, payload: Record<string, unknown>): Promise<PersonaRow> {
    const { data, error } = await this.supabase
      .from("PERSONAS")
      .update(payload)
      .eq("id", id)
      .select("*")
      .single();

    if (error) {
      throw new DatabaseError(`No se pudo actualizar PERSONAS: ${error.message}`);
    }
    return data as PersonaRow;
  }

  async deletePersona(id: string): Promise<void> {
    const { error } = await this.supabase.from("PERSONAS").delete().eq("id", id);
    if (error) {
      throw new DatabaseError(`No se pudo eliminar PERSONAS: ${error.message}`);
    }
  }

  async findUsuarioByPersonaId(personaId: string): Promise<UsuarioRow | null> {
    const { data, error } = await this.supabase
      .from("USUARIOS")
      .select("*")
      .eq("id_persona", personaId)
      .maybeSingle();

    if (error) {
      throw new DatabaseError(`No se pudo consultar USUARIOS por persona: ${error.message}`);
    }
    return data as UsuarioRow | null;
  }

  async findUsuarioByAuthUserId(authUserId: string): Promise<UsuarioRow | null> {
    const { data, error } = await this.supabase
      .from("USUARIOS")
      .select("*")
      .eq("auth_user_id", authUserId)
      .maybeSingle();

    if (error) {
      throw new DatabaseError(`No se pudo consultar USUARIOS por auth_user_id: ${error.message}`);
    }
    return data as UsuarioRow | null;
  }

  async createUsuario(payload: Record<string, unknown>): Promise<UsuarioRow> {
    const { data, error } = await this.supabase.from("USUARIOS").insert(payload).select("*").single();
    if (error) {
      throw new DatabaseError(`No se pudo crear USUARIOS: ${error.message}`);
    }
    return data as UsuarioRow;
  }

  async updateUsuario(id: number, payload: Record<string, unknown>): Promise<UsuarioRow> {
    const { data, error } = await this.supabase
      .from("USUARIOS")
      .update(payload)
      .eq("id", id)
      .select("*")
      .single();

    if (error) {
      throw new DatabaseError(`No se pudo actualizar USUARIOS: ${error.message}`);
    }
    return data as UsuarioRow;
  }

  async deleteUsuario(id: number): Promise<void> {
    const { error } = await this.supabase.from("USUARIOS").delete().eq("id", id);
    if (error) {
      throw new DatabaseError(`No se pudo eliminar USUARIOS: ${error.message}`);
    }
  }

  async findRoleAssignment(idUsuario: number, idRol: number): Promise<UsuarioRolRow | null> {
    const { data, error } = await this.supabase
      .from("USUARIOS_ROLES")
      .select("*")
      .eq("id_usuario", idUsuario)
      .eq("id_rol", idRol)
      .maybeSingle();

    if (error) {
      throw new DatabaseError(`No se pudo consultar USUARIOS_ROLES: ${error.message}`);
    }
    return data as UsuarioRolRow | null;
  }

  async createRoleAssignment(payload: Record<string, unknown>): Promise<UsuarioRolRow> {
    const { data, error } = await this.supabase
      .from("USUARIOS_ROLES")
      .insert(payload)
      .select("*")
      .single();

    if (error) {
      throw new DatabaseError(`No se pudo crear USUARIOS_ROLES: ${error.message}`);
    }
    return data as UsuarioRolRow;
  }

  async updateRoleAssignment(idUsuarioRol: number, payload: Record<string, unknown>): Promise<UsuarioRolRow> {
    const { data, error } = await this.supabase
      .from("USUARIOS_ROLES")
      .update(payload)
      .eq("id_usuario_rol", idUsuarioRol)
      .select("*")
      .single();

    if (error) {
      throw new DatabaseError(`No se pudo actualizar USUARIOS_ROLES: ${error.message}`);
    }
    return data as UsuarioRolRow;
  }

  /**
   * Asignaciones ACTIVAS de un rol con su usuario y persona. Paginado porque
   * PostgREST corta en 1000 filas.
   */
  async findActiveAssignmentsWithUser(idRol: number): Promise<ManagedUserRow[]> {
    const pageSize = 1000;
    const rows: ManagedUserRow[] = [];

    for (let from = 0; ; from += pageSize) {
      const { data, error } = await this.supabase
        .from("USUARIOS_ROLES")
        .select(
          `
          id_usuario_rol,
          USUARIOS!inner (
            id,
            correo,
            estado,
            auth_user_id,
            PERSONAS!usuarios_id_persona_fkey (
              id,
              numero_documento,
              nombres,
              apellidos,
              correo,
              estado
            )
          )
        `,
        )
        .eq("id_rol", idRol)
        .eq("estado", "ACTIVO")
        .order("id_usuario_rol", { ascending: true })
        .range(from, from + pageSize - 1);

      if (error) {
        throw new DatabaseError(`No se pudo consultar USUARIOS_ROLES con usuario: ${error.message}`);
      }

      const page = (data ?? []) as unknown as Array<{
        id_usuario_rol: number;
        USUARIOS: unknown;
      }>;

      for (const row of page) {
        const usuario = firstOrNull(row.USUARIOS) as
          | (ManagedUserRow["usuario"] & { PERSONAS: unknown })
          | null;
        if (!usuario) {
          continue;
        }

        rows.push({
          idUsuarioRol: row.id_usuario_rol,
          usuario: {
            id: usuario.id,
            correo: usuario.correo,
            estado: usuario.estado,
            auth_user_id: usuario.auth_user_id,
          },
          persona: firstOrNull(usuario.PERSONAS) as ManagedUserRow["persona"],
        });
      }

      if (page.length < pageSize) {
        return rows;
      }
    }
  }

  /**
   * De los usuarios dados, los que tienen algún rol ACTIVO distinto al indicado.
   */
  async findUserIdsWithOtherActiveRoles(userIds: number[], excludedRoleId: number): Promise<Set<number>> {
    const result = new Set<number>();
    const chunkSize = 200;

    for (let i = 0; i < userIds.length; i += chunkSize) {
      const chunk = userIds.slice(i, i + chunkSize);
      const { data, error } = await this.supabase
        .from("USUARIOS_ROLES")
        .select("id_usuario")
        .in("id_usuario", chunk)
        .eq("estado", "ACTIVO")
        .neq("id_rol", excludedRoleId);

      if (error) {
        throw new DatabaseError(`No se pudo consultar otros roles de USUARIOS_ROLES: ${error.message}`);
      }

      for (const row of (data ?? []) as Array<{ id_usuario: number | null }>) {
        if (row.id_usuario !== null) {
          result.add(row.id_usuario);
        }
      }
    }

    return result;
  }

  async insertLog(payload: Record<string, unknown>): Promise<void> {
    const { error } = await this.supabase.from("LOG").insert(payload);
    if (error) {
      throw new DatabaseError(`No se pudo escribir en LOG: ${error.message}`);
    }
  }

  async getCursorOffset(): Promise<number> {
    const { data, error } = await this.supabase
      .from("migration_cursor")
      .select("next_offset")
      .eq("id", 1)
      .maybeSingle();

    if (error) {
      throw new DatabaseError(`No se pudo consultar migration_cursor: ${error.message}`);
    }

    return typeof data?.next_offset === "number" && data.next_offset >= 0 ? data.next_offset : 0;
  }

  async setCursorOffset(nextOffset: number): Promise<void> {
    const { error } = await this.supabase
      .from("migration_cursor")
      .upsert({
        id: 1,
        next_offset: nextOffset,
        updated_at: new Date().toISOString(),
      });

    if (error) {
      throw new DatabaseError(`No se pudo actualizar migration_cursor: ${error.message}`);
    }
  }
}
