-- Inline question-to-flashcard creator with built-in SRS decks.
-- Flashcard tables and SRS scheduling are completely separate from traps.item_schedule,
-- traps.attempts, traps.student_concepts, and daily MCQ quotas.
begin;

-- 1. Student-scoped custom flashcard decks.
create table traps.flashcard_decks (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references gate.members(user_id),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp()
);

create unique index flashcard_decks_student_name_uidx
  on traps.flashcard_decks (student_id, lower(btrim(name)));
create index flashcard_decks_student_idx
  on traps.flashcard_decks (student_id, created_at asc);

-- 2. Student-scoped Basic and Cloze flashcards with independent SM-2 SRS schedule.
create table traps.flashcards (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references gate.members(user_id),
  deck_id uuid not null references traps.flashcard_decks(id) on delete cascade,
  card_type text not null check (card_type in ('basic', 'cloze')),
  front text not null check (char_length(btrim(front)) between 1 and 2000),
  back text not null default '' check (char_length(back) <= 2000),
  source_item_id uuid references gate.items(id) on delete set null,
  source_subject text check (source_subject is null or char_length(source_subject) <= 80),
  source_title text check (source_title is null or char_length(source_title) <= 160),
  interval_days int not null default 0 check (interval_days between 0 and 180),
  due_on date not null default traps.today(),
  reps int not null default 0 check (reps >= 0),
  lapses int not null default 0 check (lapses >= 0),
  last_reviewed_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  constraint flashcards_basic_requires_back check (card_type <> 'basic' or char_length(btrim(back)) >= 1)
);

create index flashcards_student_deck_due_idx
  on traps.flashcards (student_id, deck_id, due_on, created_at asc);
create index flashcards_student_due_idx
  on traps.flashcards (student_id, due_on, created_at asc);
create index flashcards_student_source_item_idx
  on traps.flashcards (student_id, source_item_id)
  where source_item_id is not null;

revoke all on traps.flashcard_decks, traps.flashcards
  from public, authenticated, anon, recall_web, recall_agent, recall_lead, recall_student, recall_auth_runtime;

-- Helper: strip HTML/script tags and control characters while preserving newlines and cloze syntax.
create or replace function traps._sanitize_flashcard_text(p_text text) returns text
language sql immutable set search_path = pg_catalog, traps as $$
  select btrim(
    regexp_replace(
      regexp_replace(
        regexp_replace(
          regexp_replace(coalesce(p_text, ''), '<(script|style)[^>]*>.*?</\1>', '', 'gi'),
          '<[^>]+>',
          '',
          'g'
        ),
        E'[\\x00-\\x08\\x0B\\x0C\\x0E-\\x1F\\x7F]',
        '',
        'g'
      ),
      E'\\r\\n?',
      E'\n',
      'g'
    )
  )
$$;

revoke all on function traps._sanitize_flashcard_text(text)
  from public, authenticated, anon, recall_web, recall_agent, recall_lead, recall_student, recall_auth_runtime;

-- 3. List all flashcard decks for the current student with total and due card counts.
create or replace function traps.list_flashcard_decks() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
  v_today date;
  v_decks jsonb;
  v_total_cards int;
  v_total_due int;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;

  v_student := gate.actor();
  v_today := traps.today();

  select
    coalesce(jsonb_agg(
      jsonb_build_object(
        'id', d.id,
        'name', d.name,
        'totalCards', d.total_cards,
        'dueCards', d.due_cards,
        'createdAt', d.created_at,
        'updatedAt', d.updated_at
      ) order by d.due_cards desc, lower(d.name) asc, d.created_at asc
    ), '[]'::jsonb),
    coalesce(sum(d.total_cards), 0)::int,
    coalesce(sum(d.due_cards), 0)::int
  into v_decks, v_total_cards, v_total_due
  from (
    select
      fd.id,
      fd.name,
      fd.created_at,
      fd.updated_at,
      count(fc.id)::int as total_cards,
      count(fc.id) filter (where fc.due_on <= v_today)::int as due_cards
    from traps.flashcard_decks fd
    left join traps.flashcards fc
      on fc.deck_id = fd.id and fc.student_id = v_student
    where fd.student_id = v_student
    group by fd.id
  ) d;

  return jsonb_build_object(
    'decks', v_decks,
    'totalCards', v_total_cards,
    'totalDue', v_total_due
  );
end;
$$;

-- 4. Create a custom flashcard deck.
create or replace function traps.create_flashcard_deck(p_name text) returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
  v_name text;
  v_count int;
  v_deck traps.flashcard_decks;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;

  v_student := gate.actor();
  v_name := regexp_replace(traps._sanitize_flashcard_text(p_name), E'\\s+', ' ', 'g');
  if char_length(v_name) < 1 or char_length(v_name) > 80 then
    raise exception 'invalid deck name' using errcode = '22023';
  end if;

  select count(*)::int into v_count
  from traps.flashcard_decks fd
  where fd.student_id = v_student;

  if v_count >= 100 then
    raise exception 'deck limit reached' using errcode = '55000';
  end if;

  if exists(
    select 1 from traps.flashcard_decks fd
    where fd.student_id = v_student and lower(btrim(fd.name)) = lower(v_name)
  ) then
    raise exception 'deck already exists' using errcode = '23505';
  end if;

  insert into traps.flashcard_decks (student_id, name, created_at, updated_at)
  values (v_student, v_name, clock_timestamp(), clock_timestamp())
  returning * into v_deck;

  return jsonb_build_object(
    'id', v_deck.id,
    'name', v_deck.name,
    'totalCards', 0,
    'dueCards', 0,
    'createdAt', v_deck.created_at,
    'updatedAt', v_deck.updated_at
  );
end;
$$;

-- 5. Rename a custom flashcard deck.
create or replace function traps.rename_flashcard_deck(p_deck_id uuid, p_name text) returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
  v_name text;
  v_deck traps.flashcard_decks;
  v_today date;
  v_total int;
  v_due int;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  if p_deck_id is null then
    raise exception 'invalid deck' using errcode = '22023';
  end if;

  v_student := gate.actor();
  v_name := regexp_replace(traps._sanitize_flashcard_text(p_name), E'\\s+', ' ', 'g');
  if char_length(v_name) < 1 or char_length(v_name) > 80 then
    raise exception 'invalid deck name' using errcode = '22023';
  end if;

  if exists(
    select 1 from traps.flashcard_decks fd
    where fd.student_id = v_student
      and fd.id <> p_deck_id
      and lower(btrim(fd.name)) = lower(v_name)
  ) then
    raise exception 'deck already exists' using errcode = '23505';
  end if;

  update traps.flashcard_decks
  set name = v_name, updated_at = clock_timestamp()
  where id = p_deck_id and student_id = v_student
  returning * into v_deck;

  if not found then
    raise exception 'deck not found' using errcode = '55000';
  end if;

  v_today := traps.today();
  select
    count(*)::int,
    count(*) filter (where fc.due_on <= v_today)::int
  into v_total, v_due
  from traps.flashcards fc
  where fc.student_id = v_student and fc.deck_id = v_deck.id;

  return jsonb_build_object(
    'id', v_deck.id,
    'name', v_deck.name,
    'totalCards', coalesce(v_total, 0),
    'dueCards', coalesce(v_due, 0),
    'createdAt', v_deck.created_at,
    'updatedAt', v_deck.updated_at
  );
end;
$$;

-- 6. Delete a custom flashcard deck (and its cards via cascade).
create or replace function traps.delete_flashcard_deck(p_deck_id uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  if p_deck_id is null then
    raise exception 'invalid deck' using errcode = '22023';
  end if;

  v_student := gate.actor();
  delete from traps.flashcard_decks
  where id = p_deck_id and student_id = v_student;

  if not found then
    raise exception 'deck not found' using errcode = '55000';
  end if;

  return jsonb_build_object('deleted', true, 'deckId', p_deck_id);
end;
$$;

-- 7. Create a Basic or Cloze flashcard (resolving or auto-creating the target deck by name if p_deck_id is null).
create or replace function traps.create_flashcard(
  p_deck_id uuid,
  p_deck_name text,
  p_card_type text,
  p_front text,
  p_back text default '',
  p_source_item_id uuid default null,
  p_source_subject text default null,
  p_source_title text default null
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
  v_type text;
  v_front text;
  v_back text;
  v_deck traps.flashcard_decks;
  v_deck_name text;
  v_source_item uuid := null;
  v_source_subject text;
  v_source_title text;
  v_card traps.flashcards;
  v_today date;
  v_deck_total int;
  v_deck_due int;
  v_item_count int := 0;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;

  v_student := gate.actor();
  v_type := lower(btrim(coalesce(p_card_type, '')));
  if v_type not in ('basic', 'cloze') then
    raise exception 'invalid card type' using errcode = '22023';
  end if;

  v_front := traps._sanitize_flashcard_text(p_front);
  v_back := traps._sanitize_flashcard_text(p_back);

  if char_length(v_front) < 1 or char_length(v_front) > 2000 then
    raise exception 'invalid front text' using errcode = '22023';
  end if;
  if char_length(v_back) > 2000 then
    raise exception 'invalid back text' using errcode = '22023';
  end if;
  if v_type = 'basic' and char_length(v_back) < 1 then
    raise exception 'basic card requires back text' using errcode = '22023';
  end if;
  if v_type = 'cloze' and v_front !~ '\{\{c[1-9][0-9]*::[^}]+?\}\}' then
    raise exception 'cloze card requires at least one cloze deletion' using errcode = '22023';
  end if;

  v_source_subject := nullif(left(regexp_replace(traps._sanitize_flashcard_text(p_source_subject), E'\\s+', ' ', 'g'), 80), '');
  v_source_title := nullif(left(regexp_replace(traps._sanitize_flashcard_text(p_source_title), E'\\s+', ' ', 'g'), 160), '');

  if p_deck_id is not null then
    select * into v_deck
    from traps.flashcard_decks fd
    where fd.id = p_deck_id and fd.student_id = v_student;
    if not found then
      raise exception 'deck not found' using errcode = '55000';
    end if;
  else
    v_deck_name := regexp_replace(traps._sanitize_flashcard_text(coalesce(nullif(btrim(p_deck_name), ''), v_source_subject, 'General')), E'\\s+', ' ', 'g');
    if char_length(v_deck_name) < 1 or char_length(v_deck_name) > 80 then
      v_deck_name := 'General';
    end if;
    select * into v_deck
    from traps.flashcard_decks fd
    where fd.student_id = v_student and lower(btrim(fd.name)) = lower(v_deck_name);
    if not found then
      if (select count(*) from traps.flashcard_decks fd where fd.student_id = v_student) >= 100 then
        raise exception 'deck limit reached' using errcode = '55000';
      end if;
      insert into traps.flashcard_decks (student_id, name, created_at, updated_at)
      values (v_student, v_deck_name, clock_timestamp(), clock_timestamp())
      returning * into v_deck;
    end if;
  end if;

  if p_source_item_id is not null then
    if exists(select 1 from gate.items gi where gi.id = p_source_item_id) then
      v_source_item := p_source_item_id;
    end if;
  end if;

  v_today := traps.today();

  insert into traps.flashcards (
    student_id, deck_id, card_type, front, back,
    source_item_id, source_subject, source_title,
    interval_days, due_on, reps, lapses, created_at, updated_at
  ) values (
    v_student, v_deck.id, v_type, v_front, v_back,
    v_source_item, v_source_subject, v_source_title,
    0, v_today, 0, 0, clock_timestamp(), clock_timestamp()
  )
  returning * into v_card;

  update traps.flashcard_decks
  set updated_at = clock_timestamp()
  where id = v_deck.id;

  select
    count(*)::int,
    count(*) filter (where fc.due_on <= v_today)::int
  into v_deck_total, v_deck_due
  from traps.flashcards fc
  where fc.student_id = v_student and fc.deck_id = v_deck.id;

  if v_source_item is not null then
    select count(*)::int into v_item_count
    from traps.flashcards fc
    where fc.student_id = v_student and fc.source_item_id = v_source_item;
  end if;

  return jsonb_build_object(
    'card', jsonb_build_object(
      'id', v_card.id,
      'deckId', v_card.deck_id,
      'deckName', v_deck.name,
      'cardType', v_card.card_type,
      'front', v_card.front,
      'back', v_card.back,
      'sourceItemId', v_card.source_item_id,
      'sourceSubject', v_card.source_subject,
      'sourceTitle', v_card.source_title,
      'intervalDays', v_card.interval_days,
      'dueOn', to_char(v_card.due_on, 'YYYY-MM-DD'),
      'reps', v_card.reps,
      'lapses', v_card.lapses,
      'lastReviewedAt', v_card.last_reviewed_at,
      'createdAt', v_card.created_at,
      'updatedAt', v_card.updated_at
    ),
    'deck', jsonb_build_object(
      'id', v_deck.id,
      'name', v_deck.name,
      'totalCards', coalesce(v_deck_total, 0),
      'dueCards', coalesce(v_deck_due, 0),
      'createdAt', v_deck.created_at,
      'updatedAt', clock_timestamp()
    ),
    'itemCardCount', v_item_count
  );
end;
$$;

-- 8. Update an existing flashcard.
create or replace function traps.update_flashcard(
  p_card_id uuid,
  p_deck_id uuid,
  p_card_type text,
  p_front text,
  p_back text default ''
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
  v_type text;
  v_front text;
  v_back text;
  v_deck traps.flashcard_decks;
  v_card traps.flashcards;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  if p_card_id is null or p_deck_id is null then
    raise exception 'invalid card or deck' using errcode = '22023';
  end if;

  v_student := gate.actor();
  v_type := lower(btrim(coalesce(p_card_type, '')));
  if v_type not in ('basic', 'cloze') then
    raise exception 'invalid card type' using errcode = '22023';
  end if;

  v_front := traps._sanitize_flashcard_text(p_front);
  v_back := traps._sanitize_flashcard_text(p_back);

  if char_length(v_front) < 1 or char_length(v_front) > 2000 then
    raise exception 'invalid front text' using errcode = '22023';
  end if;
  if char_length(v_back) > 2000 then
    raise exception 'invalid back text' using errcode = '22023';
  end if;
  if v_type = 'basic' and char_length(v_back) < 1 then
    raise exception 'basic card requires back text' using errcode = '22023';
  end if;
  if v_type = 'cloze' and v_front !~ '\{\{c[1-9][0-9]*::[^}]+?\}\}' then
    raise exception 'cloze card requires at least one cloze deletion' using errcode = '22023';
  end if;

  select * into v_deck
  from traps.flashcard_decks fd
  where fd.id = p_deck_id and fd.student_id = v_student;
  if not found then
    raise exception 'deck not found' using errcode = '55000';
  end if;

  update traps.flashcards
  set deck_id = v_deck.id,
      card_type = v_type,
      front = v_front,
      back = v_back,
      updated_at = clock_timestamp()
  where id = p_card_id and student_id = v_student
  returning * into v_card;

  if not found then
    raise exception 'card not found' using errcode = '55000';
  end if;

  return jsonb_build_object(
    'id', v_card.id,
    'deckId', v_card.deck_id,
    'deckName', v_deck.name,
    'cardType', v_card.card_type,
    'front', v_card.front,
    'back', v_card.back,
    'sourceItemId', v_card.source_item_id,
    'sourceSubject', v_card.source_subject,
    'sourceTitle', v_card.source_title,
    'intervalDays', v_card.interval_days,
    'dueOn', to_char(v_card.due_on, 'YYYY-MM-DD'),
    'reps', v_card.reps,
    'lapses', v_card.lapses,
    'lastReviewedAt', v_card.last_reviewed_at,
    'createdAt', v_card.created_at,
    'updatedAt', v_card.updated_at
  );
end;
$$;

-- 9. Delete a single flashcard.
create or replace function traps.delete_flashcard(p_card_id uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  if p_card_id is null then
    raise exception 'invalid card' using errcode = '22023';
  end if;

  v_student := gate.actor();
  delete from traps.flashcards
  where id = p_card_id and student_id = v_student;

  if not found then
    raise exception 'card not found' using errcode = '55000';
  end if;

  return jsonb_build_object('deleted', true, 'cardId', p_card_id);
end;
$$;

-- 10. List or search flashcards (optionally filtered by deck, query, or due-only).
create or replace function traps.list_flashcards(
  p_deck_id uuid default null,
  p_query text default null,
  p_due_only boolean default false,
  p_limit int default 100,
  p_offset int default 0
) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
  v_today date;
  v_query text;
  v_limit int;
  v_offset int;
  v_total int;
  v_cards jsonb;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;

  v_student := gate.actor();
  v_today := traps.today();
  v_query := nullif(btrim(coalesce(p_query, '')), '');
  v_limit := greatest(1, least(coalesce(p_limit, 100), 200));
  v_offset := greatest(0, coalesce(p_offset, 0));

  select count(*)::int into v_total
  from traps.flashcards fc
  join traps.flashcard_decks fd on fd.id = fc.deck_id
  where fc.student_id = v_student
    and (p_deck_id is null or fc.deck_id = p_deck_id)
    and (not coalesce(p_due_only, false) or fc.due_on <= v_today)
    and (
      v_query is null
      or fc.front ilike '%' || v_query || '%'
      or fc.back ilike '%' || v_query || '%'
      or fd.name ilike '%' || v_query || '%'
      or coalesce(fc.source_title, '') ilike '%' || v_query || '%'
    );

  select coalesce(jsonb_agg(row_obj), '[]'::jsonb)
  into v_cards
  from (
    select jsonb_build_object(
      'id', fc.id,
      'deckId', fc.deck_id,
      'deckName', fd.name,
      'cardType', fc.card_type,
      'front', fc.front,
      'back', fc.back,
      'sourceItemId', fc.source_item_id,
      'sourceSubject', fc.source_subject,
      'sourceTitle', fc.source_title,
      'intervalDays', fc.interval_days,
      'dueOn', to_char(fc.due_on, 'YYYY-MM-DD'),
      'reps', fc.reps,
      'lapses', fc.lapses,
      'lastReviewedAt', fc.last_reviewed_at,
      'createdAt', fc.created_at,
      'updatedAt', fc.updated_at
    ) as row_obj
    from traps.flashcards fc
    join traps.flashcard_decks fd on fd.id = fc.deck_id
    where fc.student_id = v_student
      and (p_deck_id is null or fc.deck_id = p_deck_id)
      and (not coalesce(p_due_only, false) or fc.due_on <= v_today)
      and (
        v_query is null
        or fc.front ilike '%' || v_query || '%'
        or fc.back ilike '%' || v_query || '%'
        or fd.name ilike '%' || v_query || '%'
        or coalesce(fc.source_title, '') ilike '%' || v_query || '%'
      )
    order by
      case when coalesce(p_due_only, false) then fc.due_on else null end asc nulls last,
      case when not coalesce(p_due_only, false) then fc.updated_at else null end desc nulls last,
      fc.created_at asc,
      fc.id asc
    limit v_limit
    offset v_offset
  ) t;

  return jsonb_build_object(
    'cards', v_cards,
    'totalMatching', v_total,
    'hasMore', (v_offset + jsonb_array_length(v_cards)) < v_total
  );
end;
$$;

-- 11. Rate a flashcard using Recall's three-level confidence rating ('again', 'unsure', 'sure').
--     Updates only traps.flashcards; never writes to traps.item_schedule or traps.attempts.
create or replace function traps.review_flashcard(p_card_id uuid, p_rating text) returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
  v_rating text;
  v_card traps.flashcards;
  v_today date;
  v_interval int;
  v_reps int;
  v_lapses int;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  if p_card_id is null then
    raise exception 'invalid card' using errcode = '22023';
  end if;

  v_rating := lower(btrim(coalesce(p_rating, '')));
  if v_rating not in ('again', 'unsure', 'sure') then
    raise exception 'invalid rating' using errcode = '22023';
  end if;

  v_student := gate.actor();
  v_today := traps.today();

  select * into v_card
  from traps.flashcards fc
  where fc.id = p_card_id and fc.student_id = v_student
  for update;

  if not found then
    raise exception 'card not found' using errcode = '55000';
  end if;

  if v_rating = 'again' then
    v_interval := 1;
    v_reps := 0;
    v_lapses := v_card.lapses + 1;
  elsif v_card.reps = 0 or v_card.interval_days = 0 then
    v_interval := case when v_rating = 'sure' then 3 else 2 end;
    v_reps := 1;
    v_lapses := v_card.lapses;
  else
    v_interval := greatest(
      v_card.interval_days + 1,
      ceil(v_card.interval_days * case when v_rating = 'sure' then 2.5 else 1.5 end)::int
    );
    v_reps := v_card.reps + 1;
    v_lapses := v_card.lapses;
  end if;

  v_interval := least(v_interval, 180);

  update traps.flashcards
  set interval_days = v_interval,
      due_on = v_today + v_interval,
      reps = v_reps,
      lapses = v_lapses,
      last_reviewed_at = clock_timestamp(),
      updated_at = clock_timestamp()
  where id = v_card.id
  returning * into v_card;

  return jsonb_build_object(
    'id', v_card.id,
    'deckId', v_card.deck_id,
    'intervalDays', v_card.interval_days,
    'dueOn', to_char(v_card.due_on, 'YYYY-MM-DD'),
    'reps', v_card.reps,
    'lapses', v_card.lapses,
    'lastReviewedAt', v_card.last_reviewed_at
  );
end;
$$;

-- 12. Export a single custom flashcard deck for named .apkg packaging.
create or replace function traps.flashcard_deck_export(p_deck_id uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
  v_deck traps.flashcard_decks;
  v_cards jsonb;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  if p_deck_id is null then
    raise exception 'invalid deck' using errcode = '22023';
  end if;

  v_student := gate.actor();
  select * into v_deck
  from traps.flashcard_decks fd
  where fd.id = p_deck_id and fd.student_id = v_student;

  if not found then
    return null;
  end if;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', fc.id,
      'cardType', fc.card_type,
      'front', fc.front,
      'back', fc.back,
      'sourceItemId', fc.source_item_id,
      'sourceSubject', fc.source_subject,
      'sourceTitle', fc.source_title,
      'createdAt', fc.created_at
    ) order by fc.created_at asc, fc.id asc
  ), '[]'::jsonb)
  into v_cards
  from traps.flashcards fc
  where fc.student_id = v_student and fc.deck_id = v_deck.id;

  return jsonb_build_object(
    'deck', jsonb_build_object(
      'id', v_deck.id,
      'name', v_deck.name
    ),
    'cards', v_cards
  );
end;
$$;

revoke all on function
  traps.list_flashcard_decks(),
  traps.create_flashcard_deck(text),
  traps.rename_flashcard_deck(uuid, text),
  traps.delete_flashcard_deck(uuid),
  traps.create_flashcard(uuid, text, text, text, text, uuid, text, text),
  traps.update_flashcard(uuid, uuid, text, text, text),
  traps.delete_flashcard(uuid),
  traps.list_flashcards(uuid, text, boolean, int, int),
  traps.review_flashcard(uuid, text),
  traps.flashcard_deck_export(uuid)
  from public, authenticated, anon;

grant execute on function
  traps.list_flashcard_decks(),
  traps.create_flashcard_deck(text),
  traps.rename_flashcard_deck(uuid, text),
  traps.delete_flashcard_deck(uuid),
  traps.create_flashcard(uuid, text, text, text, text, uuid, text, text),
  traps.update_flashcard(uuid, uuid, text, text, text),
  traps.delete_flashcard(uuid),
  traps.list_flashcards(uuid, text, boolean, int, int),
  traps.review_flashcard(uuid, text),
  traps.flashcard_deck_export(uuid)
  to recall_web;

-- 13. Extend traps.answer (from 202612280112_question_highlights.sql) to include flashcardCount.
create or replace function traps.answer(
  p_item uuid,
  p_version uuid,
  p_choices int[],
  p_confidence text,
  p_mode text,
  p_key uuid,
  p_elapsed_ms int,
  p_custom_run_id uuid,
  p_resume_hash text,
  p_resume_item_id uuid
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
  v_res record;
  v_contrast jsonb := null;
  v_custom_run_updated boolean := false;
begin
  if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode = '42501'; end if;

  if p_custom_run_id is null then
    if p_resume_hash is not null or p_resume_item_id is not null then
      raise exception 'invalid resume cursor' using errcode = '22023';
    end if;
  else
    if (p_resume_hash is null) <> (p_resume_item_id is null) then
      raise exception 'invalid resume cursor' using errcode = '22023';
    end if;
    if p_resume_hash is not null and p_resume_hash !~ '^[0-9a-f]{32}$' then
      raise exception 'invalid resume cursor' using errcode = '22023';
    end if;
  end if;

  v_student := gate.actor();
  perform traps.lock_student(v_student);

  select * into v_res
  from traps._grade_answer(v_student, p_item, p_version, p_choices, p_confidence, p_mode, p_key, p_elapsed_ms);

  if p_custom_run_id is not null then
    if v_res.o_inserted then
      update traps.custom_runs
      set resume_hash = coalesce(p_resume_hash, resume_hash),
          resume_item_id = coalesce(p_resume_item_id, resume_item_id),
          answered_count = answered_count + 1,
          correct_count = correct_count + case when v_res.o_correct then 1 else 0 end,
          updated_at = clock_timestamp()
      where id = p_custom_run_id
        and student_id = v_student
        and dismissed_at is null
        and status = 'active';
      v_custom_run_updated := found;
    else
      v_custom_run_updated := exists(
        select 1 from traps.custom_runs
        where id = p_custom_run_id
          and student_id = v_student
          and dismissed_at is null
          and status = 'active'
      );
    end if;
  end if;

  if not v_res.o_correct then
    v_contrast := traps.contrast_card_after_misses(v_res.o_concept_id);
  end if;

  return jsonb_build_object(
    'versionId', p_version,
    'correct', v_res.o_correct,
    'answerIndex', case when cardinality(v_res.o_answer_indices) = 1 then v_res.o_answer_indices[1] end,
    'answerIndices', v_res.o_answer_indices,
    'dueOn', v_res.o_due_on,
    'cleared', v_res.o_cleared,
    'conceptId', v_res.o_concept_id,
    'leech', v_res.o_leech,
    'options', (select jsonb_agg(jsonb_build_object('text', o.opt->>'text', 'rationale', o.opt->>'rationale') order by o.ord)
      from jsonb_array_elements(v_res.o_pub_body->'options') with ordinality as o(opt, ord)),
    'sources', coalesce((select jsonb_agg(jsonb_build_object('label', s.a->>'label', 'url', s.a->>'url') order by s.ord)
      from (
        select a, ord from jsonb_array_elements(
          case when jsonb_typeof(v_res.o_pub_body->'anchors') = 'array' then v_res.o_pub_body->'anchors' else '[]'::jsonb end
        ) with ordinality x(a, ord)
        where jsonb_typeof(a->'url') = 'string' and a->>'url' like 'https://%' order by ord limit 8
      ) s), '[]'::jsonb),
    'optionShares', traps.version_option_shares(p_version),
    'findings', traps.version_findings(p_version),
    'saved', exists(select 1 from traps.saved_items si where si.student_id = v_student and si.item_id = p_item),
    'note', (select qn.note from traps.question_notes qn where qn.student_id = v_student and qn.item_id = p_item),
    'highlights', (
      select jsonb_build_object('stem', qh.stem_ranges, 'rationales', qh.rationale_ranges)
      from traps.question_highlights qh
      where qh.student_id = v_student and qh.item_id = p_item and qh.version_id = p_version
    ),
    'tags', coalesce((
      select jsonb_agg(sit.tag_key order by (sit.custom_tag_id is not null), sit.created_at asc, sit.tag_key asc)
      from traps.saved_item_tags sit
      where sit.student_id = v_student and sit.item_id = p_item
    ), '[]'::jsonb),
    'flashcardCount', (
      select count(*)::int from traps.flashcards fc
      where fc.student_id = v_student and fc.source_item_id = p_item
    ),
    'contrastCard', v_contrast,
    'customRunUpdated', v_custom_run_updated
  );
end;
$$;

-- 14. Extend traps.mock_review (from 202612280112_question_highlights.sql) to include flashcardCount.
create or replace function traps.mock_review(p_session_id uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_session traps.mock_sessions;
  v_target_sec int;
begin
  if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode = '42501'; end if;
  select * into v_session from traps.mock_sessions ms
  where ms.id = p_session_id and ms.student_id = gate.actor();
  if not found or v_session.submitted_at is null then
    raise exception 'mock not submitted' using errcode = '55000';
  end if;
  v_target_sec := case when v_session.profile_id = 'ini-cet' then 54 else 63 end;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'itemIndex', g.item_index,
      'itemId', g.item_id,
      'versionId', g.version_id,
      'sectionIndex', g.section_index,
      'title', g.title,
      'subject', g.subject,
      'stem', g.body->>'stem',
      'options', (select jsonb_agg(jsonb_build_object('text', o.opt->>'text', 'rationale', o.opt->>'rationale') order by o.ord)
        from jsonb_array_elements(g.body->'options') with ordinality as o(opt, ord)),
      'selectedIndices', to_jsonb(g.selected_indices),
      'initialSelectedIndices', case
        when g.initial_selected_indices is not null then to_jsonb(g.initial_selected_indices)
        else null
      end,
      'changeCount', g.change_count,
      'answerChange', case
        when g.initial_selected_indices is null or cardinality(g.selected_indices) = 0
             or g.selected_indices = g.initial_selected_indices then null
        when g.initial_selected_indices = g.answer_indices and g.selected_indices <> g.answer_indices then 'right_to_wrong'
        when g.initial_selected_indices <> g.answer_indices and g.selected_indices = g.answer_indices then 'wrong_to_right'
        else 'wrong_to_wrong'
      end,
      'answerIndices', to_jsonb(g.answer_indices),
      'confidence', g.confidence,
      'marked', g.marked,
      'outcome', g.outcome,
      'elapsedMs', g.elapsed_ms,
      'targetSeconds', v_target_sec,
      'saved', g.saved,
      'note', g.note,
      'highlights', g.highlights,
      'tags', g.tags,
      'flashcardCount', g.flashcard_count
    ) order by (g.outcome = 'wrong' and g.confidence = 'sure') desc, (g.outcome = 'wrong') desc, g.item_index)
    from (
      select
        (u.ord - 1)::int as item_index,
        u.item_id,
        u.version_id,
        coalesce((
          select (sec->>'index')::int
          from jsonb_array_elements(coalesce(v_session.sections, '[]'::jsonb)) sec
          where (u.ord - 1)::int >= (sec->>'startIndex')::int
            and (u.ord - 1)::int < (sec->>'endIndex')::int
          limit 1
        ), 0) as section_index,
        v.body,
        coalesce(c.title, v.body->>'title', v.body->>'conceptId') as title,
        coalesce(c.subject, 'General') as subject,
        coalesce(ma.selected_indices, '{}'::int[]) as selected_indices,
        case
          when ma.initial_selected_indices is not null and cardinality(ma.initial_selected_indices) > 0
            then ma.initial_selected_indices
          else null
        end as initial_selected_indices,
        coalesce(ma.change_count, 0) as change_count,
        traps.question_answer_indices(v.body) as answer_indices,
        ma.confidence,
        coalesce(ma.marked, false) as marked,
        ma.elapsed_ms,
        case
          when cardinality(coalesce(ma.selected_indices, '{}'::int[])) = 0 then 'skipped'
          when coalesce(ma.selected_indices, '{}'::int[]) = traps.question_answer_indices(v.body) then 'correct'
          else 'wrong'
        end as outcome,
        (si.item_id is not null) as saved,
        qn.note,
        case
          when qh.item_id is not null
            then jsonb_build_object('stem', qh.stem_ranges, 'rationales', qh.rationale_ranges)
          else null
        end as highlights,
        coalesce((
          select jsonb_agg(sit.tag_key order by (sit.custom_tag_id is not null), sit.created_at asc, sit.tag_key asc)
          from traps.saved_item_tags sit
          where sit.student_id = v_session.student_id and sit.item_id = u.item_id
        ), '[]'::jsonb) as tags,
        (
          select count(*)::int from traps.flashcards fc
          where fc.student_id = v_session.student_id and fc.source_item_id = u.item_id
        ) as flashcard_count
      from unnest(v_session.item_ids, v_session.version_ids) with ordinality as u(item_id, version_id, ord)
      join gate.versions v on v.id = u.version_id
      left join traps.concepts c on c.concept_id = v.body->>'conceptId'
      left join traps.mock_answers ma on ma.session_id = v_session.id and ma.item_index = (u.ord - 1)::int
      left join traps.saved_items si on si.student_id = v_session.student_id and si.item_id = u.item_id
      left join traps.question_notes qn on qn.student_id = v_session.student_id and qn.item_id = u.item_id
      left join traps.question_highlights qh
        on qh.student_id = v_session.student_id
        and qh.item_id = u.item_id
        and qh.version_id = u.version_id
    ) g
  ), '[]'::jsonb);
end;
$$;

-- 15. Extend traps.delete_my_data() and traps.export_my_data() to include flashcards and flashcard_decks.
create or replace function traps.delete_my_data() returns void
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  delete from traps.flashcards where student_id = gate.actor();
  delete from traps.flashcard_decks where student_id = gate.actor();
  delete from traps.bug_reports where student_id = gate.actor();
  delete from traps.saved_item_tags where student_id = gate.actor();
  delete from traps.bookmark_tags where student_id = gate.actor();
  delete from traps.question_highlights where student_id = gate.actor();
  delete from traps.question_notes where student_id = gate.actor();
  delete from traps.saved_items where student_id = gate.actor();
  delete from traps.custom_runs where student_id = gate.actor();
  delete from traps.mock_sessions where student_id = gate.actor();
  delete from traps.question_issues where student_id = gate.actor();
  delete from traps.push_subscriptions where student_id = gate.actor();
  delete from traps.last_attempt_undo where student_id = gate.actor();
  delete from traps.item_deferrals where student_id = gate.actor();
  delete from traps.item_schedule where student_id = gate.actor();
  delete from traps.qbank_resets where student_id = gate.actor();
  delete from traps.diagnostics where student_id = gate.actor();
  delete from traps.attempts where student_id = gate.actor();
  delete from traps.entries where student_id = gate.actor();
  delete from traps.gt_logs where student_id = gate.actor();
  delete from traps.student_concepts where student_id = gate.actor();
  delete from traps.prefs where student_id = gate.actor();
end;
$$;

create or replace function traps.export_my_data() returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;

  v_student := gate.actor();

  return jsonb_build_object(
    'gtLogs', coalesce((
      select jsonb_agg(to_jsonb(g) order by g.created_at)
      from traps.gt_logs g where g.student_id = v_student
    ), '[]'::jsonb),
    'entries', coalesce((
      select jsonb_agg(to_jsonb(e) order by e.created_at)
      from traps.entries e where e.student_id = v_student
    ), '[]'::jsonb),
    'studentConcepts', coalesce((
      select jsonb_agg(to_jsonb(sc))
      from traps.student_concepts sc where sc.student_id = v_student
    ), '[]'::jsonb),
    'attempts', coalesce((
      select jsonb_agg(to_jsonb(a) order by a.id)
      from traps.attempts a where a.student_id = v_student
    ), '[]'::jsonb),
    'schedule', coalesce((
      select jsonb_agg(to_jsonb(s) order by s.item_id)
      from traps.item_schedule s where s.student_id = v_student
    ), '[]'::jsonb),
    'diagnostics', coalesce((
      select jsonb_agg(to_jsonb(d) order by d.started_at)
      from traps.diagnostics d where d.student_id = v_student
    ), '[]'::jsonb),
    'questionNotes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'itemId', qn.item_id,
        'note', qn.note,
        'createdAt', qn.created_at,
        'updatedAt', qn.updated_at
      ) order by qn.updated_at desc, qn.item_id)
      from traps.question_notes qn where qn.student_id = v_student
    ), '[]'::jsonb),
    'questionHighlights', coalesce((
      select jsonb_agg(jsonb_build_object(
        'itemId', qh.item_id,
        'versionId', qh.version_id,
        'stem', qh.stem_ranges,
        'rationales', qh.rationale_ranges,
        'createdAt', qh.created_at,
        'updatedAt', qh.updated_at
      ) order by qh.updated_at desc, qh.item_id, qh.version_id)
      from traps.question_highlights qh where qh.student_id = v_student
    ), '[]'::jsonb),
    'bookmarkTags', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', bt.id,
        'label', bt.label,
        'createdAt', bt.created_at,
        'updatedAt', bt.updated_at
      ) order by bt.created_at asc, bt.id asc)
      from traps.bookmark_tags bt where bt.student_id = v_student
    ), '[]'::jsonb),
    'savedItemTags', coalesce((
      select jsonb_agg(jsonb_build_object(
        'itemId', sit.item_id,
        'tagKey', sit.tag_key,
        'createdAt', sit.created_at
      ) order by sit.created_at asc, sit.item_id asc, sit.tag_key asc)
      from traps.saved_item_tags sit where sit.student_id = v_student
    ), '[]'::jsonb),
    'flashcardDecks', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', fd.id,
        'name', fd.name,
        'createdAt', fd.created_at,
        'updatedAt', fd.updated_at
      ) order by fd.created_at asc, fd.id asc)
      from traps.flashcard_decks fd where fd.student_id = v_student
    ), '[]'::jsonb),
    'flashcards', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', fc.id,
        'deckId', fc.deck_id,
        'cardType', fc.card_type,
        'front', fc.front,
        'back', fc.back,
        'sourceItemId', fc.source_item_id,
        'sourceSubject', fc.source_subject,
        'sourceTitle', fc.source_title,
        'intervalDays', fc.interval_days,
        'dueOn', to_char(fc.due_on, 'YYYY-MM-DD'),
        'reps', fc.reps,
        'lapses', fc.lapses,
        'lastReviewedAt', fc.last_reviewed_at,
        'createdAt', fc.created_at,
        'updatedAt', fc.updated_at
      ) order by fc.created_at asc, fc.id asc)
      from traps.flashcards fc where fc.student_id = v_student
    ), '[]'::jsonb),
    'prefs', coalesce((
      select jsonb_build_object(
        'exam', p.exam,
        'showMarks', p.show_marks,
        'reminder', p.reminder,
        'reminderTz', p.reminder_tz,
        'reminderEnabled', p.reminder_enabled,
        'reminderChannel', p.reminder_channel,
        'targetSitting', to_char(p.target_sitting, 'YYYY-MM-DD'),
        'dailyMinutes', p.daily_minutes,
        'weeklySchedule', to_jsonb(p.weekly_schedule),
        'dailyNewCap', p.daily_new_cap,
        'dailyReviewCap', p.daily_review_cap,
        'desiredRetention', p.desired_retention,
        'leechThreshold', p.leech_threshold,
        'leechAction', p.leech_action,
        'theme', p.theme,
        'textSize', p.text_size,
        'onboardingStartedAt', p.onboarding_started_at,
        'onboardingCompletedAt', p.onboarding_completed_at,
        'onboardingSkippedAt', p.onboarding_skipped_at
      )
      from traps.prefs p where p.student_id = v_student
    ), 'null'::jsonb)
  );
end;
$$;

commit;
