-- Nobody needs to call trigger functions directly.
--
-- Trigger functions run when their table changes, whoever makes the change:
-- Postgres checks the right to call them only when the trigger is created.
-- Taking that right away from everyone else clears the Security Advisor's
-- "Public Can Execute SECURITY DEFINER Function" warning for them (such as
-- handle_new_user, which sets up a profile at sign-up) and changes nothing
-- on the site.

do $$
declare
  f regprocedure;
begin
  for f in
    select p.oid::regprocedure
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prorettype = 'trigger'::regtype
      and p.prosecdef
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
  end loop;
end;
$$;
