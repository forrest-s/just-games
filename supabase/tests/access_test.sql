-- One player must never be able to read or change another's data.
begin;
select plan(29);

insert into auth.users (id, email) values
    ('00000000-0000-0000-0000-00000000000a', 'ann@example.test'),
    ('00000000-0000-0000-0000-00000000000b', 'bob@example.test');
insert into auth.audit_log_entries (id, payload, ip_address) values
    (gen_random_uuid(), '{"action": "login", "actor_id": "00000000-0000-0000-0000-00000000000a"}', ''),
    (gen_random_uuid(), '{"action": "login", "actor_id": "00000000-0000-0000-0000-00000000000b"}', '');

-- ---- Ann saves something of every kind ----
set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-0000-0000-00000000000a", "role": "authenticated"}';

select is(current_player(), current_player(), 'a player is only created once');
select send_results('[{"id": "10000000-0000-0000-0000-000000000001", "game": "pig", "won": true, "isCounted": true, "finishedAt": "2026-01-01"}]');
select import_records('20000000-0000-0000-0000-000000000001', '{"golf": {"all": {"played": 2, "won": 1}}}', '2026-01-01');
select send_saves('[{"key": "pig.game", "data": {"score": 5}, "revision": 0, "playedAt": "2026-01-01"}]');

select is((select count(*) from players), 1::bigint, 'Ann sees her player');
select is((select count(*) from results), 1::bigint, 'Ann sees her result');
select is((select count(*) from record_imports), 1::bigint, 'Ann sees her import');
select is((select count(*) from saves), 1::bigint, 'Ann sees her save');

-- ---- Bob tries to get at it ----
set local request.jwt.claims to '{"sub": "00000000-0000-0000-0000-00000000000b", "role": "authenticated"}';

select is_empty('select * from players', 'Bob sees no players before he has one');
select is_empty('select * from results', 'Bob does not see Ann''s results');
select is_empty('select * from record_imports', 'Bob does not see Ann''s imports');
select is_empty('select * from saves', 'Bob does not see Ann''s saves');
select is(my_records(), '{}'::jsonb, 'Bob has no records');

select throws_ok('insert into results select * from results', '42501', null, 'results can''t be written directly');
select throws_ok('update results set won = false', '42501', null, 'results can''t be changed directly');
select throws_ok('delete from record_imports', '42501', null, 'imports can''t be deleted directly');
select throws_ok('update saves set data = null', '42501', null, 'saves can''t be changed directly');
select throws_ok('delete from players', '42501', null, 'players can''t be deleted directly');
select throws_ok('select private.higher_of_each(''{}'', ''{}'')', '42501', null, 'helpers can''t be called');

-- Bob uses the same ID and key as Ann, then clears his records.
select send_results('[{"id": "10000000-0000-0000-0000-000000000001", "game": "pig", "won": false, "isCounted": true, "finishedAt": "2026-01-02"}]');
select send_saves('[{"key": "pig.game", "data": {"score": 99}, "revision": 1, "playedAt": "2026-01-02"}]');
select is(my_records() #>> '{pig,all,played}', '1', 'an ID Ann has used still works for Bob');
select clear_records();

set local request.jwt.claims to '{"sub": "00000000-0000-0000-0000-00000000000a", "role": "authenticated"}';
select is(my_records() #>> '{pig,all,won}', '1', 'Ann''s result is unchanged');
select is((select data from saves), '{"score": 5}'::jsonb, 'Ann''s save is unchanged');

-- ---- A signed-out visitor ----
set local role anon;
set local request.jwt.claims to '{"role": "anon"}';

select throws_ok('select * from players', '42501', null, 'visitors can''t read players');
select throws_ok('select * from saves', '42501', null, 'visitors can''t read saves');
select throws_ok('select my_records()', '42501', null, 'visitors can''t ask for records');
select throws_ok('select send_results(''[]'')', '42501', null, 'visitors can''t send results');
select throws_ok('select send_saves(''[]'')', '42501', null, 'visitors can''t send saves');
select throws_ok('select delete_account()', '42501', null, 'visitors can''t delete an account');

-- ---- Deleting an account ----
set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-0000-0000-00000000000a", "role": "authenticated"}';
select delete_account();
select throws_ok('select current_player()', '23503', null, 'a deleted account can''t come back from an old session');
reset role;
select is((select count(*) from saves), 1::bigint, 'deleting Ann removes her saves but not Bob''s');
select is(
    (select count(*) from results) + (select count(*) from record_imports), 0::bigint,
    'deleting Ann removes her results and imports');

select results_eq(
    $$select payload ->> 'actor_id' from auth.audit_log_entries where payload ->> 'actor_id' like '00000000-0000-0000-0000-00000000000_'$$,
    array['00000000-0000-0000-0000-00000000000b'],
    'deleting Ann clears her from the sign-in log, but not Bob');

select * from finish();
rollback;
