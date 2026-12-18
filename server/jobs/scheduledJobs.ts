import type { AppEnvBindings } from '../env.ts';
import { createAdminClient } from '../supabase.ts';

/** Independent cron entry point. Database procedures own locks and delivery idempotency. */
export async function runScheduledMaintenance(env: AppEnvBindings) {
  const db = createAdminClient(env);
  const finalized = await db.rpc('rpc_finalize_expired_quizzes');
  if (finalized.error) throw new Error('Không chốt được bài hết giờ: '+finalized.error.message);
  const reminders = await db.rpc('rpc_send_due_reminders');
  if (reminders.error) throw new Error('Không gửi được nhắc hạn: '+reminders.error.message);
  return {finalizedQuizzes: finalized.data ?? 0, remindersCreated: reminders.data ?? 0, completedAt: new Date().toISOString()};
}
