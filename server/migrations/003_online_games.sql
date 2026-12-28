-- Four in a Row between two people on their own devices. A rematch uses the same row again.
create table online_games (
    id uuid primary key default gen_random_uuid(),
    code_hash bytea not null unique,           -- the code in the invite link

    -- Each player's secret, which proves which seat is theirs. The second is empty until
    -- someone joins. Like tokens, only hashes are kept.
    seat_1 bytea not null unique,
    seat_2 bytea unique,
    player_1 uuid references players on delete set null, -- empty for a guest
    player_2 uuid references players on delete set null,

    round integer not null default 1,          -- goes up with each rematch
    round_id uuid not null default gen_random_uuid(), -- the ID of this round's result. Never sent to a browser
    first_seat smallint not null default 1 check (first_seat in (1, 2)),
    moves smallint[] not null default '{}' check (cardinality(moves) <= 42), -- the columns played, in order
    winner smallint check (winner in (0, 1, 2)), -- 0 for a draw, and empty until the round ends
    rematch_by smallint check (rematch_by in (1, 2)), -- who has asked for one

    version integer not null default 1,        -- goes up with every change, to tell which copy is newer
    updated_at timestamptz not null default now() -- games are deleted a week after this
);
create index on online_games (player_1);
create index on online_games (player_2);
create index on online_games (updated_at);
