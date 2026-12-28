-- Results from many devices must add up to the right records, with nothing counted twice.
begin;
select plan(29);

insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000a', 'ann@example.test');
set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-0000-0000-00000000000a", "role": "authenticated"}';

-- Sends one game. The number gives it its ID, and its day in January 2026.
create function pg_temp.send(number integer, game text, won boolean, stats jsonb default '{}', level text default 'all', day integer default null)
returns void language sql as $$
    select public.send_results(jsonb_build_array(jsonb_build_object(
        'id', lpad(number::text, 8, '0') || '-0000-0000-0000-000000000000',
        'game', game, 'level', level, 'won', won, 'isCounted', game not in ('yacht', '2048', 'blackjack'),
        'stats', stats, 'finishedAt', make_date(2026, 1, coalesce(day, number)))));
$$;
create function pg_temp.record(path text) returns text language sql as $$
    select public.my_records() #>> path::text[];
$$;

select is(my_records(), '{}'::jsonb, 'a new player has no records');

-- ---- Wins and streaks ----
select pg_temp.send(1, 'pig', true);
select pg_temp.send(2, 'pig', true);
select pg_temp.send(3, 'pig', false);
select pg_temp.send(4, 'pig', true);
select is(my_records() -> 'pig' -> 'all',
    '{"played": 4, "won": 3, "streak": 1, "longestStreak": 2, "guesses": 0, "unknownGuesses": 0, "best": {}}'::jsonb,
    'wins, losses and streaks are worked out');
select pg_temp.send(5, 'pig', null);
select pg_temp.send(6, 'pig', true);
select is(pg_temp.record('{pig,all,streak}'), '2', 'a draw leaves the streak alone');
select is(pg_temp.record('{pig,all,played}'), '6', 'a draw counts as played');

-- ---- The same game twice ----
select pg_temp.send(6, 'pig', true);
select is(pg_temp.record('{pig,all,played}'), '6', 'a resend is not counted again');
select pg_temp.send(6, 'pig', false, day => 7);
select is(pg_temp.record('{pig,all,won}'), '4', 'the first result stands when a game is finished on two devices');

-- A device that was offline sends an old loss.
select pg_temp.send(20, 'golf', true, day => 1);
select pg_temp.send(21, 'golf', true, day => 3);
select pg_temp.send(22, 'golf', false, day => 2);
select is(pg_temp.record('{golf,all,streak}'), '1', 'streaks follow when games were played, not when they were sent');

-- ---- Best values ----
select pg_temp.send(30, 'solitaire', true, '{"time": 60000, "moves": 100, "cardsLeft": 4, "lowScore": 9, "score": 10, "tile": 64, "chips": 900}', '3');
select pg_temp.send(31, 'solitaire', true, '{"time": 50000, "moves": 120, "cardsLeft": 5, "lowScore": 10, "score": 9, "tile": 128, "chips": 1000, "other": 1}', '3');
select is(my_records() #> '{solitaire,3,best}',
    '{"time": 50000, "moves": 100, "cardsLeft": 4, "lowScore": 9, "score": 10, "tile": 128, "chips": 1000}'::jsonb,
    'each value keeps its own best');
select pg_temp.send(28, 'solitaire', false, '{}', '1');
select is(pg_temp.record('{solitaire,3,played}'), '2', 'levels are kept apart');
select pg_temp.send(23, 'yacht', null, '{"score": 200}');
select is(pg_temp.record('{yacht,all,played}'), '0', 'games that only keep bests are not counted');
select pg_temp.send(23, 'yacht', null, '{"score": 300}');
select is(pg_temp.record('{yacht,all,best,score}'), '200', 'a finished game''s score can''t be changed');
select pg_temp.send(24, 'yacht', true);
select is(pg_temp.record('{yacht,all,streak}'), '0', 'and they never build a streak');

-- ---- Games that send their best while being played ----
select pg_temp.send(10, '2048', null, '{"score": 500, "tile": 64}');
select pg_temp.send(10, '2048', null, '{"score": 900, "tile": 128}');
select pg_temp.send(10, '2048', null, '{"score": 700, "tile": 64}');
select is(my_records() #> '{2048,all,best}', '{"score": 900, "tile": 128}'::jsonb, 'a late retry can''t lower a 2048 best');
select is((select count(*) from results where game = '2048'), 1::bigint, 'one run is one row');

-- ---- Guest records ----
select import_records('20000000-0000-0000-0000-000000000001', '{
    "five-letters": {"all": {"played": 5, "won": 4, "streak": 3, "longestStreak": 3, "guesses": 0, "unknownGuesses": 4, "best": {}}},
    "solitaire": {"3": {"played": 1, "won": 1, "streak": 1, "longestStreak": 1, "best": {"time": 40000, "moves": 130}}}
}', '2026-01-10');
select pg_temp.send(11, 'five-letters', true, '{"guesses": 3}');
select pg_temp.send(12, 'five-letters', true, '{"guesses": 5}');
select is(my_records() -> 'five-letters' -> 'all',
    '{"played": 7, "won": 6, "streak": 5, "longestStreak": 5, "guesses": 8, "unknownGuesses": 4, "best": {}}'::jsonb,
    'totals are added, and a streak carries on from an import');
select is(pg_temp.record('{solitaire,3,best,time}'), '40000', 'an import can hold the best time');
select is(pg_temp.record('{solitaire,3,best,moves}'), '100', 'an import does not replace a better result');

select import_records('20000000-0000-0000-0000-000000000001', '{"five-letters": {"all": {"played": 5, "won": 4}}}', '2026-01-10');
select is(pg_temp.record('{five-letters,all,played}'), '7', 'the same import is not added twice');
select pg_temp.send(13, 'five-letters', false, '{"guesses": 6}');
select is(pg_temp.record('{five-letters,all,guesses}'), '8', 'guesses in a lost game are not counted');
select is(pg_temp.record('{five-letters,all,longestStreak}'), '5', 'a loss leaves the longest streak');
select pg_temp.send(15, 'five-letters', true, day => 13);
select import_records('20000000-0000-0000-0000-000000000002', '{"five-letters": {"all": {"played": 9, "won": 9, "streak": 1, "longestStreak": 8}}}', '2026-01-14');
select is(pg_temp.record('{five-letters,all,longestStreak}'), '8', 'the longest streak can come from an import');
select is(pg_temp.record('{five-letters,all,streak}'), '1', 'the latest import sets the current streak, replacing the one before it');

-- ---- Bad input ----
select send_results('[{"id": "00000090-0000-0000-0000-000000000000", "game": "war", "won": true, "isCounted": true, "finishedAt": "2099-01-01"}]');
select ok((select finished_at <= now() from results where game = 'war'), 'a time in the future becomes now');
select throws_ok($$select send_results('[{"id": "00000091-0000-0000-0000-000000000000", "game": "war", "won": true, "isCounted": true, "stats": {"time": "fast"}, "finishedAt": "2026-01-01"}]')$$,
    '23514', null, 'stats must be numbers');
select throws_ok($$select import_records('20000000-0000-0000-0000-000000000003', '{"war": {"all": {"best": {"time": [1]}}}}', '2026-01-01')$$,
    '23514', null, 'imported bests must be numbers');
select throws_ok($$select send_results((select jsonb_agg(n) from generate_series(1, 501) as n))$$,
    'P0001', null, 'a batch has a limit');

-- ---- Clearing ----
select clear_records();
select is(my_records(), '{}'::jsonb, 'clearing removes every record');
select pg_temp.send(14, 'pig', true);
select import_records('20000000-0000-0000-0000-000000000004', '{"pig": {"all": {"played": 5}}}', '2026-01-10');
select is(my_records(), '{}'::jsonb, 'older records that arrive later stay cleared');
select is((select count(*) from players where records_cleared_at is not null), 1::bigint, 'the player is still there');

select * from finish();
rollback;
