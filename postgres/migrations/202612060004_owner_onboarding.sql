BEGIN;
ALTER TABLE recall_auth."user" ADD COLUMN "disabledAt" timestamptz;
CREATE TABLE gate.member_admin_log (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 user_id uuid NOT NULL REFERENCES recall_auth."user"(id),
 action text NOT NULL CHECK(action IN ('invited','credential_verified','revoked')),
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 database_operator text NOT NULL DEFAULT session_user,
 receipt_ref text,
 CHECK (action <> 'credential_verified' OR nullif(btrim(receipt_ref),'') IS NOT NULL)
);
CREATE TRIGGER member_admin_log_immutable BEFORE UPDATE OR DELETE ON gate.member_admin_log
 FOR EACH ROW EXECUTE FUNCTION gate.no_mutation();
REVOKE ALL ON TABLE gate.member_admin_log FROM PUBLIC, authenticated, anon, recall_web, recall_auth_runtime, recall_agent, recall_lead, recall_student;
COMMIT;
