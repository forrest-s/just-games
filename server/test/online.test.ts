// Online Four in a Row, using the site's own connection code as the players' browsers.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { after, before, describe, test } from 'node:test';
import { turnAfter, winnerOf } from '../src/four-in-a-row.ts';
import { deleteOldGames } from '../src/online-games.ts';
import { site, startApi } from './helpers.ts';

const { copy, openPage } = createRequire(import.meta.url)('../../tests/load.js');
const origin = new URL(site).origin;
const headers = { Origin: origin };

let api: Awaited<ReturnType<typeof startApi>>;
before(async () => { api = await startApi(); });
after(() => api.stop());

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
async function until(isTrue: () => unknown, what = String(isTrue)) {
    for (let i = 0; i < 500; i++) {
        if (isTrue()) return;
        await sleep(10);
    }
    assert.fail(`Never happened: ${what}`);
}

// A browser with a game open.
function openBrowser(token: string, server = api) {
    const sockets: WebSocket[] = [];
    const browser = {
        game: null as any, problems: [] as string[], isOpen: false, isGone: false, answers: 0,
        isOnline: true,
        losesAnswers: false,
        play(move: unknown) {
            const { round, moves } = browser.game;
            return browser.send({ type: 'move', round, number: moves.length, move });
        },
        send: (_message: object): boolean => false,
        // As when a phone loses its signal.
        cutOff() { for (const socket of sockets.splice(0)) socket.close(); }
    };
    class Socket extends WebSocket {
        constructor() {
            super(`${server.url.replace('http', 'ws')}/online`, { headers } as any);
            sockets.push(this);
            if (!browser.isOnline) this.close();
        }
        override addEventListener(type: string, listener: any) {
            super.addEventListener(type, (event: any) => {
                if (type !== 'message' || !browser.losesAnswers) listener(event);
            });
        }
    }
    const JG = openPage({
        files: ['backend', 'online'],
        browser: {
            WebSocket: Socket, location: new URL('http://localhost/'),
            // So that trying to reconnect doesn't keep the tests running.
            setInterval: (action: () => void, time: number) => setInterval(action, time).unref(),
            setTimeout: (action: () => void, time: number) => setTimeout(action, time).unref()
        }
    });
    const { send } = JG.openOnlineGame(token, {
        onGame(game: any) { browser.game = copy(game); browser.answers++; },
        onProblem(text: string) { browser.problems.push(text); },
        onChange(isOpen: boolean) { browser.isOpen = isOpen; },
        onGone() { browser.isGone = true; }
    });
    browser.send = send;
    return browser;
}

type Send = ReturnType<typeof api.sendAs>;
async function startGame({ host = api.sendAs(), guest = api.sendAs(), game }: { host?: Send; guest?: Send; game?: string } = {}) {
    const { code, token } = (await host('POST', '/online/games', game && { game })).body;
    const joined = (await guest('POST', `/online/games/${code}/join`)).body;
    const [one, two] = [openBrowser(token), openBrowser(joined.token)];
    await until(() => one.game?.isHere[1] && two.game?.isHere[0], 'both here');
    return { code, tokens: [token, joined.token], one, two };
}

// Plays columns in turn, waiting for each to reach both players.
async function playAll({ one, two }: { one: any; two: any }, columns: number[]) {
    for (const column of columns) {
        const count = one.game.moves.length + 1;
        const player = turnAfter(one.game.moves.length, one.game.firstSeat) === 1 ? one : two;
        assert.ok(player.play(column));
        await until(() => one.game.moves.length === count && two.game.moves.length === count, `move ${count}`);
    }
}
const RED_WINS = [0, 1, 0, 1, 0, 1, 0]; // when seat 1 goes first

test("the rules match the site's own, over random games", () => {
    const { fourInARow } = openPage({ files: ['../games/four-in-a-row/computer'] });
    const ends = { won: 0, drawn: 0 };
    for (let i = 0; i < 5000; i++) {
        const firstSeat = i % 2 ? 1 : 2;
        const cells = Array(42).fill(0);
        const moves: number[] = [];
        for (;;) {
            const open = [0, 1, 2, 3, 4, 5, 6].filter(column => cells[column] === 0);
            const column = open[Math.floor(Math.random() * open.length)]!;
            const cell = fourInARow.landing(cells, column);
            cells[cell] = turnAfter(moves.length, firstSeat);
            moves.push(column);
            const expected = fourInARow.winningLine(cells, cell) ? cells[cell] : moves.length === 42 ? 0 : null;
            assert.equal(winnerOf(moves, firstSeat), expected, moves.join());
            if (expected === null) continue;
            ends[expected ? 'won' : 'drawn']++;
            break;
        }
    }
    assert.ok(ends.won > 4000 && ends.drawn > 0, JSON.stringify(ends));
});

describe('an invite', () => {
    test('can be used once, and says who sent it', async () => {
        const ann = await api.signIn('ann@example.test');
        await ann.send('PATCH', '/me', { name: 'Ann' });
        const { code } = (await ann.send('POST', '/online/games')).body;
        const guest = api.sendAs();
        assert.deepEqual((await guest('GET', `/online/games/${code}`)).body, { game: 'four-in-a-row', host: 'Ann', isFull: false });
        const answers = await Promise.all([1, 2, 3].map(() => guest('POST', `/online/games/${code}/join`)));
        assert.deepEqual(answers.map(({ status }) => status).sort(), [201, 409, 409]);
        assert.equal((await guest('GET', `/online/games/${code}`)).body.isFull, true);
        assert.equal((await guest('GET', '/online/games/made-up')).status, 410);
        assert.equal((await guest('POST', '/online/games/made-up/join')).status, 410);
    });

    test('tells the first player when someone joins', async () => {
        const { code, token } = (await api.sendAs()('POST', '/online/games')).body;
        const one = openBrowser(token);
        await until(() => one.game);
        assert.equal(one.game.hasJoined, false);
        one.play(3); // too early, so nothing happens
        await until(() => one.answers === 2);
        assert.deepEqual(one.game.moves, []);
        await api.sendAs()('POST', `/online/games/${code}/join`);
        await until(() => one.game.hasJoined);
    });

    test('needs a session that works, if one is sent', async () => {
        assert.equal((await api.sendAs('made-up')('POST', '/online/games')).status, 401);
    });
});

describe('playing', () => {
    test('moves reach both players, and the winner is worked out', async () => {
        const game = await startGame();
        assert.deepEqual([game.one.game.seat, game.two.game.seat], [1, 2]);
        await playAll(game, RED_WINS);
        assert.deepEqual([game.one.game.winner, game.two.game.winner], [1, 1]);
        game.two.play(6);
        await sleep(50);
        assert.deepEqual(game.two.game.moves, RED_WINS);
    });

    test('nobody can play out of turn, in a full column, or for someone else', async () => {
        const game = await startGame();
        const { one, two } = game;
        two.play(0);
        await until(() => two.problems.length === 1);
        assert.match(two.problems[0]!, /turn/);
        await playAll(game, [0, 0, 0, 0, 0, 0]);
        one.play(0);
        await until(() => one.problems.length === 1);
        assert.match(one.problems[0]!, /full/);
        for (const column of [-1, 7, 1.5, '1']) one.play(column);
        await until(() => one.problems.length === 5);
        assert.equal(one.game.moves.length, 6);
        assert.equal(two.game.moves.length, 6);
    });

    test('only the first of several moves at once counts', async () => {
        const { one, two } = await startGame();
        for (const column of [1, 2, 3]) one.send({ type: 'move', round: 1, number: 0, move: column });
        await until(() => one.answers >= 4 && two.game.moves.length === 1);
        await sleep(100);
        assert.equal(two.game.moves.length, 1);
        assert.deepEqual(one.game.moves, two.game.moves);
    });

    test('giving up loses', async () => {
        const { one, two } = await startGame();
        two.send({ type: 'give-up', round: 1 });
        await until(() => one.game.winner === 1 && two.game.winner === 1);
    });

    test('a rematch needs both players, and the other one goes first', async () => {
        const game = await startGame();
        const { one, two } = game;
        one.send({ type: 'rematch', round: 1 }); // not over yet
        await playAll(game, RED_WINS);
        one.send({ type: 'rematch', round: 1 });
        one.send({ type: 'rematch', round: 1 });
        await until(() => two.game.rematchBy === 1);
        await sleep(50);
        assert.equal(two.game.round, 1);
        two.send({ type: 'rematch', round: 1 });
        await until(() => one.game.round === 2 && two.game.round === 2);
        assert.deepEqual([one.game.firstSeat, one.game.moves, one.game.winner, one.game.rematchBy], [2, [], null, null]);
        two.send({ type: 'give-up', round: 1 }); // left over from the last round
        await playAll(game, [3]);
        assert.equal(one.game.winner, null);
    });

    test('nothing private is sent', async () => {
        const { one } = await startGame({ host: (await api.signIn('private@example.test')).send });
        assert.deepEqual(Object.keys(one.game).sort(),
            ['firstSeat', 'game', 'gaveUp', 'hasJoined', 'isHere', 'moves', 'names', 'rematchBy', 'round', 'seat', 'winner']);
        const { rows } = await api.pool.query('select * from online_games');
        assert.ok(rows.length > 0);
    });
});

describe('losing the connection', () => {
    test('the other player is told, and it comes back by itself', async () => {
        const game = await startGame();
        await playAll(game, [3]);
        game.two.isOnline = false;
        game.two.cutOff();
        await until(() => game.one.game.isHere[1] === false, 'one is told');
        game.two.isOnline = true;
        await until(() => game.one.game.isHere[1] === true, 'two is back');
        await playAll(game, [3, 4]);
    });

    test('a move whose answer was lost is only played once', async () => {
        const { one, two } = await startGame();
        one.losesAnswers = true;
        one.play(3);
        await until(() => two.game.moves.length === 1);
        one.cutOff();
        one.losesAnswers = false;
        await until(() => one.game.moves.length === 1, 'it sees its own move');
        one.send({ type: 'move', round: 1, number: 0, move: 3 });
        await sleep(100);
        assert.deepEqual([one.game.moves, two.game.moves], [[3], [3]]);
        assert.deepEqual(one.problems, []);
    });

    test('a game carries on after the server restarts', async () => {
        const own = await startApi();
        const { code, token } = (await own.sendAs()('POST', '/online/games')).body;
        const joined = (await own.sendAs()('POST', `/online/games/${code}/join`)).body;
        const game = { one: openBrowser(token, own), two: openBrowser(joined.token, own) };
        await until(() => game.one.game?.isHere[1] && game.two.game?.isHere[0]);
        await playAll(game, [0, 1, 0]);
        await own.restart();
        await until(() => !game.one.isOpen && !game.two.isOpen, 'both cut off');
        await until(() => game.one.isOpen && game.two.isOpen && game.one.game.isHere[1] && game.two.game.isHere[0], 'both back');
        await playAll(game, [1, 0, 1, 0]);
        assert.equal(game.two.game.winner, 1);
        await own.stop();
    });

    test('games are deleted a week after the last move', async () => {
        const { code, token } = (await api.sendAs()('POST', '/online/games')).body;
        const age = (days: number) => api.pool.query(
            "update online_games set updated_at = now() - make_interval(days => $1) where code_hash = sha256($2::bytea)", [days, code]);
        const count = async () => (await api.pool.query(
            'select 1 from online_games where code_hash = sha256($1::bytea)', [code])).rows.length;
        await age(6);
        await deleteOldGames(api.pool);
        assert.equal(await count(), 1);
        await age(8);
        const browser = openBrowser(token);
        await until(() => browser.isGone);
        await deleteOldGames(api.pool);
        assert.equal(await count(), 0);
    });
});

describe('records', () => {
    const online = async (send: Send) => (await send('GET', '/records')).body['four-in-a-row']?.online;

    test('count for both players, once', async () => {
        const [ann, bob] = [await api.signIn('ann-r@example.test'), await api.signIn('bob-r@example.test')];
        const game = await startGame({ host: ann.send, guest: bob.send });
        await playAll(game, RED_WINS);
        game.two.send({ type: 'give-up', round: 1 });
        await sleep(50);
        const [forAnn, forBob] = [await online(ann.send), await online(bob.send)];
        assert.deepEqual([forAnn.played, forAnn.won, forAnn.streak], [1, 1, 1]);
        assert.deepEqual([forBob.played, forBob.won, forBob.streak], [1, 0, 0]);
        const { rows } = await api.pool.query('select winner, loser from online_results');
        assert.deepEqual(rows, [{ winner: ann.player.id, loser: bob.player.id }]);
    });

    test("don't count against yourself, or before both have moved", async () => {
        const ann = await api.signIn('ann-s@example.test');
        const alone = await startGame({ host: ann.send, guest: ann.send });
        await playAll(alone, RED_WINS);
        const short = await startGame({ host: ann.send });
        await playAll(short, [3]);
        short.two.send({ type: 'give-up', round: 1 });
        await until(() => short.one.game.winner === 1);
        assert.equal(await online(ann.send), undefined);
    });

    test('only reach the leaderboard for two accounts and a real length of game', async () => {
        const [ann, bob] = [await api.signIn('ann-l@example.test'), await api.signIn('bob-l@example.test')];
        const mine = async () => (await api.pool.query('select 1 from online_results where $1 in (winner, loser)', [ann.player.id])).rows.length;
        await playAll(await startGame({ host: ann.send }), RED_WINS); // against a guest
        const short = await startGame({ host: ann.send, guest: bob.send });
        await playAll(short, [0, 1, 0, 1]);
        short.two.send({ type: 'give-up', round: 1 });
        await until(() => short.one.game.winner === 1);
        assert.equal(await mine(), 0);
        assert.equal((await online(ann.send)).won, 2);
    });

    test("can't be sent by a browser", async () => {
        const { send } = await api.signIn('cheat@example.test');
        const id = crypto.randomUUID();
        const finishedAt = new Date().toISOString();
        const result = { id, game: 'four-in-a-row', level: 'online', won: true, isCounted: true, stats: {}, finishedAt };
        assert.equal((await send('POST', '/results', [result])).status, 400);
        const records = { 'four-in-a-row': { online: { played: 9, won: 9 } } };
        assert.equal((await send('POST', '/record-imports', { id, takenAt: finishedAt, records })).status, 400);
        assert.equal(await online(send), undefined);
    });

    test('an account can be deleted without ending the game', async () => {
        const ann = await api.signIn('ann-d@example.test');
        await ann.send('PATCH', '/me', { name: 'Leaver' });
        const game = await startGame({ host: ann.send });
        assert.equal(game.two.game.names[0], 'Leaver');
        await ann.send('DELETE', '/me');
        await playAll(game, RED_WINS);
        assert.equal(game.two.game.names[0], null);
    });
});

describe('Checkers', () => {
    const { checkers } = openPage({ files: ['../games/checkers/rules'] });

    test('a whole game is checked, saved and counted', async () => {
        const [ann, bob] = [await api.signIn('ann-c@example.test'), await api.signIn('bob-c@example.test')];
        const { one, two } = await startGame({ host: ann.send, guest: bob.send, game: 'checkers' });
        let state = checkers.replay([], 1);
        while (state.winner === null) {
            const moves = checkers.legalMoves(state.cells, state.turn);
            const move = copy(moves[Math.floor(Math.random() * moves.length)]);
            const [player, other] = state.turn === 1 ? [one, two] : [two, one];
            player.play(move);
            state = checkers.play(state, move);
            await until(() => other.game.moves.length === state.count, `move ${state.count}: ${player.problems}`);
            // Stops a very long game before the limit on messages.
            if (state.count % 100 === 0) break;
        }
        assert.deepEqual([one.game.winner, two.game.winner], [state.winner, state.winner]);
        assert.deepEqual(copy(checkers.replay(one.game.moves, 1)), copy(state));
        if (state.winner === null) return;
        const { online } = (await ann.send('GET', '/records')).body.checkers;
        assert.deepEqual([online.played, online.won], [1, state.winner === 1 ? 1 : 0]);
        const { rows } = await api.pool.query("select winner from online_results where game = 'checkers'");
        assert.equal(rows.length, state.winner === 0 ? 0 : 1);
    });

    test('moves against the rules are turned down', async () => {
        const { one, two } = await startGame({ game: 'checkers' });
        for (const move of [[40, 40], [40, 32], [40, 26], [17, 24], [40], [], 40, [40, 33, 26]]) one.play(move);
        await until(() => one.problems.length === 8);
        one.play([40, 33]);
        await until(() => two.game.moves.length === 1);
        assert.deepEqual(two.game.moves, [[40, 33]]);
        assert.equal(two.game.game, 'checkers');
    });
});

describe('Sea Battle', () => {
    const fleet = [[0, false], [10, false], [20, false], [30, false], [40, false]];
    const other = [[90, false], [80, false], [70, false], [60, false], [50, false]];
    const setUp = (browser: any, setup: unknown) => browser.send({ type: 'setup', round: browser.game.round, setup });

    test('waits for both fleets, and never shows the other one', async () => {
        const { one, two } = await startGame({ game: 'sea-battle' });
        one.play(5); // too early
        setUp(one, [[0, false]]);
        await until(() => one.problems.length === 1);
        setUp(one, fleet);
        await until(() => two.game.ready[0]);
        assert.deepEqual([one.game.fleets, two.game.fleets], [[fleet, null], [null, null]]);
        setUp(one, other); // can't be changed
        setUp(two, other);
        await until(() => one.game.ready[1] && two.game.ready[1]);
        assert.deepEqual([one.game.fleets, two.game.fleets, one.game.moves], [[fleet, null], [null, other], []]);
        assert.ok(!('setups' in one.game) && !('setups' in two.game));

        await playAll({ one, two }, [90, 99, 50, 98, 51]);
        assert.deepEqual(two.game.hits, [true, false, true, false, true]);
        assert.deepEqual([one.game.sunk, one.game.fleets[1]], [[[], [{ ship: 4, place: [50, false] }]], null]);
        two.play(99);
        await until(() => two.problems.length === 1);
        assert.match(two.problems[0]!, /already/);
        two.send({ type: 'give-up', round: 1 });
        await until(() => one.game.winner === 1);
        assert.deepEqual([one.game.gaveUp, one.game.fleets], [true, [fleet, other]]);
    });

    test('is won by sinking everything, and a rematch starts with new fleets', async () => {
        const { one, two } = await startGame({ game: 'sea-battle' });
        setUp(one, fleet);
        setUp(two, fleet);
        await until(() => one.game.ready[1] && two.game.ready[0]);
        const targets = [0, 1, 2, 3, 4, 10, 11, 12, 13, 20, 21, 22, 30, 31, 32, 40, 41];
        await playAll({ one, two }, targets.flatMap((cell, i) => (i < 16 ? [cell, 99 - i] : [cell])));
        assert.deepEqual([one.game.winner, two.game.winner, one.game.gaveUp], [1, 1, false]);
        one.send({ type: 'rematch', round: 1 });
        two.send({ type: 'rematch', round: 1 });
        await until(() => one.game.round === 2 && two.game.round === 2);
        assert.deepEqual([one.game.ready, one.game.fleets, one.game.hits], [[false, false], [null, null], []]);
    });

    test('fleets against the rules are turned down', async () => {
        const { one, two } = await startGame({ game: 'sea-battle' });
        const rest = fleet.slice(1);
        const bad = [
            null, undefined, {}, 'fleet', 5, [null, null, null, null, null], [[0.5, false], ...rest], [[-1, false], ...rest],
            [[100, true], ...rest], [['0', false], ...rest], [[0, 1], ...rest], [[0, false, 1], ...rest], [[6, false], ...rest],
            [[60, true], ...rest], [[10, false], ...rest], [...fleet, [90, false]]
        ];
        for (const setup of bad) setUp(one, setup);
        await until(() => one.problems.length === bad.length, `${one.problems.length} of ${bad.length}`);
        setUp(one, fleet); // still connected
        await until(() => two.game.ready[0]);
        assert.deepEqual(one.game.fleets, [fleet, null]);
    });

    test('giving up before placing ships works, and shows nothing', async () => {
        const { one, two } = await startGame({ game: 'sea-battle' });
        setUp(one, fleet);
        await until(() => two.game.ready[0]);
        two.send({ type: 'give-up', round: 1 });
        await until(() => two.game.winner === 1);
        assert.deepEqual(two.game.fleets, [null, null]);
    });
});

describe('misuse', () => {
    const status = (url: string, options: object) => new Promise<string>(resolve => {
        const socket = new WebSocket(url.replace('http', 'ws'), options as any);
        socket.addEventListener('open', () => { resolve('open'); });
        socket.addEventListener('error', () => { resolve('refused'); });
    });

    test('other sites and addresses are refused', async () => {
        assert.equal(await status(`${api.url}/online`, { headers }), 'open');
        assert.equal(await status(`${api.url}/online`, { headers: { Origin: 'https://evil.test' } }), 'refused');
        assert.equal(await status(`${api.url}/online`, {}), 'refused');
        assert.equal(await status(`${api.url}/other`, { headers }), 'refused');
        assert.equal((await api.sendAs()('POST', '/online/games', { game: 'chess' })).status, 400);
    });

    test('each address can only do so much', async () => {
        const strict = await startApi({ gamesPerHour: 2, connections: 2, wrongTokens: 3 });
        const from = (address: string) => ({ headers: { ...headers, 'X-Forwarded-For': `9.9.9.9, ${address}` } });
        const open = (address: string) => status(`${strict.url}/online`, from(address));
        assert.deepEqual([await open('1.1.1.1'), await open('1.1.1.1'), await open('1.1.1.1')], ['open', 'open', 'refused']);
        assert.equal(await open('2.2.2.2'), 'open');

        const create = () => strict.sendAs()('POST', '/online/games');
        assert.deepEqual([(await create()).status, (await create()).status, (await create()).status], [201, 201, 429]);
        for (let i = 0; i < 3; i++) assert.equal((await strict.sendAs()('GET', '/online/games/made-up')).status, 410);
        assert.equal((await strict.sendAs()('GET', '/online/games/made-up')).status, 429);
        await strict.stop();
    });

    test('nonsense does no harm', async () => {
        const { token } = (await api.sendAs()('POST', '/online/games')).body;
        const socket = new WebSocket(`${api.url.replace('http', 'ws')}/online`, { headers } as any);
        const answers: any[] = [];
        let code = 0;
        socket.addEventListener('message', ({ data }) => { answers.push(JSON.parse(data as string)); });
        socket.addEventListener('close', event => { code = event.code; });
        await until(() => socket.readyState === WebSocket.OPEN);
        for (const text of ['', '{', 'null', '[]', '{"type":"other"}', '{"type":"look"}', '{"type":"hello"}']) socket.send(text);
        await until(() => answers.length === 7);
        assert.ok(answers.every(({ type }) => type === 'error'));
        socket.send(JSON.stringify({ type: 'hello', token }));
        await until(() => answers.at(-1).type === 'game');
        socket.send('x'.repeat(2000));
        await until(() => code !== 0);
        assert.equal((await fetch(`${api.url}/health`)).status, 200);
    });

    test('a flood of messages is cut off', async () => {
        const { one } = await startGame();
        for (let i = 0; i < 70; i++) one.send({ type: 'look' });
        await until(() => !one.isOpen);
    });
});
