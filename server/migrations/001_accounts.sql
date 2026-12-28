-- Accounts: players, how they sign in, their finished games, and their saved games.
--
-- The API works out who is asking and passes their ID in. The functions apply the rules for
-- combining results from many devices, each in one step so nothing can come between.

-- ---- Players and signing in ----

create table players (
    id uuid primary key default gen_random_uuid(),
    google_id text not null unique,            -- never changes, unlike an email address
    email text not null,                       -- only to show who is signed in
    created_at timestamptz not null default now(),
    records_cleared_at timestamptz             -- results from before this no longer count
);

-- One row for each browser that is signed in. Tokens are kept as hashes, so a copy of this
-- table can't be used to sign in.
create table sessions (
    token_hash bytea primary key,
    player_id uuid not null references players on delete cascade,
    last_used_at timestamptz not null default now()
);
create index on sessions (player_id);

-- Hands a finished sign-in back to the page that started it. Each works once, for a minute.
create table sign_in_codes (
    code_hash bytea primary key,
    player_id uuid not null references players on delete cascade,
    challenge text not null,                   -- a hash of the secret held by that page
    created_at timestamptz not null default now()
);
create index on sign_in_codes (player_id);

-- ---- Records and saves ----

-- One row for each finished game. Totals are worked out from these, never stored.
create table results (
    player_id uuid not null references players on delete cascade,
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
        and length(stats::text) < 300
    )
);

-- Totals from before a player signed in, which can't be turned back into separate games.
create table record_imports (
    player_id uuid not null references players on delete cascade,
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
        and length(best::text) < 300
    )
);

-- Everything a game has saved, or the player's appearance settings, compressed by the browser.
create table saves (
    player_id uuid not null references players on delete cascade,
    key text not null check (length(key) between 1 and 40), -- a game, or 'appearance'
    data text not null check (length(data) <= 100000), -- gzip, as base64
    revision integer not null default 1,       -- spots changes made on two devices
    change_id uuid not null,                   -- lets a device recognise its own change
    played_at timestamptz not null,            -- when it was last played, from the device
    primary key (player_id, key)
);

-- ---- Combining records ----

-- The two sets of numbers combined, keeping the higher of each.
create function higher_of_each(a jsonb, b jsonb) returns jsonb
language sql immutable as $$
    select coalesce(jsonb_object_agg(key, value), '{}')
    from (
        select key, max(value::numeric) as value
        from (select * from jsonb_each_text(a) union all select * from jsonb_each_text(b)) as pairs
        group by key
    ) as highest;
$$;

-- Adds finished games: [{ id, game, level, won, isCounted, stats, finishedAt }].
-- Sending the same game again is harmless: the first result stands. 2048 and Blackjack send
-- their best so far while they are being played, so those keep the higher of each number.
create function send_results(player uuid, results jsonb) returns void
language plpgsql as $$
declare
    cleared_at timestamptz;
    item jsonb;
    finished timestamptz;
begin
    if jsonb_array_length(results) > 500 then
        raise exception 'Send at most 500 results at a time';
    end if;
    -- Waits for clear_records(), so a result can't slip in while records are being cleared.
    select records_cleared_at into cleared_at from players where id = player for share;

    -- In a fixed order, so two devices sending at once can't block each other.
    for item in select value from jsonb_array_elements(results) order by value ->> 'id' loop
        -- A device's clock can be ahead. Refusing its results would leave it unable to sync.
        finished := least((item ->> 'finishedAt')::timestamptz, now());
        continue when finished <= cleared_at;

        insert into results as saved (player_id, id, game, level, won, is_counted, stats, finished_at)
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
            stats = higher_of_each(saved.stats, excluded.stats),
            finished_at = greatest(saved.finished_at, excluded.finished_at)
        where saved.game = excluded.game and saved.game in ('2048', 'blackjack');
    end loop;

    -- About 27 games a day for five years. This only stops an account filling the database.
    if (select count(*) from results as saved where saved.player_id = player) > 50000 then
        raise exception 'Too many results' using errcode = 'program_limit_exceeded';
    end if;
end;
$$;

-- Adds a device's records from before the player signed in, in the shape the browser keeps
-- them: { [game]: { [level]: { played, won, streak, ... } } }. A repeat of a batch is ignored.
create function import_records(player uuid, import_id uuid, records jsonb, taken_at timestamptz) returns void
language plpgsql as $$
declare
    cleared_at timestamptz;
    taken timestamptz := least(import_records.taken_at, now());
begin
    select records_cleared_at into cleared_at from players where id = player for share;
    if taken <= cleared_at then
        return;
    end if;

    insert into record_imports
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

    -- Each device adds about 25 at most.
    if (select count(*) from record_imports as saved where saved.player_id = player) > 2000 then
        raise exception 'Too many imported records' using errcode = 'program_limit_exceeded';
    end if;
end;
$$;

-- The player's totals, in the same shape the browser keeps them. The rules match JG.records.
create function my_records(player uuid) returns jsonb
language sql stable as $$
    with my_results as (
        select * from results where player_id = player
    ),
    my_imports as (
        select * from record_imports where player_id = player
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
create function clear_records(player uuid) returns void
language plpgsql as $$
begin
    update players set records_cleared_at = now() where id = player;
    delete from results where player_id = player;
    delete from record_imports where player_id = player;
end;
$$;
