BEGIN;
-- Browse one bounded concept-filtered page of the verified reviewer queue. A version already
-- reviewed by this actor cannot reappear; read roles still cannot write decisions.
CREATE FUNCTION study_api.review_queue_window(p_size integer, p_tier text, p_unit text, p_anchor uuid, p_back boolean)
 RETURNS TABLE(item_id uuid, version_id uuid, kind text, tier text, body jsonb)
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,gate AS $$
DECLARE anchor_at timestamptz;
BEGIN
 IF NOT EXISTS (
   SELECT 1 FROM gate.members m JOIN recall_auth."user" u ON u.id=m.user_id
   WHERE m.user_id=gate.actor() AND m.role IN ('reviewer','lead_reviewer')
     AND m.credential_verified_at IS NOT NULL AND u."disabledAt" IS NULL
 ) THEN RAISE EXCEPTION 'verified reviewer required' USING ERRCODE='42501'; END IF;
 IF p_back IS NULL OR (p_anchor IS NULL AND p_back) OR p_size IS NULL
   OR p_size NOT BETWEEN 1 AND 50 OR (p_tier IS NOT NULL AND p_tier NOT IN ('A','B','C'))
   OR (p_unit IS NOT NULL AND p_unit !~ '^CV(0[1-9]|[1-4][0-9]|50)$')
 THEN RAISE EXCEPTION 'invalid page parameters' USING ERRCODE='22023'; END IF;
 IF p_anchor IS NOT NULL THEN
   SELECT v.created_at INTO anchor_at FROM gate.versions v WHERE v.id=p_anchor;
   IF NOT FOUND THEN RETURN; END IF;
 END IF;
 RETURN QUERY
   SELECT i.id,v.id,i.kind,i.tier,v.body
   FROM gate.items i JOIN gate.versions v ON v.id=i.current_version_id
   JOIN gate.status s ON s.id=i.id
   WHERE s.status='in_review' AND (p_tier IS NULL OR i.tier=p_tier)
    AND (p_unit IS NULL OR v.body->>'unitId'=p_unit)
    AND NOT EXISTS (SELECT 1 FROM gate.reviews r WHERE r.version_id=v.id AND r.reviewer_id=gate.actor())
    AND (p_anchor IS NULL
      OR (NOT p_back AND (v.created_at,v.id)>(anchor_at,p_anchor))
      OR (p_back AND (v.created_at,v.id)<(anchor_at,p_anchor)))
   ORDER BY CASE WHEN NOT p_back THEN v.created_at END ASC,
            CASE WHEN NOT p_back THEN v.id END ASC,
            CASE WHEN p_back THEN v.created_at END DESC,
            CASE WHEN p_back THEN v.id END DESC
   LIMIT (p_size+1);
END;
$$;
REVOKE EXECUTE ON FUNCTION study_api.review_queue_window(integer,text,text,uuid,boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION study_api.review_queue_window(integer,text,text,uuid,boolean) TO recall_web;
COMMIT;
