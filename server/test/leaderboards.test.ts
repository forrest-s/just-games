// The daily word and the leaderboards.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { after, before, beforeEach, describe, test } from 'node:test';
import { markGuess, words } from '../src/five-letters.ts';
import { isRude } from '../src/names.ts';
import { startApi } from './helpers.ts';

const { copy, openPage } = createRequire(import.meta.url)('../../tests/load.js');
const site = openPage({ files: ['../games/five-letters/words', '../games/five-letters/rules'] });

let api: Awaited<ReturnType<typeof startApi>>;
before(async () => { api = await startApi(); });
after(() => api.stop());
beforeEach(() => api.pool.query('delete from players; delete from daily_words'));

let count = 0;
type Person = Awaited<ReturnType<typeof api.signIn>>;

// Signs someone in who is on the leaderboards.
async function join(name: string): Promise<Person> {
    const person = await api.signIn(`${name}-${count++}@example.test`);
    assert.equal((await person.send('PATCH', '/me', { name, isListed: true })).status, 200);
    return person;
}

// The server keeps a copy for a minute, unless something changes it. This makes it look again.
const boards = async (send = api.sendAs()) => {
    const other = await api.signIn('refresh@example.test');
    await other.send('PATCH', '/me', { name: 'Refresh' });
    const { status, body } = await send('GET', '/leaderboards');
    assert.equal(status, 200);
    return body;
};
const names = (board: any) => board.top.map(({ place, name }: any) => `${place} ${name}`);

const beat = (winner: Person, loser: Person, times = 1, when = 'now()') => api.pool.query(
    `insert into online_results (id, winner, loser, finished_at) select gen_random_uuid(), $1, $2, ${when} from generate_series(1, $3::integer)`,
    [winner.player.id, loser.player.id, times]);
async function solve(person: Person, guesses: number, daysAgo = 0, won = true) {
    const { rows } = await api.pool.query("select ((now() at time zone 'UTC')::date - $1::integer)::text as day", [daysAgo]);
    await api.pool.query("insert into daily_words values ($1, 'about') on conflict do nothing", [rows[0].day]);
    await api.pool.query('insert into daily_games values ($1, $2, array_fill($3::text, array[$4::integer]), $5, now())',
        [person.player.id, rows[0].day, 'wrong', guesses, won]);
}

describe('the daily word', () => {
    const answerNow = async () => (await api.pool.query('select word from daily_words order by day desc limit 1')).rows[0].word as string;
    const wrongGuesses = (answer: string) => words.filter(word => word !== answer).slice(0, 6);

    test("is marked by the site's own rules, over random guesses", () => {
        assert.deepEqual(copy(site.fiveLetterWords), words);
        const random = (list: string[]) => list[Math.floor(Math.random() * list.length)]!;
        const letters = () => Array.from({ length: 5 }, () => 'abc'[Math.floor(Math.random() * 3)]).join('');
        for (let i = 0; i < 20_000; i++) {
            const [guess, answer] = i % 2 ? [letters(), letters()] : [random(words), random(words)];
            assert.deepEqual(markGuess(guess, answer), copy(site.fiveLetters.markGuess(guess, answer)), `${guess} ${answer}`);
        }
        assert.deepEqual(markGuess('eerie', 'eagle'), ['right', 'no', 'no', 'no', 'right']);
    });

    test('needs an account', async () => {
        assert.equal((await api.sendAs()('GET', '/daily')).status, 401);
        assert.equal((await api.sendAs()('POST', '/daily/guesses', {})).status, 401);
    });

    test('is the same for everyone, even when they are first at the same moment', async () => {
        const people = await Promise.all(['a', 'b', 'c', 'd'].map(name => api.signIn(`${name}@daily.test`)));
        await Promise.all(people.map(({ send }) => send('GET', '/daily')));
        assert.equal((await api.pool.query('select 1 from daily_words')).rows.length, 1);
        assert.ok(words.includes(await answerNow()));
    });

    test('is not sent until the game is over', async () => {
        const { send } = await api.signIn('secret@example.test');
        let { body } = await send('GET', '/daily');
        const answer = await answerNow();
        assert.deepEqual([body.guesses, body.won, body.answer], [[], null, null]);
        assert.ok(body.secondsLeft > 0 && body.secondsLeft <= 86_400);
        for (const [number, guess] of wrongGuesses(answer).entries()) {
            assert.ok(!JSON.stringify(body).includes(answer), `leaked after ${number}`);
            ({ body } = await send('POST', '/daily/guesses', { day: body.day, number, guess }));
            assert.deepEqual(body.guesses[number], { word: guess, marks: markGuess(guess, answer) });
        }
        assert.deepEqual([body.won, body.answer], [false, answer]);
        // There is no seventh try.
        assert.equal((await send('POST', '/daily/guesses', { day: body.day, number: 6, guess: answer })).status, 400);
        ({ body } = await send('POST', '/daily/guesses', { day: body.day, number: 5, guess: answer }));
        assert.deepEqual([body.won, body.guesses.length], [false, 6]);
        const { daily } = (await send('GET', '/records')).body['five-letters'];
        assert.deepEqual([daily.played, daily.won, daily.streak], [1, 0, 0]);
    });

    test('a guess sent twice, or from two devices at once, only counts once', async () => {
        const { send } = await api.signIn('twice@example.test');
        const { day } = (await send('GET', '/daily')).body;
        const guesses = wrongGuesses(await answerNow());
        const answers = await Promise.all(guesses.map(guess => send('POST', '/daily/guesses', { day, number: 0, guess })));
        assert.ok(answers.every(({ status, body }) => status === 200 && body.guesses.length === 1));
        assert.equal(new Set(answers.map(({ body }) => body.guesses[0].word)).size, 1);
    });

    test('winning goes in the records once, as its own row', async () => {
        const { send } = await api.signIn('winner@example.test');
        const { day } = (await send('GET', '/daily')).body;
        const answer = await answerNow();
        await send('POST', '/daily/guesses', { day, number: 0, guess: wrongGuesses(answer)[0] });
        for (let i = 0; i < 3; i++) {
            const { body } = await send('POST', '/daily/guesses', { day, number: 1, guess: answer });
            assert.deepEqual([body.won, body.answer], [true, answer]);
        }
        const records = (await send('GET', '/records')).body['five-letters'];
        assert.deepEqual(Object.keys(records), ['daily']);
        assert.deepEqual([records.daily.played, records.daily.won, records.daily.guesses], [1, 1, 2]);
    });

    test("a guess for yesterday's word is turned down, and yesterday's game is left alone", async () => {
        const { send } = await api.signIn('late@example.test');
        const { day } = (await send('GET', '/daily')).body;
        await send('POST', '/daily/guesses', { day, number: 0, guess: 'zzzzz' });
        // As if midnight has passed.
        await api.pool.query('alter table daily_games drop constraint daily_games_day_fkey');
        await api.pool.query('update daily_words set day = day - 1');
        await api.pool.query('update daily_games set day = day - 1');
        await api.pool.query('alter table daily_games add constraint daily_games_day_fkey foreign key (day) references daily_words');
        const yesterday = new Date(Date.parse(day) - 86_400_000).toISOString().slice(0, 10);
        const old = await answerNow();
        assert.equal((await send('POST', '/daily/guesses', { day: yesterday, number: 1, guess: old })).status, 409);
        const { body } = await send('GET', '/daily');
        assert.deepEqual([body.day, body.guesses], [day, []]);
        assert.notEqual(await answerNow(), old); // no repeats
        assert.deepEqual((await send('GET', '/records')).body, {});
    });

    test('nonsense is turned down', async () => {
        const { send } = await api.signIn('nonsense@example.test');
        const { day } = (await send('GET', '/daily')).body;
        for (const change of [{ guess: 'ABOUT' }, { guess: 'abou' }, { guess: 'ab ut' }, { guess: 5 }, { number: -1 }, { number: 0.5 }, { day: 'today' }]) {
            assert.equal((await send('POST', '/daily/guesses', { day, number: 0, guess: 'about', ...change })).status, 400, JSON.stringify(change));
        }
        const result = { id: randomUUID(), game: 'five-letters', level: 'daily', won: true, isCounted: true, stats: { guesses: 1 }, finishedAt: new Date().toISOString() };
        assert.equal((await send('POST', '/results', [result])).status, 400);
        assert.deepEqual((await send('GET', '/daily')).body.guesses, []);
    });
});

describe('the online leaderboard', () => {
    test('ranks by wins, then fewer losses, and shares places', async () => {
        const [ann, bob, cat, dan] = [await join('Ann'), await join('Bob'), await join('Cat'), await join('Dan')];
        await beat(ann, bob, 2);
        await beat(bob, cat, 1);
        await beat(bob, dan, 1);
        await beat(cat, dan, 1);
        await beat(dan, cat, 1);
        const online = (await boards()).games['four-in-a-row'];
        assert.deepEqual(online.top.map(({ place, name, wins, losses }: any) => [place, name, wins, losses]),
            [[1, 'Ann', 2, 0], [2, 'Bob', 2, 2], [3, 'Cat', 1, 2], [3, 'Dan', 1, 2]]);
    });

    test('only counts three wins against the same person', async () => {
        const [ann, bob, cat] = [await join('Ann'), await join('Bob'), await join('Cat')];
        await beat(ann, bob, 50);
        await beat(cat, ann, 2);
        await beat(cat, bob, 2);
        assert.deepEqual(names((await boards()).games['four-in-a-row']), ['1 Cat', '2 Ann']);
    });

    test('keeps each game apart', async () => {
        const [ann, bob] = [await join('Ann'), await join('Bob')];
        await beat(ann, bob);
        await api.pool.query("insert into online_results (id, game, winner, loser) values (gen_random_uuid(), 'checkers', $1, $2)", [bob.player.id, ann.player.id]);
        const { games } = await boards();
        assert.deepEqual([names(games['four-in-a-row']), names(games.checkers), names(games['sea-battle'])], [['1 Ann'], ['1 Bob'], []]);
    });

    test('starts again each month', async () => {
        const [ann, bob] = [await join('Ann'), await join('Bob')];
        const start = "date_trunc('month', now() at time zone 'UTC') at time zone 'UTC'";
        await beat(ann, bob, 1, `${start} - interval '1 second'`);
        assert.deepEqual(names((await boards()).games['four-in-a-row']), []);
        await beat(ann, bob, 1, start);
        assert.deepEqual(names((await boards()).games['four-in-a-row']), ['1 Ann']);
    });

    test('shows your own place when you are further down', async () => {
        const [loser, ...others] = [await join('Loser'), ...await Promise.all(Array.from({ length: 21 }, (_, i) => join(`Player ${i}`)))];
        for (const [i, person] of others.entries()) await beat(person, loser!, i === 0 ? 1 : 2);
        const mine = (await boards(others[0]!.send)).games['four-in-a-row'];
        assert.equal(mine.top.length, 20);
        assert.deepEqual([mine.mine.place, mine.mine.name], [21, 'Player 0']);
        assert.equal((await boards()).games['four-in-a-row'].mine, null);
        const second = (await boards(others[1]!.send)).games['four-in-a-row'];
        assert.deepEqual([second.mine, second.top.filter((row: any) => row.isMine).length], [null, 1]);
    });
});

describe('the daily leaderboards', () => {
    test('rank today by guesses, and the month by points', async () => {
        const [ann, bob, cat] = [await join('Ann'), await join('Bob'), await join('Cat')];
        await solve(ann, 3);
        await solve(bob, 3);
        await solve(cat, 6, 0, false); // missed it
        const { today, daily } = await boards();
        assert.deepEqual(names(today), ['1 Ann', '1 Bob']);
        assert.deepEqual(daily.top.map(({ name, points, solved }: any) => [name, points, solved]), [['Ann', 4, 1], ['Bob', 4, 1]]);
    });

    test('add up the days of this month only', async () => {
        const ann = await join('Ann');
        const { rows } = await api.pool.query("select extract(day from now() at time zone 'UTC')::integer as day");
        await solve(ann, 1, rows[0].day); // the last day of last month
        assert.deepEqual((await boards()).daily.top, []);
        await solve(ann, 2, rows[0].day - 1); // the first of this one
        assert.equal((await boards()).daily.top[0].points, 5);
    });
});

describe('being listed', () => {
    test('is off until asked for, and needs a name', async () => {
        const [ann, bob] = [await api.signIn('ann@listed.test'), await join('Bob')];
        assert.equal(ann.player.isListed, false);
        await solve(ann, 1);
        assert.equal((await ann.send('PATCH', '/me', { isListed: true })).status, 400);
        assert.equal((await ann.send('PATCH', '/me', {})).status, 400);
        await ann.send('PATCH', '/me', { name: 'Ann' });
        await beat(bob, ann);
        const before = await boards(ann.send);
        assert.deepEqual([names(before.today), names(before.games['four-in-a-row'])], [[], ['1 Bob']]);
        assert.equal((await ann.send('PATCH', '/me', { isListed: true })).body.isListed, true);
        assert.equal((await ann.send('GET', '/me')).body.isListed, true);
        assert.deepEqual(names((await ann.send('GET', '/leaderboards')).body.today), ['1 Ann']);
    });

    test('changes show straight away, and otherwise the same copy is used', async () => {
        const ann = await join('Ann');
        await solve(ann, 2);
        const seen = async () => names((await api.sendAs()('GET', '/leaderboards')).body.today);
        await boards();
        const other = await join('Other');
        assert.deepEqual(await seen(), ['1 Ann']);
        await solve(other, 1); // straight into the database, so the server doesn't know
        assert.deepEqual(await seen(), ['1 Ann']);
        await ann.send('PATCH', '/me', { name: 'Annie' });
        assert.deepEqual(await seen(), ['1 Other', '2 Annie']);
        await ann.send('PATCH', '/me', { isListed: false });
        assert.deepEqual(await seen(), ['1 Other']);
        await other.send('DELETE', '/me');
        assert.deepEqual(await seen(), []);
    });

    test('ends for anyone blocked, and restarts after clearing records', async () => {
        const [ann, bob] = [await join('Ann'), await join('Bob')];
        for (const person of [ann, bob]) await solve(person, 2);
        await beat(bob, ann);
        await api.pool.query('update players set is_blocked = true where id = $1', [ann.player.id]);
        assert.deepEqual(names((await boards()).today), ['1 Bob']);
        await bob.send('DELETE', '/records');
        const after = await boards();
        assert.deepEqual([after.today.top, after.daily.top, after.games['four-in-a-row'].top], [[], [], []]);
        // Clearing records doesn't give another try at today's word.
        assert.equal((await bob.send('GET', '/daily')).body.won, true);
        await beat(bob, ann);
        assert.deepEqual(names((await boards()).games['four-in-a-row']), ['1 Bob']);
    });

    test('looking while others change things always works', async () => {
        const people = await Promise.all(['Ann', 'Bob', 'Cat'].map(join));
        for (let round = 0; round < 15; round++) {
            const answers = await Promise.all(people.flatMap(({ send }) => [
                send('GET', '/leaderboards'), send('PATCH', '/me', { isListed: true }), send('GET', '/leaderboards')
            ]));
            assert.deepEqual(new Set(answers.map(({ status }) => status)), new Set([200]));
        }
    });

    test('nothing private is sent', async () => {
        const ann = await join('Ann');
        const bob = await join('Bob');
        await solve(ann, 2);
        await beat(ann, bob);
        const text = JSON.stringify(await boards(ann.send));
        assert.ok(!text.includes('@') && !text.includes(ann.player.id) && !text.includes('about'), text);
    });
});

test('rude names are turned down', async () => {
    const { send, player } = await api.signIn('rude@example.test');
    for (const name of ['fuck', 'Mr Shit', 'F.u.c.k', 'b i t c h', 'sh1t']) {
        assert.equal((await send('PATCH', '/me', { name })).status, 422, name);
    }
    for (const name of ['Forrest', 'Cassandra', 'Scunthorpe', 'Hancock', 'Bass Hit', 'J.R.R']) assert.equal(isRude(name), false, name);
    // One chosen before there was a filter.
    await api.pool.query("update players set name = 'Shithead' where id = $1", [player.id]);
    assert.equal((await send('PATCH', '/me', { isListed: true })).status, 422);
    assert.equal((await send('PATCH', '/me', { isListed: false })).status, 200);
});
