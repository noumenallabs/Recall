-- Source practice is versioned separately from the bank used for daily scores and retention.
BEGIN;
CREATE SCHEMA source_bank;
REVOKE ALL ON SCHEMA source_bank FROM PUBLIC;
GRANT USAGE ON SCHEMA source_bank TO recall_web;

CREATE TABLE source_bank.snapshots (
 revision text PRIMARY KEY CHECK (revision ~ '^[a-f0-9]{64}$'),
 source_revision text NOT NULL,
 row_count integer NOT NULL CHECK (row_count > 0),
 subjects jsonb NOT NULL CHECK (jsonb_typeof(subjects) = 'array'),
 activated boolean NOT NULL DEFAULT false
);
CREATE TABLE source_bank.entries (
 revision text NOT NULL REFERENCES source_bank.snapshots,
 id uuid NOT NULL,
 ordinal integer NOT NULL CHECK (ordinal > 0),
 split text NOT NULL CHECK (split IN ('train','dev','test')),
 source_line integer NOT NULL CHECK (source_line > 0),
 source_hash text NOT NULL CHECK (source_hash ~ '^[a-f0-9]{64}$'),
 raw jsonb NOT NULL CHECK (jsonb_typeof(raw) = 'object' AND raw->>'id' IS NOT DISTINCT FROM id::text),
 subject text NOT NULL,
 topic text,
 concept_id text,
 canonical uuid NOT NULL,
 practice_group uuid NOT NULL,
 recall_id text,
 answer smallint CONSTRAINT source_answer_mode CHECK (answer IS NULL OR (answer BETWEEN 0 AND 3 AND split <> 'test')),
 search tsvector GENERATED ALWAYS AS (
  to_tsvector('simple', subject || ' ' || coalesce(topic,'') || ' ' || coalesce(raw->>'question',''))
 ) STORED,
 PRIMARY KEY (revision,id),
 UNIQUE (revision,ordinal),
 UNIQUE (revision,split,source_line),
 FOREIGN KEY (revision,canonical) REFERENCES source_bank.entries(revision,id) DEFERRABLE INITIALLY DEFERRED,
 FOREIGN KEY (revision,practice_group) REFERENCES source_bank.entries(revision,id) DEFERRABLE INITIALLY DEFERRED
);
CREATE INDEX source_entries_subject_idx ON source_bank.entries(revision,subject,ordinal);
CREATE INDEX source_entries_canonical_idx ON source_bank.entries(revision,canonical,ordinal);
CREATE INDEX source_entries_search_idx ON source_bank.entries USING gin(search);
CREATE INDEX source_published_authored_id_idx ON traps.published((body->>'itemId'));
CREATE TABLE source_bank.active (
 singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
 revision text NOT NULL REFERENCES source_bank.snapshots
);

-- Administrative switch and rollback. The expected pointer is checked while holding the same lock
-- as the loader. Updating source practice never changes a published Recall version.
CREATE FUNCTION source_bank.activate(p_revision text,p_expected text) RETURNS void
 LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE current_revision text; expected_count int;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('recall.source_bank'));
 SELECT revision INTO current_revision FROM source_bank.active;
 IF current_revision IS DISTINCT FROM p_expected THEN
  RAISE EXCEPTION 'source catalog changed since preparation' USING ERRCODE='55000';
 END IF;
 IF p_revision IS NULL THEN
  DELETE FROM source_bank.active;
  RETURN;
 END IF;
 SELECT row_count INTO expected_count FROM source_bank.snapshots WHERE revision=p_revision;
 IF expected_count IS NULL OR expected_count <> (SELECT count(*) FROM source_bank.entries WHERE revision=p_revision) THEN
  RAISE EXCEPTION 'incomplete source catalog' USING ERRCODE='55000';
 END IF;
 UPDATE source_bank.snapshots SET activated=true WHERE revision=p_revision;
 INSERT INTO source_bank.active(singleton,revision) VALUES(true,p_revision)
  ON CONFLICT(singleton) DO UPDATE SET revision=excluded.revision;
END $$;

CREATE FUNCTION source_bank.browse(p_subject text,p_query text,p_after int) RETURNS jsonb
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE active_revision text; query tsquery; wanted_id uuid;
BEGIN
 IF gate.role_of() IS DISTINCT FROM 'student' THEN RAISE EXCEPTION 'not permitted' USING ERRCODE='42501'; END IF;
 SELECT revision INTO active_revision FROM source_bank.active;
 IF active_revision IS NULL THEN RETURN NULL; END IF;
 IF length(coalesce(p_subject,''))>100 OR length(coalesce(p_query,''))>100 OR coalesce(p_after,0)<0 THEN
  RAISE EXCEPTION 'invalid catalog filter' USING ERRCODE='22023';
 END IF;
 IF btrim(p_query) ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' THEN
  wanted_id := btrim(p_query)::uuid;
 ELSIF nullif(btrim(p_query),'') IS NOT NULL THEN
  query := plainto_tsquery('simple',p_query);
 END IF;
 RETURN (
  SELECT jsonb_build_object('revision',s.revision,'total',s.row_count,'subjects',s.subjects,'rows',
   coalesce((SELECT jsonb_agg(jsonb_build_object('id',e.id,'ordinal',e.ordinal,'subject',e.subject,'topic',e.topic,
    'stem',left(coalesce(e.raw->>'question',''),240),'keyed',e.answer IS NOT NULL,'alias',e.canonical<>e.id)
    ORDER BY e.ordinal)
    FROM (SELECT id,ordinal,subject,topic,raw,answer,canonical FROM source_bank.entries
     WHERE revision=s.revision AND ordinal>coalesce(p_after,0)
      AND (p_subject IS NULL OR subject=p_subject)
      AND (wanted_id IS NULL OR id=wanted_id)
      AND (query IS NULL OR search @@ query)
     ORDER BY ordinal LIMIT 41) e),'[]'::jsonb))
  FROM source_bank.snapshots s WHERE s.revision=active_revision
 );
END $$;

CREATE FUNCTION source_bank.question(p_revision text,p_id uuid) RETURNS jsonb
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF gate.role_of() IS DISTINCT FROM 'student' THEN RAISE EXCEPTION 'not permitted' USING ERRCODE='42501'; END IF;
 RETURN (
  SELECT jsonb_build_object('id',e.id,'revision',e.revision,'subject',e.subject,'topic',e.topic,
   'conceptId',e.concept_id,'split',e.split,'sourceLine',e.source_line,'sourceHash',e.source_hash,
   'sourceRevision',s.source_revision,'sourceChoiceType',e.raw->>'choice_type','stem',e.raw->>'question',
   'options',jsonb_build_array(e.raw->>'opa',e.raw->>'opb',e.raw->>'opc',e.raw->>'opd'),
   'keyed',e.answer IS NOT NULL,'canonical',e.canonical,'recallId',e.recall_id,'aliases',
   coalesce((SELECT jsonb_agg(a.id ORDER BY a.ordinal) FROM source_bank.entries a
    WHERE a.revision=e.revision AND a.canonical=e.canonical AND a.id<>e.id),'[]'::jsonb),
   'next',(SELECT q.id FROM source_bank.entries q
    WHERE q.revision=e.revision AND q.ordinal>e.ordinal AND q.id=q.canonical
     AND q.practice_group<>e.practice_group AND q.subject=e.subject
     AND (q.recall_id IS NULL OR NOT EXISTS (SELECT 1 FROM traps.published p WHERE p.body->>'itemId'=q.recall_id))
    ORDER BY q.ordinal LIMIT 1))
  FROM source_bank.entries e JOIN source_bank.snapshots s ON s.revision=e.revision AND s.activated
  WHERE e.revision=coalesce(p_revision,(SELECT revision FROM source_bank.active)) AND e.id=p_id
 );
END $$;

CREATE FUNCTION source_bank.check_answer(p_revision text,p_id uuid,p_selected int) RETURNS jsonb
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF gate.role_of() IS DISTINCT FROM 'student' THEN RAISE EXCEPTION 'not permitted' USING ERRCODE='42501'; END IF;
 IF p_selected IS NULL OR p_selected NOT BETWEEN 0 AND 3 THEN
  RAISE EXCEPTION 'invalid source choice' USING ERRCODE='22023';
 END IF;
 RETURN (
  SELECT jsonb_build_object('correct',e.answer=p_selected,'answerIndex',e.answer,'explanation',e.raw->>'exp')
  FROM source_bank.entries e JOIN source_bank.snapshots s ON s.revision=e.revision AND s.activated
  WHERE e.revision=p_revision AND e.id=p_id
   AND nullif(btrim(e.raw->>(ARRAY['opa','opb','opc','opd'])[p_selected+1]),'') IS NOT NULL
 );
END $$;

REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA source_bank FROM PUBLIC, anon, authenticated, recall_web;
GRANT EXECUTE ON FUNCTION source_bank.browse(text,text,int), source_bank.question(text,uuid),
 source_bank.check_answer(text,uuid,int) TO recall_web;
COMMIT;
