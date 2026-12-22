-- A school's own grade bands on its report cards, one set for each stage's card (#512).
--
-- WHY THIS EXISTS. A report card prints a Grade beside each subject's marks
-- for the term. Rahat works it out on CBSE's eight bands (A1 from 91, A2
-- from 81, B1 from 71, B2 from 61, C1 from 51, C2 from 41, D from 33, E
-- below), the same for every school: the owner's answer 4a of 3 November
-- 2026, with a school's own bands left for later (lib/documents/
-- card-marks.ts). On 5 December 2026 (audit F-122) the owner said a school's
-- way of grading is asked in its onboarding week, because schools grade
-- differently: a school that prints "A+, A, B" for Classes 3 to 5 would
-- otherwise see CBSE's grades on its cards and could not change them.
-- Report cards are already one per stage (Foundational, Preparatory,
-- Middle, Secondary; lib/documents/hpc.ts), so the grades are too.
--
-- WHAT IT DOES.
--   1. document_settings.grade_bands: a JSON object with a key for each
--      stage whose grades the school changed ("foundational", "preparatory",
--      "middle", "secondary"), each a list of bands highest first, such as
--      [{"grade": "A+", "from": 90}, ..., {"grade": "C", "from": 0}]. A stage
--      with no key prints CBSE's eight. The column's check keeps it so,
--      whoever writes the row.
--   2. grade_bands_ok(jsonb): whether one stage's list is sound: 2 to 12
--      bands, each a grade of 1 to 24 characters (no spaces at either end,
--      none repeated, whatever its capitals) and the whole percentage it
--      starts from, each lower than the one before, the last from 0, so
--      every percentage has exactly one grade.
--   3. school_grade_bands_ok(jsonb): the column's check, the four stages'
--      lists each sound and nothing else in the object.
--   4. set_grade_bands(school, stage, bands): the admin sets one stage's
--      bands from School set-up › Documents, or with null puts CBSE's back.
--
-- WHO READS AND WRITES. document_settings is read by the school's staff, as
-- before (20261101200000): the admin, and the Class teacher whose report
-- cards print the grades. Only set_grade_bands() writes the new column, as
-- the admin. No new grant to service_role: the clock prints no report card
-- (20261202120000 grants it the look's columns alone). An issued card keeps
-- the grades it was printed with, as every issued document keeps its bytes.
--
-- SAFE FOR THE APP DEPLOYED BEFORE IT. A new column, empty for every school,
-- which the deployed app neither reads nor writes; set_document_settings()
-- and the slide settings' functions name their own columns, so an insert by
-- them takes the empty default. Production holds no school.
--
-- REVERSE: supabase/reverse/20261222090000_report_card_grade_bands.sql.

set lock_timeout = '10s';

-- ─── 2 and 3. what a sound list of bands is ────────────────────────────────

create or replace function public.grade_bands_ok(p_bands jsonb) returns boolean
language plpgsql immutable set search_path = '' as $$
declare
  v_band jsonb;
  v_grade text;
  v_from numeric;
  v_last numeric := 101;
  v_seen text[] := '{}';
begin
  if p_bands is null or jsonb_typeof(p_bands) <> 'array' then
    return false;
  end if;
  if jsonb_array_length(p_bands) not between 2 and 12 then
    return false;
  end if;
  for v_band in select b.value from jsonb_array_elements(p_bands) as b(value) loop
    if jsonb_typeof(v_band) <> 'object' then
      return false;
    end if;
    -- A band is its grade and where it starts, and nothing else.
    if (select count(*) from jsonb_object_keys(v_band)) <> 2
       or jsonb_typeof(v_band -> 'grade') is distinct from 'string'
       or jsonb_typeof(v_band -> 'from') is distinct from 'number' then
      return false;
    end if;
    v_grade := v_band ->> 'grade';
    v_from := (v_band ->> 'from')::numeric;
    if v_grade <> btrim(v_grade) or char_length(v_grade) not between 1 and 24 or v_grade ~ '[[:cntrl:]]' then
      return false;
    end if;
    -- Whole percentages, highest first, none repeated; the first at most 100.
    if v_from <> trunc(v_from) or v_from < 0 or v_from >= v_last then
      return false;
    end if;
    if lower(v_grade) = any (v_seen) then
      return false;
    end if;
    v_seen := v_seen || lower(v_grade);
    v_last := v_from;
  end loop;
  -- The last band starts at 0, so every percentage has a grade.
  return v_last = 0;
end;
$$;
revoke execute on function public.grade_bands_ok(jsonb) from public, anon, authenticated, service_role;
comment on function public.grade_bands_ok(jsonb) is
  'Whether one report-card stage''s grade bands are sound: 2 to 12 bands, highest first, each {"grade", "from"} with a grade of 1 to 24 characters (trimmed, none repeated in any capitals) and a whole percentage lower than the one before, the last from 0. Called only by the column''s check and set_grade_bands().';

create or replace function public.school_grade_bands_ok(p_stages jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select case
    when p_stages is null or jsonb_typeof(p_stages) <> 'object' then false
    else not exists (
      select 1 from jsonb_each(p_stages) as s(stage, bands)
       where s.stage not in ('foundational', 'preparatory', 'middle', 'secondary')
          or not public.grade_bands_ok(s.bands)
    )
  end;
$$;
revoke execute on function public.school_grade_bands_ok(jsonb) from public, anon, authenticated, service_role;
comment on function public.school_grade_bands_ok(jsonb) is
  'Whether document_settings.grade_bands is sound: an object whose keys are report-card stages (foundational, preparatory, middle, secondary), each a sound list of bands (grade_bands_ok). The column''s check.';

-- ─── 1. the column ─────────────────────────────────────────────────────────

alter table public.document_settings add column grade_bands jsonb not null default '{}'::jsonb;
alter table public.document_settings add constraint document_settings_grade_bands_check
  check (public.school_grade_bands_ok(grade_bands));
comment on column public.document_settings.grade_bands is
  'The school''s own grade bands on its report cards, by stage (#512): {"middle": [{"grade": "A1", "from": 91}, ...]}, highest first, the last from 0. A stage with no key prints CBSE''s eight bands. Set by the admin with set_grade_bands().';

-- ─── 4. the admin sets a stage's grades ────────────────────────────────────

create or replace function public.set_grade_bands(p_school_id uuid, p_stage text, p_bands jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin(p_school_id) then
    raise exception 'only the school''s admin sets its report cards'' grades'
      using errcode = 'insufficient_privilege', hint = 'documents_not_admin';
  end if;
  if p_stage is null or p_stage not in ('foundational', 'preparatory', 'middle', 'secondary') then
    raise exception 'a report card''s stage is foundational, preparatory, middle or secondary'
      using errcode = 'check_violation', hint = 'documents_grades';
  end if;
  if p_bands is not null and not public.grade_bands_ok(p_bands) then
    raise exception 'grades go highest first, each from a whole percentage lower than the one before, the last from 0'
      using errcode = 'check_violation', hint = 'documents_grades';
  end if;
  insert into public.document_settings as ds (school_id, grade_bands, updated_by)
  values (
    p_school_id,
    case when p_bands is null then '{}'::jsonb else jsonb_build_object(p_stage, p_bands) end,
    (select auth.uid())
  )
  on conflict (school_id) do update
    set grade_bands = case when p_bands is null then ds.grade_bands - p_stage
                           else ds.grade_bands || jsonb_build_object(p_stage, p_bands) end,
        updated_by = excluded.updated_by;
end;
$$;
revoke execute on function public.set_grade_bands(uuid, text, jsonb) from public, anon, service_role;
grant execute on function public.set_grade_bands(uuid, text, jsonb) to authenticated;
comment on function public.set_grade_bands(uuid, text, jsonb) is
  'The admin sets the grade bands one report-card stage prints (a list grade_bands_ok() accepts), or with null puts CBSE''s eight back for that stage. Refuses anyone else (hint documents_not_admin) and an unsound list or stage (hint documents_grades).';
