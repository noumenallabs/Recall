begin;

-- Whitelist non-PII error digest in traps.submit_bug_report context JSONB.
create or replace function traps.submit_bug_report(
  p_category text,
  p_description text,
  p_context jsonb default '{}'::jsonb
) returns uuid
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
  v_desc text;
  v_hourly int;
  v_daily int;
  v_ctx jsonb := '{}'::jsonb;
  v_route text;
  v_exam text;
  v_version text;
  v_digest text;
  v_id uuid;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  v_student := gate.actor();

  if p_category is null or p_category not in ('sync_offline', 'account_access', 'ui_bug', 'other') then
    raise exception 'invalid bug report category' using errcode = '22023';
  end if;

  v_desc := nullif(btrim(coalesce(p_description, '')), '');
  if v_desc is null or char_length(v_desc) > 1000 then
    raise exception 'invalid bug report description' using errcode = '22023';
  end if;

  perform traps.lock_student(v_student);

  select
    count(*) filter (where r.created_at > clock_timestamp() - interval '1 hour')::int,
    count(*) filter (where r.created_at > clock_timestamp() - interval '1 day')::int
  into v_hourly, v_daily
  from traps.bug_reports r
  where r.student_id = v_student
    and r.created_at > clock_timestamp() - interval '1 day';

  if v_hourly >= 5 or v_daily >= 20 then
    raise exception 'too many bug reports' using errcode = '55000';
  end if;

  -- Whitelist strictly non-PII diagnostic fields.
  if p_context is not null and jsonb_typeof(p_context) = 'object' then
    if jsonb_typeof(p_context->'route') = 'string' then
      v_route := left(split_part(btrim(p_context->>'route'), '?', 1), 120);
      if v_route ~ '^/[a-zA-Z0-9/_-]*$' then
        v_ctx := v_ctx || jsonb_build_object('route', v_route);
      end if;
    end if;

    if jsonb_typeof(p_context->'examMode') = 'string' then
      v_exam := lower(btrim(p_context->>'examMode'));
      if v_exam in ('neetpg', 'inicet') then
        v_ctx := v_ctx || jsonb_build_object('examMode', v_exam);
      end if;
    end if;

    if jsonb_typeof(p_context->'appVersion') = 'string' then
      v_version := left(btrim(p_context->>'appVersion'), 40);
      if v_version ~ '^[a-zA-Z0-9._-]+$' then
        v_ctx := v_ctx || jsonb_build_object('appVersion', v_version);
      end if;
    end if;

    if jsonb_typeof(p_context->'online') = 'boolean' then
      v_ctx := v_ctx || jsonb_build_object('online', (p_context->'online')::boolean);
    end if;

    if jsonb_typeof(p_context->'digest') = 'string' then
      v_digest := btrim(p_context->>'digest');
      if char_length(v_digest) between 1 and 64 and v_digest ~ '^[a-zA-Z0-9._-]+$' then
        v_ctx := v_ctx || jsonb_build_object('digest', v_digest);
      end if;
    end if;
  end if;

  insert into traps.bug_reports (student_id, category, description, context)
  values (v_student, p_category, v_desc, v_ctx)
  returning id into v_id;

  return v_id;
end;
$$;

commit;
