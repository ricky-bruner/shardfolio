-- =============================================================================
-- Contact handles: how other collectors can reach you about trades and sales
-- =============================================================================
--
-- Shardfolio doesn't carry messages; collectors arrange deals wherever they
-- already talk. These optional handles say where. They live apart from
-- profiles so only signed-in collectors can read them (profiles are open to
-- anyone), and only while the owner's collection is public.

create table public.profile_contacts (
  user_id    uuid primary key default auth.uid()
             references public.profiles (id) on delete cascade,
  ebay       text check (ebay ~ '^[A-Za-z0-9._-]{1,64}$'),
  mercari    text check (mercari ~ '^[0-9]{3,15}$'),          -- mercari.com/u/<id>
  reddit     text check (reddit ~ '^[A-Za-z0-9_-]{3,20}$'),
  discord    text check (discord ~ '^[a-z0-9_.]{2,32}$'),
  instagram  text check (instagram ~ '^[A-Za-z0-9._]{1,30}$'),
  note       text check (char_length(note) <= 160),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger set_updated_at before update on public.profile_contacts
  for each row execute function public.set_updated_at();

alter table public.profile_contacts enable row level security;

create policy "Contacts are for signed-in collectors" on public.profile_contacts
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or exists (
      select 1 from public.profiles p
      where p.id = profile_contacts.user_id and p.is_public
    )
  );
create policy "Users can add their own contacts" on public.profile_contacts
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "Users can edit their own contacts" on public.profile_contacts
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "Users can remove their own contacts" on public.profile_contacts
  for delete to authenticated using (user_id = (select auth.uid()));

revoke all on public.profile_contacts from anon, authenticated;
grant select on public.profile_contacts to authenticated;
grant insert (ebay, mercari, reddit, discord, instagram, note) on public.profile_contacts to authenticated;
grant update (ebay, mercari, reddit, discord, instagram, note) on public.profile_contacts to authenticated;
grant delete on public.profile_contacts to authenticated;
