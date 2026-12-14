-- Collector page customization: how a collector's public page looks.
--
--   page_background   one of the card backgrounds behind the page header
--                     (null = the standard night band). Like card_background,
--                     only the value's shape is checked; unknown ones show as
--                     the standard band.
--   page_accent       a colour for links, tabs and progress bars, from a
--                     fixed, readability-checked list (null = violet).
--   page_title        an achievement they've earned, shown under their name.
--   page_default_tab  the tab visitors land on (null = Owned).
--   page_hidden_tabs  tabs left off their page. Only hides the tab: the data
--                     stays as public as the collection itself.

alter table public.profiles
  add column if not exists page_background text check (page_background ~ '^[a-z]{2,20}$'),
  add column if not exists page_accent text
    check (page_accent in ('violet', 'teal', 'amber', 'crimson', 'emerald', 'sky')),
  add column if not exists page_title text check (page_title ~ '^[a-z0-9_]{2,40}$'),
  add column if not exists page_default_tab text
    check (page_default_tab in ('owned', 'sets', 'favorites', 'wishlist', 'offering', 'misprints', 'ideas', 'achievements')),
  add column if not exists page_hidden_tabs text[] not null default '{}'
    check (page_hidden_tabs <@ array['sets', 'favorites', 'wishlist', 'offering', 'misprints', 'ideas', 'achievements']::text[]),
  -- The tab visitors land on can't be one that's hidden.
  add constraint profiles_page_default_shown
    check (page_default_tab is null or not (page_default_tab = any (page_hidden_tabs)));

grant update (page_background, page_accent, page_title, page_default_tab, page_hidden_tabs)
  on public.profiles to authenticated;

-- A title has to be an achievement they've earned (recorded, or awarded).
create or replace function public.check_page_title()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.page_title is not null
     and new.page_title is distinct from old.page_title
     and not exists (
       select 1 from public.collector_achievements a
       where a.user_id = new.id and a.code = new.page_title
     ) then
    raise exception 'You can only use an achievement you''ve earned as your title';
  end if;
  return new;
end;
$$;
revoke execute on function public.check_page_title() from public, anon, authenticated;

drop trigger if exists profiles_page_title_check on public.profiles;
create trigger profiles_page_title_check
  before update of page_title on public.profiles
  for each row execute function public.check_page_title();

-- An achievement taken away (an award revoked) stops being their title.
create or replace function public.clear_lost_title()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.profiles set page_title = null
  where id = old.user_id and page_title = old.code;
  return old;
end;
$$;
revoke execute on function public.clear_lost_title() from public, anon, authenticated;

drop trigger if exists collector_achievements_clear_title on public.collector_achievements;
create trigger collector_achievements_clear_title
  after delete on public.collector_achievements
  for each row execute function public.clear_lost_title();
