-- Leaderboards, and the daily word in Five Letters. Both are made only from what the server
-- worked out itself. Places are never stored, only worked out when asked for.

alter table players
    add column is_listed boolean not null default false,  -- has asked to be on the leaderboards
    add column is_blocked boolean not null default false; -- set by hand, to take someone off them

-- Online games of Four in a Row between two accounts, for the leaderboard. Draws aren't kept.
create table online_results (
    id uuid primary key,                       -- the same as in `results`
    winner uuid not null references players on delete cascade,
    loser uuid not null references players on delete cascade check (loser <> winner),
    finished_at timestamptz not null default now()
);
create index on online_results (finished_at);
create index on online_results (winner);
create index on online_results (loser);

-- Picked at random the first time anyone asks that day, so it can't be worked out beforehand.
create table daily_words (
    day date primary key,                      -- in UTC
    word text not null check (word ~ '^[a-z]{5}$')
);

-- One try for each player each day.
create table daily_games (
    player_id uuid not null references players on delete cascade,
    day date not null references daily_words,
    guesses text[] not null default '{}' check (cardinality(guesses) <= 6),
    won boolean,                               -- empty until it ends
    finished_at timestamptz,
    primary key (player_id, day),
    check ((won is null) = (finished_at is null))
);
create index on daily_games (day);
