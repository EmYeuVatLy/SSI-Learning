-- Run intentionally in the target project's SQL Editor as postgres.
-- This is optional operations setup, not part of application schema migrations.
-- It neither exposes a public cron URL nor stores service keys in job text.
CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE SCHEMA IF NOT EXISTS ssi_operations;
REVOKE ALL ON SCHEMA ssi_operations FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION ssi_operations.run_maintenance() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE finalized integer; reminders integer; previous_claims text;
BEGIN
 previous_claims:=current_setting('request.jwt.claims',true);
 PERFORM set_config('request.jwt.claims','{"role":"service_role"}',true);
 finalized:=public.rpc_finalize_expired_quizzes();
 reminders:=public.rpc_send_due_reminders();
 PERFORM set_config('request.jwt.claims',coalesce(previous_claims,''),true);
 RETURN jsonb_build_object('finalizedQuizzes',finalized,'remindersCreated',reminders,'completedAt',now());
END $$;
REVOKE ALL ON FUNCTION ssi_operations.run_maintenance() FROM PUBLIC,anon,authenticated,service_role;
-- The function owner is the privileged operator. Application roles cannot call it.
SELECT cron.schedule('ssi-training-maintenance','*/5 * * * *','SELECT ssi_operations.run_maintenance();');

SELECT jobid,jobname,schedule,active FROM cron.job WHERE jobname='ssi-training-maintenance';
