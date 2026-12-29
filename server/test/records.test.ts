// Results from many devices must add up to the right records, with nothing counted twice.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { after, before, beforeEach, describe, test } from 'node:test';
import { type Send, startApi } from './helpers.ts';

let api: Awaited<ReturnType<typeof startApi>>;
let send: Send;
let players = 0;
before(async () => { api = await startApi(); });
after(() => api.stop());
beforeEach(async () => { ({ send } = await api.signIn(`player-${players++}@example.test`)); });

const day = (number: number) => new Date(Date.UTC(2026, 0, number)).toISOString();
const idFor = (number: number) => `${String(number).padStart(8, '0')}-0000-4000-8000-000000000000`;

// Sends one game. The number gives it its ID, and its day in January 2026.
async function play(number: number, game: string, won: boolean | null, stats = {}, { level = 'all', on = number } = {}) {
    const isCounted = !['yacht', '2048', 'blackjack'].includes(game);
    const answer = await send('POST', '/results', [{ id: idFor(number), game, level, won, isCounted, stats, finishedAt: day(on) }]);
    assert.equal(answer.status, 204);
}
const bring = (records: object, number = 1, on = 10) =>
    send('POST', '/record-imports', { id: idFor(number), records, takenAt: day(on) });
const recordsNow = async () => (await send('GET', '/records')).body;

test('a new player has no records', async () => assert.deepEqual(await recordsNow(), {}));

describe('wins and streaks', () => {
    test('are worked out from the games', async () => {
        await play(1, 'pig', true);
        await play(2, 'pig', true);
        await play(3, 'pig', false);
        await play(4, 'pig', true);
        assert.deepEqual(await recordsNow(),
            { pig: { all: { played: 4, won: 3, streak: 1, longestStreak: 2, guesses: 0, unknownGuesses: 0, best: {} } } });
    });

    test('a draw counts as played but leaves the streak alone', async () => {
        await play(1, 'pig', true);
        await play(2, 'pig', null);
        await play(3, 'pig', true);
        const { played, streak } = (await recordsNow()).pig.all;
        assert.deepEqual([played, streak], [3, 2]);
    });

    test('follow when games were played, not when they were sent', async () => {
        await play(1, 'golf', true);
        await play(3, 'golf', true);
        await play(2, 'golf', false);
        assert.equal((await recordsNow()).golf.all.streak, 1);
    });

    test('guesses count only for wins', async () => {
        await play(1, 'five-letters', true, { guesses: 3 });
        await play(2, 'five-letters', false, { guesses: 6 });
        assert.equal((await recordsNow())['five-letters'].all.guesses, 3);
    });
});

describe('the same game twice', () => {
    test('counts once, and the first result stands', async () => {
        await play(1, 'pig', true);
        await play(1, 'pig', true);
        await play(1, 'pig', false, {}, { on: 2 });
        const { played, won } = (await recordsNow()).pig.all;
        assert.deepEqual([played, won], [1, 1]);
    });

    test("a finished game's score can't be changed", async () => {
        await play(1, 'yacht', null, { score: 200 });
        await play(1, 'yacht', null, { score: 300 });
        assert.equal((await recordsNow()).yacht.all.best.score, 200);
    });

    test("2048 sends its best so far, and a late retry can't lower it", async () => {
        await play(1, '2048', null, { score: 500, tile: 64 });
        await play(1, '2048', null, { score: 900, tile: 128 });
        await play(1, '2048', null, { score: 700, tile: 64 });
        assert.deepEqual((await recordsNow())['2048'].all.best, { score: 900, tile: 128 });
    });
});

describe('best values', () => {
    test('each keeps its own best, and levels are kept apart', async () => {
        const level = '3';
        await play(1, 'solitaire', true,
            { time: 60000, moves: 100, cardsLeft: 4, lowScore: 9, score: 10, tile: 64, chips: 900 }, { level });
        await play(2, 'solitaire', true,
            { time: 50000, moves: 120, cardsLeft: 5, lowScore: 10, score: 9, tile: 128, chips: 1000, other: 1 }, { level });
        await play(3, 'solitaire', false, {}, { level: '1' });
        const { solitaire } = await recordsNow();
        assert.deepEqual(solitaire[3].best,
            { time: 50000, moves: 100, cardsLeft: 4, lowScore: 9, score: 10, tile: 128, chips: 1000 });
        assert.deepEqual([solitaire[3].played, solitaire[1].played], [2, 1]);
    });

    test('games that only keep bests are not counted', async () => {
        await play(1, 'yacht', true, { score: 200 });
        const { played, streak } = (await recordsNow()).yacht.all;
        assert.deepEqual([played, streak], [0, 0]);
    });
});

describe('records from before signing in', () => {
    const words = { played: 5, won: 4, streak: 3, longestStreak: 3, guesses: 0, unknownGuesses: 4, best: {} };

    test('are added on, once, and a streak carries on from them', async () => {
        await bring({ 'five-letters': { all: words } });
        await bring({ 'five-letters': { all: words } });
        await play(11, 'five-letters', true, { guesses: 3 });
        await play(12, 'five-letters', true, { guesses: 5 });
        assert.deepEqual((await recordsNow())['five-letters'].all,
            { played: 7, won: 6, streak: 5, longestStreak: 5, guesses: 8, unknownGuesses: 4, best: {} });
    });

    test('can hold a best value, but do not replace a better one', async () => {
        await play(1, 'solitaire', true, { time: 50000, moves: 100 }, { level: '3' });
        await bring({ solitaire: { 3: { ...words, best: { time: 40000, moves: 130 } } } });
        assert.deepEqual((await recordsNow()).solitaire[3].best, { time: 40000, moves: 100 });
    });

    test('the latest sets the current streak, and any can be the longest', async () => {
        await bring({ pig: { all: { ...words, streak: 3, longestStreak: 8 } } }, 1, 10);
        await play(11, 'pig', true);
        await bring({ pig: { all: { ...words, streak: 1, longestStreak: 2 } } }, 2, 12);
        const { streak, longestStreak } = (await recordsNow()).pig.all;
        assert.deepEqual([streak, longestStreak], [1, 8]);
    });
});

describe('clearing', () => {
    test('removes everything, and older records that arrive later stay cleared', async () => {
        await play(1, 'pig', true);
        await bring({ pig: { all: { played: 5 } } });
        assert.equal((await send('DELETE', '/records')).status, 204);
        assert.deepEqual(await recordsNow(), {});
        await play(2, 'pig', true);
        await bring({ pig: { all: { played: 5 } } }, 2);
        assert.deepEqual(await recordsNow(), {});
    });
});

describe('what the API accepts', () => {
    const good = { id: idFor(1), game: 'pig', level: 'all', won: true, isCounted: true, stats: {}, finishedAt: day(1) };

    test('a time in the future becomes now', async () => {
        await send('POST', '/results', [{ ...good, id: idFor(777), finishedAt: '2099-01-01T00:00:00Z' }]);
        const { rows } = await api.pool.query('select finished_at <= now() as ok from results where id = $1', [idFor(777)]);
        assert.deepEqual(rows, [{ ok: true }]);
    });

    test('anything malformed is refused, without breaking', async () => {
        const bad = [
            {}, [{ ...good, id: 'x' }], [{ ...good, won: 'yes' }], [{ ...good, stats: { time: 'fast' } }],
            [{ ...good, finishedAt: 'today' }], [{ ...good, game: '' }], [{ ...good, game: '\u0000' }],
            [{ ...good, stats: Object.fromEntries(Array.from({ length: 200 }, (_, i) => [`stat${i}`, i])) }],
            Array.from({ length: 501 }, () => good)
        ];
        for (const body of bad) assert.equal((await send('POST', '/results', body)).status, 400, JSON.stringify(body).slice(0, 80));
        assert.equal((await bring({ pig: { all: { played: -1 } } })).status, 400);
        assert.equal((await bring({ pig: { all: { best: { time: [1] } } } })).status, 400);
        assert.deepEqual(await recordsNow(), {});
    });
});

test('an account can only store so much, and what it has still works', async () => {
    const { send, player } = await api.signIn('greedy@example.test');
    await api.pool.query(`insert into results select $1, gen_random_uuid(), 'pig', 'all', true, true, '{}', now()
        from generate_series(1, 49999)`, [player.id]);
    const last = { id: idFor(1), game: 'pig', level: 'all', won: true, isCounted: true, stats: {}, finishedAt: day(1) };
    assert.equal((await send('POST', '/results', [last])).status, 204);
    assert.equal((await send('POST', '/results', [last])).status, 204); // a resend adds nothing
    assert.equal((await send('POST', '/results', [{ ...last, id: idFor(2) }])).status, 413);
    assert.equal((await send('GET', '/records')).body.pig.all.played, 50000);

    const levels = (count: number) => Object.fromEntries(Array.from({ length: count }, (_, i) => [`level${i}`, { played: 1 }]));
    const bring = (count: number) => send('POST', '/record-imports', { id: randomUUID(), takenAt: day(1), records: { golf: levels(count) } });
    assert.equal((await bring(2000)).status, 204);
    assert.equal((await bring(1)).status, 413);
});

// The site works out records for guests, and the database does for accounts. They must agree.
test("the totals match the site's own, over random games", async () => {
    const { openPage, copy } = createRequire(import.meta.url)('../../tests/load.js');
    const random = (below: number) => Math.floor(Math.random() * below);
    const blank = { played: 0, won: 0, streak: 0, longestStreak: 0, guesses: 0, unknownGuesses: 0, best: {} };
    const tidy = (all: Record<string, Record<string, object>>) => Object.fromEntries(Object.entries(all)
        .map(([id, levels]) => [id, Object.fromEntries(Object.entries(levels).map(([level, record]) => [level, { ...blank, ...record }]))]));

    for (let round = 0; round < 25; round++) {
        ({ send } = await api.signIn(`random-${round}@example.test`));
        const { records, storage } = openPage();
        const ids = Object.keys(records.games);
        const stored = () => copy(Object.fromEntries(ids.map(id => [id, storage.get(`records.${id}`)]).filter(([, value]) => value)));
        const signsInAt = random(60);
        const batch = [];

        for (let i = 0; i < 120; i++) {
            const time = Date.UTC(2026, 0, 1) + i * 1000;
            if (i === signsInAt) {
                const answer = await send('POST', '/record-imports',
                    { id: randomUUID(), records: stored(), takenAt: new Date(time - 500).toISOString() });
                assert.equal(answer.status, 204);
            }
            const id = ids[random(ids.length)]!;
            const rules = records.games[id];
            const levels = Object.keys(rules.levels ?? { all: '' }).filter(level => !['online', 'daily'].includes(level));
            const level = levels[random(levels.length)]!;
            const values = Object.fromEntries((rules.best ?? []).filter(() => random(4)).map((name: string) => [name, random(1000)]));
            const won = !rules.counts ? undefined : random(8) ? random(3) > 0 : null;
            const guesses = rules.averageGuesses ? 1 + random(6) : 0;
            records.add(id, { level, won, values, guesses });
            if (i >= signsInAt) {
                batch.push({
                    id: randomUUID(), game: id, level, won: won ?? null, isCounted: won !== undefined,
                    stats: { ...values, guesses }, finishedAt: new Date(time).toISOString()
                });
            }
        }
        batch.sort(() => Math.random() - 0.5);
        assert.equal((await send('POST', '/results', batch)).status, 204);
        assert.deepEqual(tidy(await recordsNow()), tidy(stored()), `round ${round}`);
    }
});
