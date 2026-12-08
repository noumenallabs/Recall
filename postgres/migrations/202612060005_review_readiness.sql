BEGIN;

CREATE TABLE gate.draft_packet_entries (
 packet_key text NOT NULL,
 record_key text NOT NULL,
 item_id uuid NOT NULL REFERENCES gate.items,
 version_id uuid NOT NULL,
 imported_by uuid NOT NULL REFERENCES gate.members,
 imported_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(packet_key,record_key), UNIQUE(item_id), UNIQUE(record_key),
 FOREIGN KEY(item_id,version_id) REFERENCES gate.versions(item_id,id)
);
CREATE TRIGGER draft_packet_entries_immutable BEFORE UPDATE OR DELETE ON gate.draft_packet_entries
 FOR EACH ROW EXECUTE FUNCTION gate.no_mutation();
REVOKE ALL ON TABLE gate.draft_packet_entries FROM PUBLIC, authenticated, anon, recall_web, recall_auth_runtime, recall_agent, recall_lead, recall_student;

-- One all-or-nothing packet. Re-running the same packet is safe, but replacing
-- an exact version is never an import operation. No review or publishing grants.
CREATE FUNCTION study_api.import_draft_packet(p_key text, p_entries jsonb)
 RETURNS TABLE(inserted int, unchanged int)
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,gate AS $$
DECLARE entry jsonb; payload jsonb; v_record_key text; k uuid; v uuid;
 old_kind text; old_tier text; old_body jsonb;
BEGIN
 IF gate.role_of() IS DISTINCT FROM 'agent_service' THEN
  RAISE EXCEPTION 'not permitted' USING ERRCODE='42501';
 END IF;
 IF p_key IS NULL OR p_key !~ '^[a-z0-9][a-z0-9-]{2,79}$'
  OR jsonb_typeof(p_entries) IS DISTINCT FROM 'array'
  OR pg_column_size(p_entries)>2000000 THEN
  RAISE EXCEPTION 'invalid draft packet' USING ERRCODE='22023';
 END IF;
 IF jsonb_array_length(p_entries) NOT BETWEEN 1 AND 300 OR
  (SELECT count(DISTINCT x->'body'->>'itemId') FROM jsonb_array_elements(p_entries) x)
   <>jsonb_array_length(p_entries) THEN
  RAISE EXCEPTION 'duplicate, missing or out-of-range entries' USING ERRCODE='22023';
 END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('recall/batch/'||p_key,20261206));
 inserted:=0; unchanged:=0;
 FOR entry IN SELECT * FROM jsonb_array_elements(p_entries) LOOP
  payload:=entry->'body'; v_record_key:=payload->>'itemId';
  IF v_record_key IS NULL OR v_record_key !~ '^[A-Za-z0-9][A-Za-z0-9-]{1,79}$'
   OR coalesce(entry->>'kind','') NOT IN ('note','question')
   OR coalesce(entry->>'tier','') NOT IN ('A','B','C')
   OR nullif(btrim(payload->>'title'),'') IS NULL
   OR jsonb_typeof(payload->'anchors') IS DISTINCT FROM 'array' THEN
   RAISE EXCEPTION 'invalid individual draft' USING ERRCODE='22023';
  END IF;
  SELECT i.kind,i.tier,x.body INTO old_kind,old_tier,old_body FROM gate.draft_packet_entries e
   JOIN gate.items i ON i.id=e.item_id JOIN gate.versions x ON x.id=e.version_id
   WHERE e.packet_key=p_key AND e.record_key=v_record_key;
  IF FOUND THEN
   IF old_body IS DISTINCT FROM payload OR old_kind IS DISTINCT FROM entry->>'kind' OR old_tier IS DISTINCT FROM entry->>'tier' THEN
    RAISE EXCEPTION 'packet record has changed; use a reviewed revision workflow' USING ERRCODE='55000';
   END IF;
   unchanged:=unchanged+1;
  ELSE
   SELECT study_api.draft(entry->>'kind',entry->>'tier','normal',payload) INTO k;
   SELECT current_version_id INTO STRICT v FROM gate.items WHERE id=k;
   INSERT INTO gate.draft_packet_entries VALUES(p_key,v_record_key,k,v,gate.actor(),clock_timestamp());
   inserted:=inserted+1;
  END IF;
 END LOOP;
 IF inserted>0 AND unchanged>0 THEN
  RAISE EXCEPTION 'existing packet membership cannot be expanded; use a different packet key' USING ERRCODE='55000';
 END IF;
 IF (SELECT count(*) FROM gate.draft_packet_entries e WHERE e.packet_key=p_key)<>jsonb_array_length(p_entries) THEN
  RAISE EXCEPTION 'existing packet membership cannot be reduced' USING ERRCODE='55000';
 END IF;
 RETURN NEXT;
END;
$$;

CREATE FUNCTION study_api.can_view_readiness() RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,gate AS $$
 SELECT EXISTS(SELECT 1 FROM gate.members m JOIN recall_auth."user" u ON u.id=m.user_id
  WHERE m.user_id=gate.actor() AND m.role='lead_reviewer' AND m.credential_verified_at IS NOT NULL AND u."disabledAt" IS NULL)
$$;

-- Exact current version and rights-attestation counts only. No clinical bodies,
-- reviewer identities, planted exercises or held-out content leave this RPC.
CREATE FUNCTION study_api.release_readiness()
 RETURNS TABLE(notes int, questions int, in_review int, rejected int, approved int,
  missing_rights int, eligible int, released int, verified_reviewers int)
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,gate AS $$
BEGIN
 IF NOT study_api.can_view_readiness() THEN
  RAISE EXCEPTION 'verified medical lead required' USING ERRCODE='42501';
 END IF;
 RETURN QUERY SELECT
  count(*) FILTER(WHERE i.kind='note')::int,
  count(*) FILTER(WHERE i.kind='question')::int,
  count(*) FILTER(WHERE s.status='in_review')::int,
  count(*) FILTER(WHERE s.status='rejected')::int,
  count(*) FILTER(WHERE s.status='approved')::int,
  count(*) FILTER(WHERE s.status='approved' AND a.version_id IS NULL)::int,
  count(*) FILTER(WHERE s.status='approved' AND a.version_id IS NOT NULL)::int,
  count(*) FILTER(WHERE s.status='approved' AND a.version_id IS NOT NULL AND ri.version_id IS NOT NULL)::int,
  (SELECT count(*)::int FROM gate.members m JOIN recall_auth."user" u ON u.id=m.user_id
   WHERE m.role='reviewer' AND m.credential_verified_at IS NOT NULL AND u."disabledAt" IS NULL)
 FROM gate.items i JOIN gate.status s ON s.id=i.id
 LEFT JOIN gate.rights_attestations a ON a.version_id=i.current_version_id
 LEFT JOIN gate.active_release ar ON true
 LEFT JOIN gate.release_items ri ON ri.release_id=ar.release_id AND ri.item_id=i.id AND ri.version_id=i.current_version_id
 WHERE i.purpose='normal';
END;
$$;

REVOKE EXECUTE ON FUNCTION study_api.import_draft_packet(text,jsonb),study_api.can_view_readiness(),study_api.release_readiness() FROM PUBLIC, authenticated, anon;
GRANT EXECUTE ON FUNCTION study_api.import_draft_packet(text,jsonb) TO recall_agent;
GRANT EXECUTE ON FUNCTION study_api.can_view_readiness(),study_api.release_readiness() TO recall_web;
COMMIT;
