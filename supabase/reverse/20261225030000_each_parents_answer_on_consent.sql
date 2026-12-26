-- Reverse of 20261225030000_each_parents_answer_on_consent.sql: drops the
-- consent page's words, the school's contact, the parents' answers and their
-- functions. Nothing older reads them. The answers are proof of consent: once
-- a real parent has answered, keep a copy before running this.

set lock_timeout = '10s';

drop function public.set_family_consent_contact(uuid, uuid, text, text);
drop function public.families_consent(uuid);
drop function public.child_consents(uuid);
drop function public.answer_consent(uuid[], uuid, boolean, boolean, integer, text, integer, jsonb);
drop function public.parent_consents();
drop function public.consent_words();
drop function public.family_consent_standing(uuid);
drop function public.family_consent_speaks_for(uuid, uuid, uuid);
drop function public.family_consent_contact(uuid);
drop function public.family_consent_school(uuid);
drop function public.family_consent_version();
drop table public.family_consent_answers;
drop table public.family_consent_contacts;
drop table public.family_consent_words;
drop function public.family_consent_kept();
