-- Lets players delete their own account.

-- Deletes the signed-in player's account. Everything else they have goes with it, because
-- every table leads back to auth.users with "on delete cascade".
create function public.delete_account() returns void
language plpgsql security definer set search_path = '' as $$
begin
    if auth.uid() is null then
        raise exception 'Not signed in' using errcode = '42501';
    end if;
    -- Supabase's sign-in log holds the player's name and email address, but isn't linked to
    -- the user, so it wouldn't be deleted along with them.
    delete from auth.audit_log_entries where payload ->> 'actor_id' = auth.uid()::text;
    delete from auth.users where id = auth.uid();
end;
$$;

revoke execute on function public.delete_account() from public, anon;
grant execute on function public.delete_account() to authenticated;
