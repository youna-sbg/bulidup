-- Local development only. Not part of production migrations or runtime grants.
-- Execute as the migration owner on the local development cluster.
BEGIN;
DROP POLICY IF EXISTS retire_demo_membership ON public.membership;
CREATE POLICY retire_demo_membership ON public.membership FOR UPDATE
  USING (current_user = pg_get_userbyid((SELECT relowner FROM pg_class WHERE oid='public.membership'::regclass))
    AND user_id=current_setting('app.actor',true) AND role_id='owner' AND revoked_at IS NULL)
  WITH CHECK (revoked_at IS NOT NULL);

CREATE OR REPLACE FUNCTION public.local_demo_workspace(target uuid, seed text)
RETURNS TABLE(workspace uuid, fresh boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
  actor text := nullif(current_setting('app.actor',true),'');
  existing uuid;
BEGIN
  IF actor IS NULL OR seed IS NULL OR seed <> 'harbor/1/11025' OR
     inet_client_addr() IS NULL OR NOT (inet_client_addr() <<= '127.0.0.0/8'::inet OR inet_client_addr()='::1'::inet)
    THEN RAISE EXCEPTION 'Local demo only' USING ERRCODE='42501'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(actor,11025));
  PERFORM set_config('app.org','',true);
  SELECT o.id INTO existing FROM public.organization o JOIN public.membership m ON m.org_id=o.id
    WHERE o.demo_owner=actor AND o.demo_retired_at IS NULL AND m.user_id=actor
      AND m.revoked_at IS NULL AND m.role_id='owner';
  IF target IS NULL AND existing IS NOT NULL THEN
    RETURN QUERY SELECT existing,false;
    RETURN;
  END IF;
  IF target IS NOT NULL THEN
    IF existing IS DISTINCT FROM target THEN
      RAISE EXCEPTION 'Invalid demo target' USING ERRCODE='42501';
    END IF;
    PERFORM set_config('app.org',target::text,true);
    PERFORM pg_advisory_xact_lock(hashtextextended(target::text,0));
    UPDATE public.organization SET demo_retired_at=now(),updated_at=now()
      WHERE id=target AND demo_owner=actor AND demo_retired_at IS NULL;
    IF NOT FOUND THEN RAISE EXCEPTION 'Stale demo'; END IF;
    UPDATE public.membership SET revoked_at=now(),updated_at=now()
      WHERE org_id=target AND user_id=actor AND role_id='owner' AND revoked_at IS NULL;
    IF NOT FOUND THEN RAISE EXCEPTION 'Owner required'; END IF;
  END IF;
  workspace:=gen_random_uuid();
  INSERT INTO public.organization(id,name,demo_owner,demo_seed,demo_replaces)
    VALUES(workspace,'LAST PIECE Demo Workspace',actor,seed,target);
  INSERT INTO public.membership(org_id,user_id,role_id) VALUES(workspace,actor,'owner');
  fresh:=true;
  RETURN NEXT;
END;
$$;
REVOKE ALL ON FUNCTION public.local_demo_workspace(uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.local_demo_workspace(uuid,text) TO last_piece_app;
COMMIT;
