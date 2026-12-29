-- Opens online play to more than Four in a Row. Each game keeps its moves in its own way,
-- which src/boards.ts checks.
alter table online_games drop constraint online_games_moves_check;
alter table online_games
    add column game text not null default 'four-in-a-row' check (length(game) between 1 and 40),
    alter column moves drop default,
    alter column moves type jsonb using to_jsonb(moves),
    alter column moves set default '[]',
    add check (jsonb_array_length(moves) <= 500),
    add column setup_1 jsonb,                  -- what a player sets up before starting, such as
    add column setup_2 jsonb,                  -- their ships. Only sent to the player it belongs to
    add column gave_up boolean not null default false;

alter table online_results add column game text not null default 'four-in-a-row';
