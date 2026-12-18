import type {SupabaseClient} from '@supabase/supabase-js';
import type {Database} from './database.types.ts';
export const readSubmissions=(db:SupabaseClient)=>(db as SupabaseClient<Database>).rpc('rpc_read_submissions');
export const readQuizAttempts=(db:SupabaseClient)=>(db as SupabaseClient<Database>).rpc('rpc_read_quiz_attempts');
export const readQuizAnswers=(db:SupabaseClient)=>(db as SupabaseClient<Database>).rpc('rpc_read_quiz_answers');
