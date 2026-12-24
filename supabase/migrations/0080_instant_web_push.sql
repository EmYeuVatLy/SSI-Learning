-- Browser endpoints are capabilities. Never expose them to the workspace or anonymous clients.
CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;
CREATE SCHEMA IF NOT EXISTS ssi_push;
REVOKE ALL ON SCHEMA ssi_push FROM PUBLIC,anon,authenticated;
CREATE TABLE ssi_push.devices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  session_id uuid UNIQUE NOT NULL REFERENCES auth.sessions(id) ON DELETE CASCADE,
  endpoint text UNIQUE NOT NULL,
  keys jsonb NOT NULL,
  android boolean NOT NULL,
  registered_at timestamptz NOT NULL DEFAULT now(),
  tested_at timestamptz
);
CREATE INDEX ON ssi_push.devices(user_id);
CREATE TABLE ssi_push.pairs (
  token uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid UNIQUE NOT NULL REFERENCES auth.sessions(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL DEFAULT now()+interval '3 minutes'
);
CREATE TABLE ssi_push.queue (
  ticket uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  notification_id uuid NOT NULL REFERENCES public.notifications(id) ON DELETE CASCADE,
  device_id uuid NOT NULL REFERENCES ssi_push.devices(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  attempts int NOT NULL DEFAULT 0,
  dispatched_at timestamptz,
  claimed boolean NOT NULL DEFAULT false,
  UNIQUE(notification_id,device_id)
);
CREATE TABLE ssi_push.config (enabled boolean PRIMARY KEY CHECK(enabled));
-- Enable dispatch explicitly on production only. Test databases never call a public webhook.
CREATE FUNCTION ssi_push.dispatch(p_ticket uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE new_ticket uuid;
BEGIN
  IF NOT EXISTS(SELECT FROM ssi_push.config WHERE enabled) THEN RETURN; END IF;
  UPDATE ssi_push.queue SET ticket=gen_random_uuid(),attempts=attempts+1,dispatched_at=now(),claimed=false
    WHERE ticket=p_ticket RETURNING ticket INTO new_ticket;
  IF NOT FOUND THEN RETURN; END IF;
  PERFORM net.http_post(url:='https://ssi-training.vercel.app/api/push/deliver',
    body:=jsonb_build_object('ticket',new_ticket),timeout_milliseconds:=25000);
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'SSI push dispatch deferred (%)',SQLSTATE;
END $$;
CREATE FUNCTION ssi_push.enqueue() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE t uuid;
BEGIN
  IF NEW.read_at IS NOT NULL THEN RETURN NEW; END IF;
  FOR t IN INSERT INTO ssi_push.queue(notification_id,device_id)
    SELECT NEW.id,d.id FROM ssi_push.devices d WHERE d.user_id=NEW.recipient_id
    ON CONFLICT DO NOTHING RETURNING ticket
  LOOP PERFORM ssi_push.dispatch(t); END LOOP;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'SSI push not queued (%)',SQLSTATE;
  RETURN NEW;
END $$;
CREATE TRIGGER ssi_push_on_notification AFTER INSERT ON public.notifications
  FOR EACH ROW EXECUTE FUNCTION ssi_push.enqueue();

CREATE FUNCTION ssi_push.retry() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE t uuid;
BEGIN
  DELETE FROM ssi_push.pairs WHERE expires_at<now();
  DELETE FROM ssi_push.queue WHERE created_at<now()-interval '20 minutes';
  FOR t IN SELECT ticket FROM ssi_push.queue WHERE attempts<3
    AND (dispatched_at IS NULL OR dispatched_at<now()-interval '90 seconds')
    ORDER BY created_at LIMIT 50 FOR UPDATE SKIP LOCKED
  LOOP PERFORM ssi_push.dispatch(t); END LOOP;
END $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA ssi_push FROM PUBLIC,anon,authenticated;
DO $$ BEGIN
  IF EXISTS(SELECT FROM pg_extension WHERE extname='pg_cron') THEN
    PERFORM cron.schedule('ssi-push-retry','*/2 * * * *','select ssi_push.retry()');
  END IF;
END $$;

-- Only the server can register validated subscriptions or claim a single use delivery ticket.
CREATE FUNCTION public.rpc_phone_push(p_action text,p_input jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  sid uuid := (p_input->>'session')::uuid;
  uid uuid := (p_input->>'user')::uuid;
  token_id uuid := (p_input->>'ticket')::uuid;
  reg ssi_push.devices;
  job ssi_push.queue;
  item public.notifications;
  is_android boolean := p_action='complete';
BEGIN
  IF p_action='claim' THEN
    UPDATE ssi_push.queue SET claimed=true WHERE ticket=token_id AND NOT claimed
      AND created_at>now()-interval '20 minutes' RETURNING * INTO job;
    IF NOT FOUND THEN RETURN NULL; END IF;
    SELECT d.* INTO reg FROM ssi_push.devices d JOIN auth.sessions s ON d.session_id=s.id AND d.user_id=s.user_id
      JOIN public.profiles p ON p.id=d.user_id
      WHERE d.id=job.device_id AND p.account_status='active' AND NOT p.must_change_password
        AND (s.not_after IS NULL OR s.not_after>now());
    SELECT n.* INTO item FROM public.notifications n JOIN public.profiles p ON p.id=n.recipient_id
      WHERE n.id=job.notification_id AND n.recipient_id=reg.user_id AND n.read_at IS NULL
        AND n.target_space=CASE WHEN p.role='learner' THEN 'learner' ELSE 'admin' END
        AND NOT EXISTS(SELECT FROM public.inbox_states i WHERE i.user_id=n.recipient_id AND i.kind='notification' AND i.item_id=n.id);
    IF NOT FOUND THEN DELETE FROM ssi_push.queue WHERE ticket=token_id; RETURN NULL; END IF;
    RETURN jsonb_build_object('endpoint',reg.endpoint,'keys',reg.keys,'android',reg.android,
      'id',item.id,'path',item.link_path);
  ELSIF p_action='finish' THEN
    DELETE FROM ssi_push.queue WHERE ticket=token_id AND claimed RETURNING * INTO job;
    IF FOUND AND p_input->>'gone'='true' THEN DELETE FROM ssi_push.devices WHERE id=job.device_id; END IF;
    RETURN 'true';
  END IF;
  IF is_android THEN
    DELETE FROM ssi_push.pairs WHERE token=token_id AND expires_at>now() RETURNING session_id INTO sid;
    IF NOT FOUND THEN RETURN NULL; END IF;
    SELECT user_id INTO uid FROM auth.sessions WHERE id=sid;
  END IF;
  IF NOT EXISTS (SELECT FROM auth.sessions s JOIN public.profiles p ON p.id=s.user_id
    WHERE s.id=sid AND s.user_id=uid AND (s.not_after IS NULL OR s.not_after>now())
    AND p.account_status='active' AND NOT p.must_change_password) THEN RETURN NULL; END IF;
  CASE p_action
    WHEN 'status' THEN
      RETURN jsonb_build_object('enabled',EXISTS(SELECT FROM ssi_push.devices WHERE session_id=sid
        AND (p_input->>'endpoint' IS NULL OR endpoint=p_input->>'endpoint')));
    WHEN 'pair' THEN
      INSERT INTO ssi_push.pairs(session_id) VALUES(sid) ON CONFLICT(session_id)
        DO UPDATE SET token=excluded.token,expires_at=excluded.expires_at RETURNING token INTO token_id;
      RETURN jsonb_build_object('ticket',token_id);
    WHEN 'subscribe','complete' THEN
      DELETE FROM ssi_push.devices WHERE session_id=sid OR endpoint=p_input->>'endpoint';
      INSERT INTO ssi_push.devices(user_id,session_id,endpoint,keys,android)
        VALUES(uid,sid,p_input->>'endpoint',p_input->'keys',is_android);
      RETURN 'true';
    WHEN 'disable' THEN
      DELETE FROM ssi_push.pairs WHERE session_id=sid;
      DELETE FROM ssi_push.devices WHERE session_id=sid;
      RETURN 'true';
    WHEN 'test' THEN
      UPDATE ssi_push.devices SET tested_at=now() WHERE session_id=sid
        AND (tested_at IS NULL OR tested_at<now()-interval '20 seconds') RETURNING * INTO reg;
      IF NOT FOUND THEN RETURN NULL; END IF;
      RETURN jsonb_build_object('endpoint',reg.endpoint,'keys',reg.keys,'android',reg.android);
    ELSE RAISE EXCEPTION 'Unknown push operation';
  END CASE;
END $$;
REVOKE ALL ON FUNCTION public.rpc_phone_push(text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_phone_push(text,jsonb) TO service_role;
NOTIFY pgrst,'reload schema';
