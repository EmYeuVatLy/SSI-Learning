CREATE FUNCTION public.rpc_operator_health() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE job jsonb:=NULL;BEGIN
 IF auth.role()<>'service_role' THEN RAISE EXCEPTION 'FORBIDDEN';END IF;
 IF to_regclass('cron.job') IS NOT NULL AND to_regclass('cron.job_run_details') IS NOT NULL THEN
 EXECUTE $q$SELECT jsonb_build_object('active',j.active,'schedule',j.schedule,'lastStatus',d.status,'lastFinishedAt',d.end_time) FROM cron.job j LEFT JOIN LATERAL(SELECT status,end_time FROM cron.job_run_details WHERE jobid=j.jobid ORDER BY start_time DESC LIMIT 1)d ON true WHERE j.jobname='ssi-training-maintenance' LIMIT 1$q$ INTO job;
 END IF;
 RETURN jsonb_build_object('checkedAt',clock_timestamp(),'databaseBytes',pg_database_size(current_database()),'storageBytes',(SELECT coalesce(sum((metadata->>'size')::bigint),0) FROM storage.objects),'storageObjects',(SELECT count(*) FROM storage.objects),'cron',job,'egressMeasured',false);
END $$;
REVOKE ALL ON FUNCTION public.rpc_operator_health() FROM PUBLIC,anon,authenticated;GRANT EXECUTE ON FUNCTION public.rpc_operator_health() TO service_role;
