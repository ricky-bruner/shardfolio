-- Admins aren't held to the 30-reports-a-day cap (for entering a backlog of
-- sales); everyone else is. Otherwise the same as check_shard_sale before.

create or replace function public.check_shard_sale()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.sold_on > current_date + 1 then
    raise exception 'A sale can''t be in the future';
  end if;
  if exists (
    select 1
    from public.shards sh
    join public.designs d on d.id = sh.design_id
    join public.sets st on st.id = d.set_id
    join public.series se on se.id = st.series_id
    where sh.id = new.shard_id
      and (sh.status in ('teased', 'announced') or se.status in ('teased', 'announced'))
  ) then
    raise exception 'That shard isn''t out yet';
  end if;
  if not public.is_admin()
     and (select count(*) from public.shard_sales
          where reporter_id = new.reporter_id and created_at > now() - interval '1 day') >= 30 then
    raise exception 'That''s the most sales you can report in a day';
  end if;
  return new;
end;
$$;
revoke execute on function public.check_shard_sale() from public, anon, authenticated;
