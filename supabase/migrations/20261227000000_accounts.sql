-- Accounts: players, their finished games, and their saved games and settings.
--
-- Players can read their own rows. They can only change them through the functions below,
-- which work out who is asking and apply the rules for combining results from many devices.

-- ---- Tables ----

create table public.players (
    id uuid primary key default gen_random_uuid(),
    auth_user_id uuid not null unique references auth.users on delete cascade,
    created_at timestamptz not null default now(),
    records_cleared_at timestamptz             -- results from before this no longer count
);

-- One row for each finished game. Totals are worked out from these, never stored.
create table public.results (
    player_id uuid not null references public.players on delete cascade,
    id uuid not null,                          -- made when the game starts, and kept in its save
    game text not null check (length(game) between 1 and 40),
    level text not null default 'all' check (length(level) between 1 and 40),
    won boolean,                               -- null for a draw, or a game without winners
    is_counted boolean not null,               -- false when only the best values matter
    stats jsonb not null default '{}',         -- numbers, such as time, moves, score and guesses
    finished_at timestamptz not null,
    primary key (player_id, id),
    check (
        jsonb_typeof(stats) = 'object'
        and not jsonb_path_exists(stats, 'strict $.* ? (@.type() != "number")')
        and length(stats::text) < 1000
    )
);

-- Totals from before a player signed in, which can't be turned back into separate games.
create table public.record_imports (
    player_id uuid not null references public.players on delete cascade,
    id uuid not null,                          -- made once for each batch of guest records
    game text not null check (length(game) between 1 and 40),
    level text not null default 'all' check (length(level) between 1 and 40),
    played integer not null default 0 check (played >= 0),
    won integer not null default 0 check (won >= 0),
    streak integer not null default 0 check (streak >= 0),
    longest_streak integer not null default 0 check (longest_streak >= 0),
    guesses integer not null default 0 check (guesses >= 0),
    unknown_guesses integer not null default 0 check (unknown_guesses >= 0),
    best jsonb not null default '{}',
    taken_at timestamptz not null,             -- when the device stopped adding to these totals
    primary key (player_id, id, game, level),
    check (
        jsonb_typeof(best) = 'object'
        and not jsonb_path_exists(best, 'strict $.* ? (@.type() != "number")')
        and length(best::text) < 1000
    )
);

-- Games in progress and settings, stored as the browser saves them.
create table public.saves (
    player_id uuid not null references public.players on delete cascade,
    key text not null check (length(key) between 1 and 100), -- such as 'freecell.game'
    data jsonb check (length(data::text) < 1000000),         -- null once a game is finished
    revision integer not null default 1,       -- spots changes made on two devices
    played_at timestamptz not null,            -- when it was last played, from the device
    primary key (player_id, key)
);

-- ---- Access ----

alter table public.players enable row level security;
alter table public.results enable row level security;
alter table public.record_imports enable row level security;
alter table public.saves enable row level security;

-- Supabase may give new tables to everyone, so take everything back and allow only reading.
revoke all on public.players, public.results, public.record_imports, public.saves from public, anon, authenticated;
grant select on public.players, public.results, public.record_imports, public.saves to authenticated;

create policy "Players see themselves" on public.players for select to authenticated
    using (auth_user_id = (select auth.uid()));

create policy "Players see their own results" on public.results for select to authenticated
    using (player_id = (select id from public.players where auth_user_id = (select auth.uid())));

create policy "Players see their own imports" on public.record_imports for select to authenticated
    using (player_id = (select id from public.players where auth_user_id = (select auth.uid())));

create policy "Players see their own saves" on public.saves for select to authenticated
    using (player_id = (select id from public.players where auth_user_id = (select auth.uid())));

-- ---- Helpers, which the site can't call ----

create schema private;

-- The two sets of numbers combined, keeping the higher of each.
create function private.higher_of_each(a jsonb, b jsonb) returns jsonb
language sql immutable set search_path = '' as $$
    select coalesce(jsonb_object_agg(key, value), '{}')
    from (
        select key, max(value::numeric) as value
        from (select * from jsonb_each_text(a) union all select * from jsonb_each_text(b)) as pairs
        group by key
    ) as highest;
$$;

-- ---- Functions the site calls ----
-- The ones that change something run as their owner, since players can't write to the tables.

-- The signed-in player's ID. Creates their player the first time.
create function public.current_player() returns uuid
language plpgsql security definer set search_path = '' as $$
declare
    player uuid;
begin
    if auth.uid() is null then
        raise exception 'Not signed in' using errcode = '42501';
    end if;
    select id into player from public.players where auth_user_id = auth.uid();
    if player is null then
        insert into public.players (auth_user_id) values (auth.uid()) on conflict do nothing;
        select id into player from public.players where auth_user_id = auth.uid();
    end if;
    return player;
end;
$$;

-- Adds finished games: [{ id, game, level, won, isCounted, stats, finishedAt }].
-- Sending the same game again is harmless: the first result stands. 2048 and Blackjack send
-- their best so far while they are being played, so those keep the higher of each number.
create function public.send_results(results jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
    player uuid := public.current_player();
    cleared_at timestamptz;
    item jsonb;
    finished timestamptz;
begin
    if jsonb_array_length(results) > 500 then
        raise exception 'Send at most 500 results at a time';
    end if;
    -- Waits for clear_records(), so a result can't slip in while records are being cleared.
    select records_cleared_at into cleared_at from public.players where id = player for share;

    -- In a fixed order, so two devices sending at once can't block each other.
    for item in select value from jsonb_array_elements(results) order by value ->> 'id' loop
        -- A device's clock can be ahead. Refusing its results would leave it unable to sync.
        finished := least((item ->> 'finishedAt')::timestamptz, now());
        continue when finished <= cleared_at;

        insert into public.results as saved (player_id, id, game, level, won, is_counted, stats, finished_at)
        values (
            player,
            (item ->> 'id')::uuid,
            item ->> 'game',
            coalesce(item ->> 'level', 'all'),
            (item ->> 'won')::boolean,
            (item ->> 'isCounted')::boolean,
            coalesce(item -> 'stats', '{}'),
            finished
        )
        on conflict (player_id, id) do update set
            stats = private.higher_of_each(saved.stats, excluded.stats),
            finished_at = greatest(saved.finished_at, excluded.finished_at)
        where saved.game = excluded.game and saved.game in ('2048', 'blackjack');
    end loop;
end;
$$;

-- Adds a device's records from before the player signed in, in the shape the browser keeps
-- them: { [game]: { [level]: { played, won, streak, ... } } }. A repeat of a batch is ignored.
create function public.import_records(import_id uuid, records jsonb, taken_at timestamptz) returns void
language plpgsql security definer set search_path = '' as $$
declare
    player uuid := public.current_player();
    cleared_at timestamptz;
    taken timestamptz := least(import_records.taken_at, now());
begin
    select records_cleared_at into cleared_at from public.players where id = player for share;
    if taken <= cleared_at then
        return;
    end if;

    insert into public.record_imports
        (player_id, id, game, level, played, won, streak, longest_streak, guesses, unknown_guesses, best, taken_at)
    select
        player, import_id, games.key, levels.key,
        coalesce((levels.value ->> 'played')::integer, 0),
        coalesce((levels.value ->> 'won')::integer, 0),
        coalesce((levels.value ->> 'streak')::integer, 0),
        coalesce((levels.value ->> 'longestStreak')::integer, 0),
        coalesce((levels.value ->> 'guesses')::integer, 0),
        coalesce((levels.value ->> 'unknownGuesses')::integer, 0),
        coalesce(levels.value -> 'best', '{}'),
        taken
    from jsonb_each(records) as games
    cross join jsonb_each(games.value) as levels
    on conflict do nothing;
end;
$$;

-- The player's totals, in the same shape the browser keeps them. The rules match JG.records.
create function public.my_records() returns jsonb
language sql stable set search_path = '' as $$
    with me as (
        select id from public.players where auth_user_id = auth.uid()
    ),
    my_results as (
        select * from public.results where player_id = (select id from me)
    ),
    my_imports as (
        select * from public.record_imports where player_id = (select id from me)
    ),

    -- Everything that affects a streak, in order. A loss ends one, and an import starts one
    -- off from where the device had got to. Each of those begins a new run.
    events as (
        select game, level, finished_at as happened_at, 1 as place, id,
            won is false as starts_run, (won is true)::integer as adds
        from my_results where is_counted
        union all
        select game, level, taken_at, 0, id, true, streak
        from my_imports where played > 0
    ),
    numbered as (
        select *, count(*) filter (where starts_run)
            over (partition by game, level order by happened_at, place, id) as run
        from events
    ),
    runs as (
        select game, level, run, sum(adds) as streak from numbered group by game, level, run
    ),
    streaks as (
        select game, level, max(streak) as longest, (array_agg(streak order by run desc))[1] as latest
        from runs group by game, level
    ),

    counts as (
        select game, level, sum(played) as played, sum(won) as won, sum(guesses) as guesses,
            sum(unknown_guesses) as unknown_guesses, max(longest_streak) as longest_streak
        from (
            select game, level, is_counted::integer as played, (is_counted and won is true)::integer as won,
                case when is_counted and won then coalesce((stats ->> 'guesses')::numeric, 0) else 0 end as guesses,
                0 as unknown_guesses, 0 as longest_streak
            from my_results
            union all
            select game, level, played, won, guesses, unknown_guesses, longest_streak from my_imports
        ) as parts
        group by game, level
    ),

    -- Keep this list the same as `fields` in shared/records.js.
    fields (name, lower_is_better) as (
        values ('time', true), ('moves', true), ('cardsLeft', true), ('lowScore', true),
            ('score', false), ('tile', false), ('chips', false)
    ),
    bests as (
        select game, level, jsonb_object_agg(name, value) as best
        from (
            select game, level, name,
                case when lower_is_better then min(entry.value::numeric) else max(entry.value::numeric) end as value
            from (
                select game, level, stats from my_results
                union all
                select game, level, best from my_imports
            ) as sources
            cross join jsonb_each_text(stats) as entry
            join fields on fields.name = entry.key
            group by game, level, name, lower_is_better
        ) as each_best
        group by game, level
    ),

    levels as (
        select counts.game, jsonb_object_agg(counts.level, jsonb_build_object(
            'played', counts.played,
            'won', counts.won,
            'streak', coalesce(streaks.latest, 0),
            'longestStreak', greatest(streaks.longest, counts.longest_streak),
            'guesses', counts.guesses,
            'unknownGuesses', counts.unknown_guesses,
            'best', coalesce(bests.best, '{}')
        )) as records
        from counts
        left join streaks using (game, level)
        left join bests using (game, level)
        group by counts.game
    )
    select coalesce(jsonb_object_agg(game, records), '{}') from levels;
$$;

-- Forgets all of the player's records. Games finished before now are ignored if a device that
-- was offline sends them later.
create function public.clear_records() returns void
language plpgsql security definer set search_path = '' as $$
declare
    player uuid := public.current_player();
begin
    update public.players set records_cleared_at = now() where id = player;
    delete from public.results where player_id = player;
    delete from public.record_imports where player_id = player;
end;
$$;

-- Saves games in progress and settings: [{ key, data, revision, playedAt }], where `revision`
-- is the one the device last saw, or 0. If another device has saved since then, the copy
-- played most recently wins.
-- Returns [{ key, isAccepted, revision, playedAt, data }]. When a save wasn't accepted, `data`
-- is the newer one to use instead.
create function public.send_saves(saves jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
    player uuid := public.current_player();
    item jsonb;
    current public.saves;
    is_accepted boolean;
    answers jsonb := '[]';
begin
    if jsonb_array_length(saves) > 100 then
        raise exception 'Send at most 100 saves at a time';
    end if;

    for item in select value from jsonb_array_elements(saves) order by value ->> 'key' loop
        insert into public.saves as saved (player_id, key, data, played_at)
        values (
            player,
            item ->> 'key',
            nullif(item -> 'data', 'null'),
            least((item ->> 'playedAt')::timestamptz, now())
        )
        on conflict (player_id, key) do update set
            data = excluded.data,
            played_at = excluded.played_at,
            revision = saved.revision + 1
        where saved.revision = (item ->> 'revision')::integer or saved.played_at < excluded.played_at
        returning * into current;

        is_accepted := found;
        if not is_accepted then
            select * into current from public.saves as saved
            where saved.player_id = player and saved.key = item ->> 'key';
        end if;
        answers := answers || jsonb_build_object(
            'key', current.key,
            'isAccepted', is_accepted,
            'revision', current.revision,
            'playedAt', current.played_at,
            'data', case when is_accepted then null else current.data end
        );
    end loop;

    -- The site uses about 40 keys. This only stops an account being used as free storage.
    if (select count(*) from public.saves as saved where saved.player_id = player) > 200 then
        raise exception 'Too many saves';
    end if;
    return answers;
end;
$$;

-- Only signed-in players can call these. Postgres lets everyone call new functions otherwise.
revoke execute on all functions in schema public from public, anon;
revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function
    public.current_player(),
    public.send_results(jsonb),
    public.import_records(uuid, jsonb, timestamptz),
    public.my_records(),
    public.clear_records(),
    public.send_saves(jsonb)
to authenticated;
