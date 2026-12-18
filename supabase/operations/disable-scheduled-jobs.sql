-- Stop only this application's named job. Preserve other projects' jobs.
DO $$ DECLARE job record; BEGIN
 FOR job IN SELECT jobid FROM cron.job WHERE jobname='ssi-training-maintenance' LOOP
   PERFORM cron.unschedule(job.jobid);
 END LOOP;
END $$;
