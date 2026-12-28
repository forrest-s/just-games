-- When two devices disagree about a save, the copy played most recently wins.
begin;
select plan(13);

insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000a', 'ann@example.test');
set local role authenticated;
set local request.jwt.claims to '{"sub": "00000000-0000-0000-0000-00000000000a", "role": "authenticated"}';

create function pg_temp.save(data jsonb, revision integer, played_at timestamptz) returns jsonb language sql as $$
    select public.send_saves(jsonb_build_array(jsonb_build_object(
        'key', 'golf.game', 'data', data, 'revision', revision, 'playedAt', played_at))) -> 0;
$$;

select is(pg_temp.save('"first"', 0, '2026-01-01') ->> 'revision', '1', 'a new save starts at revision 1');
select is(pg_temp.save('"second"', 1, '2026-01-02') ->> 'revision', '2', 'a change moves to the next revision');
select is(pg_temp.save('"clock went back"', 2, '2026-01-01') ->> 'isAccepted', 'true',
    'a change to the latest revision is accepted whatever its time');

-- The phone and the laptop both start from revision 3.
select pg_temp.save('"phone"', 3, '2026-01-05');
select is(pg_temp.save('"laptop, earlier"', 3, '2026-01-04') - 'playedAt',
    '{"key": "golf.game", "isAccepted": false, "revision": 4, "data": "phone"}'::jsonb,
    'an older copy is turned down, and gets the newer one back');
select is((select data from saves), '"phone"'::jsonb, 'the newer copy is kept');
select is(pg_temp.save('"laptop, later"', 3, '2026-01-06') ->> 'isAccepted', 'true', 'a copy played later wins');
select is((select revision from saves), 5, 'and becomes the latest revision');

-- The answer was lost, so the device sends the same thing again.
select is(pg_temp.save('"laptop, later"', 3, '2026-01-06') ->> 'data', 'laptop, later', 'a resend changes nothing');

-- ---- Finished games, and times ----
select pg_temp.save('null', 5, '2026-01-07');
select ok((select data is null from saves), 'a finished game is saved as nothing');
select pg_temp.save('"from the future"', 6, '2099-01-01');
select ok((select played_at <= now() from saves), 'a time in the future becomes now');

-- ---- Several at once, and limits ----
select is(jsonb_array_length(send_saves('[
    {"key": "spider.suits", "data": 4, "revision": 0, "playedAt": "2026-01-01"},
    {"key": "appearance.theme", "data": "midnight", "revision": 0, "playedAt": "2026-01-01"}
]')), 2, 'several saves can be sent together');
select throws_ok($$select pg_temp.save(to_jsonb(repeat('x', 1000000)), 0, now())$$, '23514', null, 'a save has a size limit');
select throws_ok($$
    select send_saves((select jsonb_agg(jsonb_build_object('key', batch || '-' || n, 'data', 1, 'revision', 0, 'playedAt', now()))
        from generate_series(1, 100) as n)) from generate_series(1, 3) as batch
$$, 'P0001', 'Too many saves', 'an account has a limit on saves');

select * from finish();
rollback;
