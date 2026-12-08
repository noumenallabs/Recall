BEGIN;
CREATE SCHEMA recall_auth;
REVOKE ALL ON SCHEMA recall_auth FROM PUBLIC;
GRANT USAGE ON SCHEMA recall_auth TO recall_auth_runtime;
-- Better Auth core tables used by its pinned OTP-only configuration.
CREATE TABLE recall_auth."user" (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, email text NOT NULL UNIQUE,
 "emailVerified" boolean NOT NULL DEFAULT false, image text,
 "createdAt" timestamptz NOT NULL DEFAULT now(), "updatedAt" timestamptz NOT NULL DEFAULT now(),
 CHECK (email = lower(email))
);
CREATE TABLE recall_auth.session (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), token text NOT NULL UNIQUE, "expiresAt" timestamptz NOT NULL,
 "createdAt" timestamptz NOT NULL DEFAULT now(), "updatedAt" timestamptz NOT NULL DEFAULT now(),
 "ipAddress" text, "userAgent" text, "userId" uuid NOT NULL REFERENCES recall_auth."user" ON DELETE CASCADE
);
CREATE INDEX ON recall_auth.session ("userId");
CREATE TABLE recall_auth.account (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), "accountId" text NOT NULL, "providerId" text NOT NULL,
 "userId" uuid NOT NULL REFERENCES recall_auth."user" ON DELETE CASCADE,
 "accessToken" text, "refreshToken" text, "idToken" text,
 "accessTokenExpiresAt" timestamptz, "refreshTokenExpiresAt" timestamptz, scope text, password text,
 "createdAt" timestamptz NOT NULL DEFAULT now(), "updatedAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON recall_auth.account ("userId");
CREATE TABLE recall_auth.verification (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), identifier text NOT NULL, value text NOT NULL, "expiresAt" timestamptz NOT NULL,
 "createdAt" timestamptz NOT NULL DEFAULT now(), "updatedAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON recall_auth.verification (identifier);
CREATE TABLE recall_auth.otp_budget (
 bucket text NOT NULL, window_base timestamptz NOT NULL, used integer NOT NULL,
 PRIMARY KEY(bucket,window_base)
);
GRANT SELECT, UPDATE ("emailVerified","updatedAt") ON recall_auth."user" TO recall_auth_runtime;
GRANT SELECT ON recall_auth.account TO recall_auth_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON recall_auth.session, recall_auth.verification TO recall_auth_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON recall_auth.otp_budget TO recall_auth_runtime;
-- The app has no grant on clinical tables, roles, draft/attest/release, or the old generic role.
REVOKE ALL ON SCHEMA study_api FROM authenticated, anon;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA study_api FROM authenticated, anon, PUBLIC;
GRANT USAGE ON SCHEMA study_api TO recall_web,recall_agent,recall_lead,recall_student;
GRANT EXECUTE ON FUNCTION study_api.draft(text,text,text,jsonb,uuid) TO recall_agent;
GRANT EXECUTE ON FUNCTION study_api.attest_rights(uuid,text),study_api.release(uuid[]),study_api.quarantine(uuid),study_api.revise_rejected(uuid,uuid,jsonb,text) TO recall_lead;
GRANT EXECUTE ON FUNCTION study_api.published() TO recall_student;
GRANT EXECUTE ON FUNCTION study_api.review_entries(), study_api.submit_review(uuid,text,text,boolean[],integer) TO recall_web;
COMMIT;
