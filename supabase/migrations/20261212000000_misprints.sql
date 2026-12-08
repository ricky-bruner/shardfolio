-- =============================================================================
-- Misprints
-- =============================================================================
--
-- Run once in the Supabase SQL Editor after the earlier migrations.

-- What went wrong: the packaging ('box', e.g. wrong art on the box) or the
-- plate itself ('shard', e.g. a misspelled name).
create type public.misprint_kind as enum ('box', 'shard');

-- A known misprint of one shard. Part of the catalog: anyone can read it,
-- only admins can change it. A misprint that hit several finishes of a design
-- is one row per shard.
create table public.misprints (
  id          bigint generated always as identity primary key,
  shard_id    bigint not null references public.shards (id),  -- restrict
  kind        public.misprint_kind not null,
  -- What it says or shows instead, as collectors refer to it: 'Talia Young'.
  label       text not null check (char_length(label) between 1 and 80),
  description text check (char_length(description) <= 1000),
  -- Displate sent out corrected versions.
  replaced    boolean not null default false,
  source_url  text check (source_url ~ '^https://'),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index misprints_shard_id_idx on public.misprints (shard_id);
create trigger set_updated_at before update on public.misprints
  for each row execute function public.set_updated_at();

-- Misprints a user owns. Kept apart from user_shards on purpose: owning a
-- misprint never counts toward completing a set. Visible like the rest of
-- the collection (yours always; others' only on a public profile).
create table public.user_misprints (
  user_id     uuid not null references public.profiles (id) on delete cascade,
  misprint_id bigint not null references public.misprints (id) on delete cascade,
  quantity    integer not null default 1 check (quantity > 0),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  primary key (user_id, misprint_id)
);
create index user_misprints_misprint_id_idx on public.user_misprints (misprint_id);
create trigger set_updated_at before update on public.user_misprints
  for each row execute function public.set_updated_at();

alter table public.misprints      enable row level security;
alter table public.user_misprints enable row level security;

create policy "Catalog is readable by everyone" on public.misprints
  for select to anon, authenticated using (true);
create policy "Admins can add catalog rows" on public.misprints
  for insert to authenticated with check ((select public.is_admin()));
create policy "Admins can edit catalog rows" on public.misprints
  for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "Admins can delete catalog rows" on public.misprints
  for delete to authenticated using ((select public.is_admin()));

create policy "Collections follow profile visibility" on public.user_misprints
  for select to anon, authenticated
  using (
    user_id = (select auth.uid())
    or exists (
      select 1 from public.profiles p
      where p.id = user_misprints.user_id and p.is_public
    )
  );
create policy "Users can add to their own collection" on public.user_misprints
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "Users can edit their own collection" on public.user_misprints
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "Users can remove from their own collection" on public.user_misprints
  for delete to authenticated using (user_id = (select auth.uid()));

grant select on public.misprints, public.user_misprints to anon, authenticated;
grant insert, update, delete on public.misprints, public.user_misprints to authenticated;
