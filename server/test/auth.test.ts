// Signing in, and keeping each player's data to themselves.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, describe, test } from 'node:test';
import { migrate } from '../src/database.ts';
import { pack, site, startApi } from './helpers.ts';

let api: Awaited<ReturnType<typeof startApi>>;
before(async () => { api = await startApi(); });
after(() => api.stop());

const game = { game: 'pig', level: 'all', won: true, isCounted: true, stats: {}, finishedAt: '2026-01-01T00:00:00Z' };
const save = { data: pack(1), revision: 0, changeId: randomUUID(), playedAt: '2026-01-01T00:00:00Z' };

describe('signing in', () => {
    test('works, and the token says who the player is', async () => {
        const { player, send } = await api.signIn('ann@example.test');
        assert.equal(player.email, 'ann@example.test');
        assert.deepEqual((await send('GET', '/me')).body, player);
    });

    test('again finds the same player, even after their email address changes', async () => {
        const first = await api.signIn('bob@example.test');
        await api.pool.query("update players set email = 'old@example.test' where id = $1", [first.player.id]);
        assert.deepEqual((await api.signIn('bob@example.test')).player, first.player);
    });

    test('only ever returns to the site', async () => {
        const { challenge } = api.makeSecret();
        const { returned, start } = await api.visitGoogle('ann@example.test', { challenge });
        assert.equal(returned.origin + returned.pathname, `${site}account.html`);
        assert.match(start.headers.get('set-cookie') ?? '', /HttpOnly; SameSite=Lax/);
    });

    test('can be cancelled', async () => {
        const { challenge } = api.makeSecret();
        const { returned } = await api.visitGoogle('ann@example.test', { challenge, cancel: true });
        assert.equal(returned.search, '?error=failed');
    });

    test('must finish in the browser that started it', async () => {
        const { challenge } = api.makeSecret();
        const other = await api.visitGoogle('eve@example.test', { challenge });
        for (const cookie of ['nothing=1', other.cookie]) {
            const { returned } = await api.visitGoogle('ann@example.test', { challenge, cookie });
            assert.equal(returned.search, '?error=failed');
        }
    });

    test('needs a proper challenge', async () => {
        assert.equal((await api.sendAs()('GET', '/auth/google')).status, 400);
        assert.equal((await api.sendAs()('GET', '/auth/google?challenge=short')).status, 400);
    });
});

describe('the one-time code', () => {
    const start = async () => {
        const { secret, challenge } = api.makeSecret();
        const { returned } = await api.visitGoogle('ann@example.test', { challenge });
        return { code: returned.searchParams.get('code'), secret };
    };
    const swap = (body: unknown) => api.sendAs()('POST', '/auth/session', body);

    test('works once', async () => {
        const body = await start();
        assert.equal((await swap(body)).status, 201);
        assert.equal((await swap(body)).status, 401);
    });

    test('is used up by a wrong secret', async () => {
        const body = await start();
        assert.equal((await swap({ ...body, secret: 'wrong' })).status, 401);
        assert.equal((await swap(body)).status, 401);
    });

    test('runs out after a minute', async () => {
        const body = await start();
        await api.pool.query("update sign_in_codes set created_at = now() - interval '61 seconds'");
        assert.equal((await swap(body)).status, 401);
    });
});

describe('sessions', () => {
    test('are needed for everything about a player', async () => {
        const routes = [['GET', '/me'], ['DELETE', '/me'], ['GET', '/records'], ['DELETE', '/records'], ['POST', '/results'],
            ['POST', '/record-imports'], ['GET', '/saves'], ['PUT', '/saves/pig']] as const;
        for (const token of [undefined, 'made-up']) {
            for (const [method, path] of routes) {
                const { status, headers } = await api.sendAs(token)(method, path, method === 'GET' ? undefined : {});
                assert.equal(status, 401, `${method} ${path}`);
                assert.equal(headers.get('access-control-allow-origin'), 'http://site.test'); // so the site can read it
            }
        }
    });

    test('end one at a time when signing out', async () => {
        const phone = await api.signIn('ann@example.test');
        const laptop = await api.signIn('ann@example.test');
        assert.equal((await phone.send('DELETE', '/auth/session')).status, 204);
        assert.equal((await phone.send('GET', '/me')).status, 401);
        assert.equal((await laptop.send('GET', '/me')).status, 200);
    });

    test('run out after 90 days without use', async () => {
        const { send, player } = await api.signIn('idle@example.test');
        const age = (days: number) => api.pool.query(
            'update sessions set last_used_at = now() - make_interval(days => $2) where player_id = $1', [player.id, days]);
        await age(89);
        assert.equal((await send('GET', '/me')).status, 200);
        const { rows } = await api.pool.query(
            "select last_used_at > now() - interval '1 minute' as is_renewed from sessions where player_id = $1", [player.id]);
        assert.equal(rows[0].is_renewed, true);
        await age(91);
        assert.equal((await send('GET', '/me')).status, 401);
    });

    test('are not stored in a usable form', async () => {
        const { token } = await api.signIn('ann@example.test');
        const { rows } = await api.pool.query('select * from sessions');
        assert.ok(rows.length > 0);
        assert.ok(!JSON.stringify(rows).includes(token));
        assert.ok(rows.every(row => !row.token_hash.equals(Buffer.from(token))));
    });
});

describe('players', () => {
    test("can't see or change each other's data", async () => {
        const ann = await api.signIn('ann2@example.test');
        const eve = await api.signIn('eve2@example.test');
        const id = randomUUID();
        await ann.send('POST', '/results', [{ ...game, id }]);
        await ann.send('PUT', '/saves/pig', save);
        await ann.send('POST', '/record-imports', { id, takenAt: game.finishedAt, records: { golf: { all: { played: 1 } } } });

        assert.deepEqual((await eve.send('GET', '/records')).body, {});
        assert.deepEqual((await eve.send('GET', '/saves')).body, []);

        // The same IDs and names belong to each player separately.
        await eve.send('POST', '/results', [{ ...game, id, won: false }]);
        await eve.send('PUT', '/saves/pig', { ...save, data: pack(2) });
        await eve.send('DELETE', '/records');
        await eve.send('DELETE', '/me');
        const { pig, golf } = (await ann.send('GET', '/records')).body;
        assert.deepEqual([pig.all.won, golf.all.played], [1, 1]);
        assert.deepEqual((await ann.send('GET', '/saves')).body[0].data, pack(1));
    });

    test('choose a name, which nobody else can have', async () => {
        const ann = await api.signIn('ann3@example.test');
        const eve = await api.signIn('eve3@example.test');
        assert.equal(ann.player.name, null);
        const answer = await ann.send('PATCH', '/me', { name: '  Ann   Lee ' });
        assert.deepEqual([answer.status, answer.body], [200, { ...ann.player, name: 'Ann Lee' }]);
        assert.equal((await ann.send('GET', '/me')).body.name, 'Ann Lee');
        assert.equal((await api.signIn('ann3@example.test')).player.name, 'Ann Lee');

        assert.equal((await eve.send('PATCH', '/me', { name: 'ANN LEE' })).status, 409);
        assert.equal((await ann.send('PATCH', '/me', { name: 'ann lee' })).status, 200); // their own
        await ann.send('PATCH', '/me', { name: 'Annie' });
        assert.equal((await eve.send('PATCH', '/me', { name: 'Ann Lee' })).status, 200); // free again
    });

    test('can only have a sensible name', async () => {
        const { send } = await api.signIn('names@example.test');
        for (const name of ['', 'A', 'x'.repeat(21), 'ann@example.test', '<b>Ann</b>', '...', 'a\u200Bb', 'a\u202Eb', 'Ann-', null, 7]) {
            assert.equal((await send('PATCH', '/me', { name })).status, 400, String(name));
        }
        for (const name of ['Al', 'x'.repeat(20), 'Zoë', 'J.R Smith', '李小龙', 'dice_king-99']) {
            assert.equal((await send('PATCH', '/me', { name })).status, 200, name);
        }
    });

    test('leave nothing behind when they delete their account', async () => {
        const { send, player } = await api.signIn('leaver@example.test');
        const other = await api.signIn('leaver@example.test');
        await send('POST', '/results', [{ ...game, id: randomUUID() }]);
        await send('PUT', '/saves/pig', save);
        await send('POST', '/record-imports', { id: randomUUID(), takenAt: game.finishedAt, records: { pig: { all: { played: 1 } } } });
        assert.equal((await send('DELETE', '/me')).status, 204);
        assert.equal((await other.send('GET', '/me')).status, 401);
        for (const table of ['players', 'sessions', 'sign_in_codes', 'results', 'record_imports', 'saves']) {
            const { rows } = await api.pool.query(`select count(*)::integer as count from ${table} where ${
                table === 'players' ? 'id' : 'player_id'} = $1`, [player.id]);
            assert.equal(rows[0].count, 0, table);
        }
        assert.notEqual((await api.signIn('leaver@example.test')).player.id, player.id);
    });
});

test('the API starts again on a database it has already set up', async () => {
    await Promise.all([migrate(api.pool), migrate(api.pool)]);
});

test('health, unknown pages and other sites', async () => {
    const { send } = await api.signIn('ann@example.test');
    assert.deepEqual((await api.sendAs()('GET', '/health')).body, { ok: true });
    assert.equal((await send('GET', '/nothing')).status, 404);
    const check = await api.sendAs()('OPTIONS', '/records');
    assert.equal(check.status, 204);
    assert.equal(check.headers.get('access-control-allow-origin'), 'http://site.test');
});

test('one address can only ask so often', async () => {
    const busy = await startApi({ requestsPerMinute: 3 });
    const statuses = [];
    for (let i = 0; i < 4; i++) statuses.push((await busy.sendAs()('GET', '/me')).status);
    await busy.stop();
    assert.deepEqual(statuses, [401, 401, 401, 429]);
});

test('wrong tokens and codes run out, but playing does not', async () => {
    const strict = await startApi({ wrongTokens: 3 });
    const { send } = await strict.signIn('ann@example.test');
    for (let i = 0; i < 10; i++) assert.equal((await send('GET', '/records')).status, 200);
    const guess = strict.sendAs('made-up');
    const statuses = [
        await guess('GET', '/me'),
        await guess('DELETE', '/auth/session'),
        await guess('POST', '/auth/session', { code: 'made-up', secret: 'made-up' }),
        await guess('GET', '/me')
    ].map(answer => answer.status);
    const after = await send('GET', '/me');
    await strict.stop();
    assert.deepEqual(statuses, [401, 401, 401, 429]);
    assert.equal(after.status, 429); // the whole address waits
});

test('leaving a page before an answer arrives is not a wrong token', async () => {
    const strict = await startApi({ wrongTokens: 3 });
    const { send, token } = await strict.signIn('ann@example.test');
    for (let i = 0; i < 10; i++) {
        const leaving = new AbortController();
        const request = fetch(`${strict.url}/records`, { headers: { Authorization: `Bearer ${token}` }, signal: leaving.signal });
        setTimeout(() => leaving.abort(), i % 4);
        await request.catch(() => {});
    }
    const { status } = await send('GET', '/records');
    await strict.stop();
    assert.equal(status, 200);
});

test('an account can only send and fetch so much in a day', async () => {
    const small = await startApi({ dailyBytes: 200_000 });
    const ann = await small.signIn('ann@example.test');
    const bob = await small.signIn('bob@example.test');
    const put = () => ann.send('PUT', '/saves/pig', { ...save, data: 'A'.repeat(80_000) });
    assert.equal((await put()).status, 200);
    const fetched = [];
    for (let i = 0; i < 3; i++) fetched.push((await ann.send('GET', '/saves')).status);
    const sent = (await put()).status;
    const others = (await bob.send('GET', '/saves')).status;
    await small.stop();
    assert.deepEqual([fetched, sent, others], [[200, 200, 429], 429, 200]);
});

test('an account keeps its 20 latest sessions', async () => {
    const first = await api.signIn('many@example.test');
    await api.pool.query("update sessions set last_used_at = now() - interval '1 hour' where player_id = $1", [first.player.id]);
    let latest = first;
    for (let i = 0; i < 20; i++) latest = await api.signIn('many@example.test');
    assert.equal((await first.send('GET', '/me')).status, 401);
    assert.equal((await latest.send('GET', '/me')).status, 200);
});
