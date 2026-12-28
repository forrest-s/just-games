// Two devices must not quietly write over each other's games.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, beforeEach, test } from 'node:test';
import { pack, type Send, startApi, unpack } from './helpers.ts';

let api: Awaited<ReturnType<typeof startApi>>;
let send: Send;
let players = 0;
before(async () => { api = await startApi(); });
after(() => api.stop());
beforeEach(async () => { ({ send } = await api.signIn(`player-${players++}@example.test`)); });

const change = (value: unknown, revision: number) =>
    ({ data: pack(value), revision, changeId: randomUUID(), playedAt: '2026-01-01T00:00:00.000Z' });
const put = (body: object, key = 'golf') => send('PUT', `/saves/${key}`, body);

test('each change gets the next revision', async () => {
    assert.deepEqual((await put(change('first', 0))).body, { revision: 1 });
    assert.deepEqual((await put(change('second', 1))).body, { revision: 2 });
    const [{ changeId, ...saved }] = (await send('GET', '/saves')).body;
    assert.deepEqual(saved, { key: 'golf', data: pack('second'), revision: 2, playedAt: '2026-01-01T00:00:00.000Z' });
});

test('a change made from an old revision is turned down', async () => {
    await put(change('first', 0));
    await put(change('phone', 1));
    assert.equal((await put(change('laptop', 1))).status, 409);
    assert.equal((await put(change('new device', 0))).status, 409);
    assert.equal(unpack((await send('GET', '/saves')).body[0].data), 'phone');
});

test('two devices saving at the same moment: one gets in', async () => {
    const answers = await Promise.all(['a', 'b', 'c', 'd'].map(value => put(change(value, 0))));
    assert.deepEqual(answers.map(answer => answer.status).sort(), [200, 409, 409, 409]);
});

test('a resend after a lost answer is recognised', async () => {
    const body = change('first', 0);
    await put(body);
    assert.deepEqual(await put(body).then(({ status, body }) => [status, body]), [200, { revision: 1 }]);
});

test('only saves the device has not seen are fetched', async () => {
    await put(change(1, 0));
    await put(change(1, 0), 'spider');
    await put(change(2, 1), 'spider');
    const keysFor = async (known: string) => (await send('GET', `/saves?known=${known}`)).body.map((save: any) => save.key);
    assert.deepEqual(await keysFor(''), ['golf', 'spider']);
    assert.deepEqual(await keysFor('golf:1,spider:1'), ['spider']);
    assert.deepEqual(await keysFor('golf:1,spider:2'), []);
    assert.equal((await send('GET', '/saves?known=golf:x')).status, 400);
});

test('a time in the future becomes now', async () => {
    await put({ ...change(1, 0), playedAt: '2099-01-01T00:00:00Z' });
    assert.ok(new Date((await send('GET', '/saves')).body[0].playedAt) <= new Date());
});

test('large games fit, but there are limits', async () => {
    assert.equal((await put(change('x'.repeat(70_000), 0))).status, 200);
    assert.equal((await put(change('x'.repeat(80_000), 1))).status, 400);
    assert.equal((await put(change('x'.repeat(300_000), 1))).status, 413);
    assert.equal((await put({ ...change(1, 1), data: 'not base64!' })).status, 400);
    assert.equal((await put(change(1, 0), 'Not_A_Key')).status, 400);
    assert.equal((await put({ data: pack({}) })).status, 400);
});

test('an account can only have so many saves', async () => {
    await put(change(1, 0));
    await api.pool.query(`insert into saves select id, 'extra-' || n, '{}', 1, id, now()
        from players, generate_series(1, 39) as n where email = $1`, [`player-${players - 1}@example.test`]);
    assert.equal((await put(change(1, 0), 'one-more')).status, 413);
    assert.equal((await put(change('still works', 1))).status, 200);
});

test('and only so much in them', async () => {
    const large = 'x'.repeat(70_000);
    const statuses = [];
    for (let i = 0; i < 7; i++) statuses.push((await put(change(large, 0), `large-${i}`)).status);
    assert.equal(statuses[0], 200);
    assert.equal(statuses.at(-1), 413);
    assert.equal((await put(change('smaller', 1), 'large-0')).status, 200);
    assert.equal((await put(change('old', 1), 'large-0')).status, 409); // still told apart from being full
});
