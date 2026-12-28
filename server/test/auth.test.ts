// Signing in, and keeping each player's data to themselves.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, describe, test } from 'node:test';
import { migrate } from '../src/database.ts';
import { site, startApi } from './helpers.ts';

let api: Awaited<ReturnType<typeof startApi>>;
before(async () => { api = await startApi(); });
after(() => api.stop());

const game = { game: 'pig', level: 'all', won: true, isCounted: true, stats: {}, finishedAt: '2026-01-01T00:00:00Z' };
const save = { data: { 'pig.game': 1 }, revision: 0, changeId: randomUUID(), playedAt: '2026-01-01T00:00:00Z' };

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
        assert.equal((await swap(body)).status, 400);
    });

    test('is used up by a wrong secret', async () => {
        const body = await start();
        assert.equal((await swap({ ...body, secret: 'wrong' })).status, 400);
        assert.equal((await swap(body)).status, 400);
    });

    test('runs out after a minute', async () => {
        const body = await start();
        await api.pool.query("update sign_in_codes set created_at = now() - interval '61 seconds'");
        assert.equal((await swap(body)).status, 400);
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
        await eve.send('PUT', '/saves/pig', { ...save, data: { 'pig.game': 2 } });
        await eve.send('DELETE', '/records');
        await eve.send('DELETE', '/me');
        const { pig, golf } = (await ann.send('GET', '/records')).body;
        assert.deepEqual([pig.all.won, golf.all.played], [1, 1]);
        assert.deepEqual((await ann.send('GET', '/saves')).body[0].data, { 'pig.game': 1 });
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
