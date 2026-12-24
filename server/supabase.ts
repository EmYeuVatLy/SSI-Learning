import {asJson} from './json.ts';
import type {Database} from './database.types.ts';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { AppEnvBindings } from './env.ts';

export function createAnonClient(env: AppEnvBindings): SupabaseClient<Database> {
  if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) {
    throw new Error('BACKEND_NOT_CONFIGURED');
  }
  return createClient<Database>(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

/**
 * RLS-enforced client bound to the verified user's JWT access token.
 * Normal routes MUST use this client rather than bypassing RLS.
 */
export function createUserClient(env: AppEnvBindings, accessToken: string): SupabaseClient<Database> {
  if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) {
    throw new Error('BACKEND_NOT_CONFIGURED');
  }
  return createClient<Database>(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

/**
 * Service-role client strictly restricted to:
 * - auth_login_aliases lookup
 * - auth_rate_limits updates
 * - admin account provisioning / password reset
 * - background expired-quiz finalizer / delivery ledger
 * - isolated push subscriptions and one-use delivery tickets
 * - append-only audit_logs writes
 */
export function createAdminClient(env: AppEnvBindings): SupabaseClient<Database> {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error('BACKEND_NOT_CONFIGURED');
  }
  return createClient<Database>(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

export async function appendAuditLog(
  env: AppEnvBindings,
  entry: {
    actorId: string | null;
    action: string;
    entityType: string;
    entityId: string;
    beforeData?: unknown;
    afterData?: unknown;
    reason?: string;
  }
): Promise<void> {
  try {
    const admin = createAdminClient(env);
    await admin.from('audit_logs').insert({
      actor_id: entry.actorId,
      action: entry.action,
      entity_type: entry.entityType,
      entity_id: entry.entityId,
      before_data: asJson(entry.beforeData),
      after_data: asJson(entry.afterData),
      reason: entry.reason ?? '',
    });
  } catch {
    // Never leak secrets or crash main business response if audit logging errors transiently
  }
}
