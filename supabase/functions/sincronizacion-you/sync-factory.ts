import { createClient } from "npm:@supabase/supabase-js@2";
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { AuthService } from "./auth.service.ts";
import { DatabaseService } from "./database.service.ts";
import { GraphService } from "./graph.service.ts";
import { LogService } from "./log.service.ts";
import { NotificationService } from "./notification.service.ts";
import { ReconcileService } from "./reconcile.service.ts";
import { SyncService } from "./sync.service.ts";
import type { EnvConfig } from "./types.ts";

export function createAdminClient(config: EnvConfig): SupabaseClient {
  return createClient(config.supabaseUrl, config.supabaseServiceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

export function createNotificationService(
  config: EnvConfig,
  supabase: SupabaseClient,
  graphService: GraphService = new GraphService(config),
): NotificationService {
  return new NotificationService(
    graphService,
    new LogService(new DatabaseService(supabase)),
    config.reconcileNotifyFrom,
    config.reconcileNotifyTo,
  );
}

/** Arma el SyncService con todas sus dependencias. */
export function createSyncService(
  config: EnvConfig,
  supabase: SupabaseClient = createAdminClient(config),
): SyncService {
  const databaseService = new DatabaseService(supabase);
  const logService = new LogService(databaseService);
  const authService = new AuthService(supabase, config);
  const graphService = new GraphService(config);
  const notificationService = createNotificationService(config, supabase, graphService);
  const reconcileService = new ReconcileService(
    graphService,
    authService,
    databaseService,
    logService,
    notificationService,
  );
  return new SyncService(
    graphService,
    authService,
    databaseService,
    logService,
    reconcileService,
    config.reconcileMaxDisablePercent,
  );
}
