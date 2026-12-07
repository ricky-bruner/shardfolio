-- =============================================================================
-- Account settings: private by default, private notes, delete your account
-- =============================================================================
--
-- Run once in the Supabase SQL Editor after the initial schema.

-- -----------------------------------------------------------------------------
-- Collections start private
-- -----------------------------------------------------------------------------

-- Sharing your collection is something you opt into on the account page.
alter table public.profiles alter column is_public set default false;

-- Nobody could choose before the account page existed, so everyone starts
-- private and opts in from there.
update public.profiles set is_public = false where is_public;


-- -----------------------------------------------------------------------------
-- Notes are always private
-- -----------------------------------------------------------------------------

-- Row-level security works per row, and a public collection's rows are
-- readable by everyone, so notes live in their own owner-only table.
create table public.user_shard_notes (
  user_id    uuid not null,
  shard_id   bigint not null,
  notes      text not null check (char_length(notes) between 1 and 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, shard_id),
  foreign key (user_id, shard_id)
    references public.user_shards (user_id, shard_id) on delete cascade
);

insert into public.user_shard_notes (user_id, shard_id, notes)
  select user_id, shard_id, notes from public.user_shards
  where notes is not null and notes <> '';

alter table public.user_shards drop column notes;

create trigger set_updated_at before update on public.user_shard_notes
  for each row execute function public.set_updated_at();

alter table public.user_shard_notes enable row level security;

create policy "Notes are visible only to their owner" on public.user_shard_notes
  for select to authenticated using (user_id = (select auth.uid()));
create policy "Users can add their own notes" on public.user_shard_notes
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "Users can edit their own notes" on public.user_shard_notes
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "Users can remove their own notes" on public.user_shard_notes
  for delete to authenticated using (user_id = (select auth.uid()));

grant select, insert, update, delete on public.user_shard_notes to authenticated;


-- -----------------------------------------------------------------------------
-- Delete your own account
-- -----------------------------------------------------------------------------

-- The site has no server, so it can't use the admin API. This runs with the
-- function owner's rights but only ever deletes the caller. Deleting the
-- auth user removes the profile, which removes the collection and notes.
create function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'Not signed in';
  end if;
  delete from auth.users where id = me;
end;
$$;

revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
