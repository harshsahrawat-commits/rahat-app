-- What a family's upload answered, beside the file, for staff who already
-- receive it (#791). The principal sends 4-A's parents "Aadhaar photo",
-- asking each family for "A photo of the child's Aadhaar card", and Aarav's
-- mother uploads a PDF. On Aarav's page, From the family, the principal sees
-- what the notice asked for and its title; the 4-A Class teacher, who may read
-- Aarav and so receives the file through notice_files_given() (migration
-- 20261111060000), saw only the name the parent's phone gave it ("scan.pdf"),
-- because they may read neither the notice nor what it carries.
--
-- child_family_files() answers, for each family upload of the child the
-- person may already read (the same check as notice_files_given()), the
-- newest for each notice with the notice's title and the words it asked for.
-- The widening is narrow: a member of staff learns a notice's title and its
-- request only beside a file they already receive for a child they may read.
-- Nothing else changes; the deployed child page keeps reading as before until
-- the code that reads through this function is deployed.
--
-- REVERSE: supabase/reverse/20261112230000_child_family_files.sql.

set lock_timeout = '5s';

create function public.child_family_files(p_student uuid)
returns table (notice_id uuid, file_row_id uuid, original_name text, given_at timestamptz, notice_title text, asks_file text)
language sql stable security definer set search_path = '' as $$
  select x.notice_id, x.file_row_id, x.original_name, x.given_at, x.notice_title, x.asks_file
    from (
      select distinct on (nf.notice_id)
             nf.notice_id, nf.id as file_row_id, f.original_name, nf.given_at, n.title as notice_title, a.asks_file
        from public.notice_files nf
        join public.files f on f.id = nf.file_id and f.erasing_since is null
        join public.notices n on n.id = nf.notice_id
        left join public.notice_attachments a on a.notice_id = nf.notice_id
       where nf.student_id = p_student
         and (nf.notice_id in (select public.notices_i_sent())
              or (public.is_school_staff(nf.school_id)
                  and (public.is_admin(nf.school_id)
                       or nf.school_id in (select public.schools_i_principal())
                       or nf.student_id in (select public.children_in_scope('pupils.details')))))
       order by nf.notice_id, nf.given_at desc
    ) x
   order by x.given_at desc;
$$;
revoke execute on function public.child_family_files(uuid) from public, anon;
grant execute on function public.child_family_files(uuid) to authenticated;
comment on function public.child_family_files(uuid) is
  'The files a child''s family uploaded in answer to notices, the newest for each notice, newest first: the notice, the notice_files row the download names, the file''s name, when, the notice''s title and what it asked for. For whoever reads the upload through notice_files_given(): the notice''s sender, and the admin, the principal and staff who may read the child.';
