const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const { copy, createLocalStorage, openPage } = require('./load.js');

const blank = { played: 0, won: 0, streak: 0, longestStreak: 0, guesses: 0, best: {} };

describe('best values', () => {
    test('a game with no records yet is blank', () => {
        assert.deepEqual(copy(openPage().records.get('freecell')), blank);
    });

    // The first result, a worse one, then a better one.
    const cases = [
        ['memory', 'time', 60000, 70000, 50000],
        ['memory', 'moves', 30, 31, 29],
        ['golf', 'cardsLeft', 5, 6, 0],
        ['shut-the-box', 'lowScore', 12, 13, 0],
        ['yacht', 'score', 200, 199, 201],
        ['2048', 'tile', 256, 128, 512],
        ['blackjack', 'chips', 1000, 0, 1500]
    ];
    for (const [id, field, first, worse, better] of cases) {
        test(`${id} keeps the best ${field}`, () => {
            const { records } = openPage();
            const best = () => records.get(id).best[field];

            assert.match(records.add(id, { values: { [field]: first } }), /New record!/);
            assert.equal(best(), first);
            assert.doesNotMatch(records.add(id, { values: { [field]: worse } }), /New record!/);
            assert.equal(best(), first);
            assert.match(records.add(id, { values: { [field]: better } }), /New record!/);
            assert.equal(best(), better);
        });
    }

    test('matching a record is not a new one', () => {
        const { records } = openPage();
        records.add('yacht', { values: { score: 200 } });
        assert.equal(records.add('yacht', { values: { score: 200 } }), 'Best score: 200.');
    });

    test('each value is compared by itself', () => {
        const { records } = openPage();
        records.add('memory', { values: { time: 60000, moves: 30 } });
        const note = records.add('memory', { values: { time: 65000, moves: 28 } });
        assert.equal(note, 'Best time: 1:00. New record! Fewest moves: 28.');
        assert.deepEqual(copy(records.get('memory').best), { time: 60000, moves: 28 });
    });

    test('a win without a time leaves the best time alone', () => {
        const { records } = openPage();
        records.add('memory', { values: { time: 60000, moves: 30 } });
        records.add('memory', { values: { time: undefined, moves: 25 } });
        assert.deepEqual(copy(records.get('memory').best), { time: 60000, moves: 25 });
    });

    test('values a game does not keep are ignored', () => {
        const { records } = openPage();
        assert.equal(records.add('yacht', { values: { score: 200, lowScore: 200 } }), 'New record! Best score: 200.');
        assert.deepEqual(copy(records.get('yacht').best), { score: 200 });
    });
});

describe('wins, losses and streaks', () => {
    // Adds one game for each letter: w for a win, l for a loss, d for a draw.
    const play = (records, id, results, level) => {
        for (const result of results) records.add(id, { level, won: { w: true, l: false, d: null }[result] });
        const { played, won, streak, longestStreak } = records.get(id, level);
        return { played, won, streak, longestStreak };
    };

    test('wins are counted and build a streak', () => {
        const totals = play(openPage().records, 'pig', 'www');
        assert.deepEqual(totals, { played: 3, won: 3, streak: 3, longestStreak: 3 });
    });

    test('a loss ends the streak but not the longest one', () => {
        const totals = play(openPage().records, 'pig', 'wwwlw');
        assert.deepEqual(totals, { played: 5, won: 4, streak: 1, longestStreak: 3 });
    });

    test('a longer streak replaces the longest one', () => {
        const totals = play(openPage().records, 'pig', 'wwlwww');
        assert.deepEqual(totals, { played: 6, won: 5, streak: 3, longestStreak: 3 });
    });

    test('a draw counts as played and leaves the streak alone', () => {
        const totals = play(openPage().records, 'four-in-a-row', 'wwdw', 'easy');
        assert.deepEqual(totals, { played: 4, won: 3, streak: 3, longestStreak: 3 });
    });

    test('comparing values without a result counts nothing', () => {
        const { records } = openPage();
        records.add('freecell', { values: { moves: 90 } });
        assert.deepEqual(copy(records.get('freecell')), { ...blank, best: { moves: 90 } });
    });

    test('games that only keep bests count nothing', () => {
        assert.deepEqual(play(openPage().records, 'yacht', 'wl'), { played: 0, won: 0, streak: 0, longestStreak: 0 });
    });

    test('the player hears about a streak from the second win', () => {
        const { records } = openPage();
        assert.equal(records.add('pig', { won: true }), '');
        assert.equal(records.add('pig', { won: true }), '2 wins in a row!');
        assert.equal(records.add('pig', { won: false }), '');
    });

    test('a game without streaks does not mention one', () => {
        const { records } = openPage();
        records.add('golf', { won: true });
        assert.equal(records.add('golf', { won: true }), '');
    });

    test('guesses are added up for wins only', () => {
        const { records } = openPage();
        records.add('five-letters', { won: true, guesses: 3 });
        records.add('five-letters', { won: false, guesses: 6 });
        records.add('five-letters', { won: true, guesses: 5 });
        assert.equal(records.get('five-letters').guesses, 8);
    });
});

describe('keeping records apart', () => {
    test('levels have their own records', () => {
        const { records } = openPage();
        records.add('sudoku', { level: 'easy', won: true, values: { time: 60000 } });
        records.add('sudoku', { level: 'hard', won: true, values: { time: 900000 } });
        assert.equal(records.get('sudoku', 'easy').best.time, 60000);
        assert.equal(records.get('sudoku', 'hard').best.time, 900000);
        assert.deepEqual(copy(records.get('sudoku', 'medium')), blank);
    });

    test('games have their own records', () => {
        const { records } = openPage();
        records.add('pig', { won: true });
        assert.deepEqual(copy(records.get('ten-thousand')), blank);
    });
});

describe('saving', () => {
    test('records are still there after a reload', () => {
        const localStorage = createLocalStorage({});
        openPage({ localStorage }).records.add('golf', { won: true, values: { cardsLeft: 0 } });
        const { played, won, best } = copy(openPage({ localStorage }).records.get('golf'));
        assert.deepEqual({ played, won, best }, { played: 1, won: 1, best: { cardsLeft: 0 } });
    });

    test('games still work when the browser blocks storage', () => {
        const blocked = () => { throw new Error('Storage is blocked'); };
        const { records } = openPage({ localStorage: { getItem: blocked, setItem: blocked } });
        assert.equal(records.add('yacht', { values: { score: 200 } }), 'New record! Best score: 200.');
    });

    test('clearing removes records but not games in progress', () => {
        const page = openPage({ saved: { 'freecell.game': { deck: [] } } });
        page.records.add('freecell', { won: true, values: { moves: 90 } });
        page.records.add('sudoku', { level: 'easy', won: true });
        page.records.clear();
        assert.deepEqual(copy(page.records.get('freecell')), blank);
        assert.deepEqual(copy(page.records.get('sudoku', 'easy')), blank);
        assert.deepEqual(copy(page.storage.get('freecell.game')), { deck: [] });
    });
});

describe('scores from before there were records', () => {
    test('the 2048 best is brought over once', () => {
        const localStorage = createLocalStorage({ '2048.best': 5000 });
        assert.equal(openPage({ localStorage }).records.get('2048').best.score, 5000);
        openPage({ localStorage }).records.clear();
        assert.deepEqual(copy(openPage({ localStorage }).records.get('2048')), blank);
    });

    test('an old 2048 best does not replace a higher record', () => {
        const saved = { '2048.best': 5000, 'records.2048': { all: { ...blank, best: { score: 8000 } } } };
        assert.equal(openPage({ saved }).records.get('2048').best.score, 8000);
    });

    test('Five Letters wins are brought over once, and the streak carries on', () => {
        const localStorage = createLocalStorage({ 'five-letters.stats': { played: 5, won: 3, streak: 2 } });
        const { records } = openPage({ localStorage });
        assert.equal(records.get('five-letters').longestStreak, 2);
        records.add('five-letters', { won: true, guesses: 4 });
        assert.deepEqual(copy(openPage({ localStorage }).records.get('five-letters')), {
            played: 6, won: 4, streak: 3, longestStreak: 3, guesses: 4, unknownGuesses: 3, best: {}
        });
    });
});

describe('the list of games', () => {
    const { games, records } = openPage();

    test('every game with records is on the site', () => {
        const ids = new Set(games.map(game => game.id));
        assert.deepEqual(Object.keys(records.games).filter(id => !ids.has(id)), []);
    });

    test('every game uses fields that exist', () => {
        const fields = Object.values(records.games).flatMap(game => game.best ?? []);
        assert.deepEqual(fields.filter(name => !records.fields[name]), []);
    });
});

test('times are shown in minutes and seconds', () => {
    const { timer } = openPage();
    assert.deepEqual([0, 9999, 65000, 600000, 3725000].map(timer.format), ['0:00', '0:09', '1:05', '10:00', '62:05']);
});

describe('one game', () => {
    test('counts once, even if it is won again after an undo', () => {
        const { records } = openPage();
        records.start('freecell');
        records.add('freecell', { won: true });
        assert.equal(records.add('freecell', { won: true }), '');
        records.add('freecell', { won: false });
        assert.equal(records.get('freecell').played, 1);
        records.start('freecell');
        records.add('freecell', { won: true });
        assert.equal(records.get('freecell').played, 2);
    });
});

describe('keeping a game', () => {
    // A game whose state is just `state.now`, on a page the player has used or not.
    function keep(localStorage, state, isInUse = false) {
        const JG = openPage({ localStorage });
        const changes = [];
        JG.sync = { noteChange: key => changes.push(key) };
        JG.isInUse = isInUse;
        const save = JG.storage.keepGame('freecell.game', {
            open(saved) { state.now = copy(saved); },
            newGame() { JG.records.start('freecell'); },
            getState: () => state.now
        });
        return { JG, save, changes };
    }

    test('a new game nobody has played is not saved', () => {
        const localStorage = createLocalStorage();
        keep(localStorage, { now: { moves: 0, elapsed: 0 } }).save();
        assert.equal(localStorage.getItem('justgames:freecell.game'), null);
    });

    test('a move is a change to send, but the clock running is not', () => {
        const state = { now: { moves: 0, elapsed: 0 } };
        const { JG, save, changes } = keep(createLocalStorage(), state, true);
        state.now = { moves: 0, elapsed: 5000 };
        save();
        assert.equal(JG.storage.get('freecell.game').elapsed, 5000);
        assert.deepEqual(changes, []);
        state.now = { moves: 1, elapsed: 5000 };
        save();
        assert.ok(changes.includes('freecell.game'));
    });

    test('nothing counts as playing until the player does something', () => {
        const state = { now: { moves: 0 } };
        const { save, changes } = keep(createLocalStorage(), state);
        state.now = { moves: 1 }; // such as the computer going first
        save();
        assert.deepEqual(changes, []);
    });

    test('the game keeps its ID when it is opened again', () => {
        const localStorage = createLocalStorage();
        const state = { now: { moves: 0 } };
        const { JG, save } = keep(localStorage, state, true);
        const { id } = JG.records.runs.freecell;
        state.now = { moves: 1 };
        save();
        assert.equal(keep(localStorage, state).JG.records.runs.freecell.id, id);
    });
});

describe('accounts', () => {
    const session = { token: 't', id: '11111111-1111-4111-8111-111111111111', email: 'ann@example.test' };

    test("have their own data, apart from a guest's", () => {
        const localStorage = createLocalStorage({ 'spider.suits': 4 });
        localStorage.setItem('justgames:session', JSON.stringify(session));
        const { storage } = openPage({ localStorage });
        assert.equal(storage.get('spider.suits'), null);
        storage.set('spider.suits', 2);
        localStorage.removeItem('justgames:session');
        assert.equal(openPage({ localStorage }).storage.get('spider.suits'), 4);
    });

    test('a page left open after signing out saves nothing', () => {
        const localStorage = createLocalStorage();
        localStorage.setItem('justgames:session', JSON.stringify(session));
        const { storage } = openPage({ localStorage });
        localStorage.removeItem('justgames:session');
        storage.set('spider.suits', 2);
        assert.deepEqual(Object.keys(localStorage), []);
    });
});
