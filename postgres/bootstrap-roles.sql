-- Run once as the database owner with CREATEROLE. These are grants-only groups;
-- provision separate LOGIN users and passwords outside this file.
-- recall_ai_reviewer is the AI reviewer's role. The runner's login role must be granted it: grant recall_ai_reviewer to <runner login role>.
DO $$
DECLARE name text;
BEGIN
 FOREACH name IN ARRAY ARRAY['anon','authenticated','recall_web','recall_auth_runtime','recall_agent','recall_lead','recall_student','recall_ai_reviewer'] LOOP
   IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname=name) THEN
     EXECUTE format('CREATE ROLE %I NOLOGIN',name);
   END IF;
 END LOOP;
END $$;
