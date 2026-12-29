// The rules and computer players of games that keep them in files of their own.
const assert = require('node:assert/strict');
const { describe, test } = require('node:test');
const { copy, openPage } = require('./load.js');

const load = (...files) => openPage({ files: files.map(file => `../games/${file}`), browser: { performance } });
const pick = list => list[Math.floor(Math.random() * list.length)];

describe('Word Search', () => {
    const { wordSearch, wordSearchThemes } = load('word-search/words', 'word-search/generator');

    test('every theme has enough words, spelled with letters only', () => {
        for (const [theme, words] of Object.entries(wordSearchThemes)) {
            assert.ok(words.length >= 22, theme);
            assert.equal(new Set(words).size, words.length, theme);
            assert.ok(words.every(word => /^[A-Z]{3,10}$/.test(word)), theme);
        }
    });

    for (const [level, { size, count, directions }] of Object.entries(wordSearch.LEVELS)) {
        test(`${level} grids have every word once, in allowed directions`, () => {
            const allowed = new Set(copy(directions).map(String));
            for (let i = 0; i < 60; i++) {
                const { letters, words } = wordSearch.generate(level);
                assert.equal(letters.length, size * size);
                assert.match(letters, /^[A-Z]+$/);
                assert.equal(words.length, count);
                for (const { word, start, end } of words) {
                    const cells = wordSearch.line(start, end, size);
                    assert.equal(cells.map(cell => letters[cell]).join(''), word);
                    const step = [Math.floor(cells[1] / size) - Math.floor(start / size), cells[1] % size - start % size];
                    assert.ok(allowed.has(String(step)), `${word} ${step}`);
                }
            }
        });
    }
});

describe('Checkers', () => {
    const { checkers, checkersComputer } = load('checkers/rules', 'checkers/computer');
    // Rows of the board, using . for empty, r and w for pieces, and R and W for kings.
    const board = (...rows) => [...rows.join('').replaceAll(' ', '')].map(letter => '.rwRW'.indexOf(letter));
    const movesOf = (cells, player) => copy(checkers.legalMoves(cells, player)).map(String).sort();
    const empty = '........';

    test('starts with 12 pieces each and 7 moves', () => {
        const cells = checkers.start();
        assert.deepEqual([1, 2].map(player => cells.filter(piece => piece === player).length), [12, 12]);
        assert.equal(checkers.legalMoves(cells, 1).length, 7);
        assert.equal(checkers.legalMoves(cells, 2).length, 7);
    });

    // Counting every way to play the first few moves is a well-known check, with known answers.
    test('has the known number of positions after each move', () => {
        const count = (cells, player, depth) => (depth === 0 ? 1 : checkers.legalMoves(cells, player)
            .reduce((total, move) => total + count(checkers.apply(cells, move), 3 - player, depth - 1), 0));
        assert.deepEqual([1, 2, 3, 4, 5, 6, 7].map(depth => count(checkers.start(), 1, depth)), [7, 49, 302, 1469, 7361, 36768, 179740]);
    });

    test('jumps have to be taken, and carried on', () => {
        const cells = board(empty, empty, empty, '....w...', empty, '..w.....', '.r.....r', empty);
        // From 49 over 42 to 35, then over 28 to 21.
        assert.deepEqual(movesOf(cells, 1), ['49,35,21']);
        const after = checkers.apply(cells, [49, 35, 21]);
        assert.deepEqual([after[21], after[42], after[28], after[49]], [1, 0, 0, 0]);
    });

    test('pieces only go forward, and kings both ways', () => {
        assert.deepEqual(movesOf(board(empty, empty, empty, empty, '...r....', empty, empty, empty), 1), ['35,26', '35,28']);
        assert.equal(movesOf(board(empty, empty, empty, empty, '...R....', empty, empty, empty), 1).length, 4);
        // A white piece behind can't be jumped by a man.
        assert.deepEqual(movesOf(board(empty, empty, empty, empty, '...r....', '..w.....', empty, empty), 1), ['35,26', '35,28']);
    });

    test('becoming a king ends the turn', () => {
        const cells = board(empty, '..w.w...', '.r......', empty, empty, empty, empty, empty);
        assert.deepEqual(movesOf(cells, 1), ['17,3']);
        assert.equal(checkers.apply(cells, [17, 3])[3], 3);
    });

    test('a king can jump in a circle back to where it began', () => {
        const cells = board(empty, empty, '..w.w...', empty, '..w.w...', '...R....', empty, empty);
        assert.ok(movesOf(cells, 1).includes('43,25,11,29,43'));
        const after = checkers.apply(cells, [43, 25, 11, 29, 43]);
        assert.equal(after.filter(Boolean).length, 1);
        assert.equal(after[43], 3);
    });

    test('having no move loses, and going round in circles is a draw', () => {
        const stuck = { cells: board('.w......', '..r.....', '...r....', empty, empty, empty, '......r.', empty), turn: 1, quiet: 0, count: 0 };
        // White at 1 can go to 8, so it isn't over until that is blocked too.
        assert.equal(checkers.play(stuck, [54, 45]).winner, null);
        const last = { cells: board(empty, empty, empty, '..w.....', '.r......', empty, empty, empty), turn: 1, quiet: 0, count: 0 };
        assert.equal(checkers.play(last, [33, 19]).winner, 1);
        let state = { cells: board('.W......', empty, empty, empty, empty, empty, empty, '......R.'), turn: 1, quiet: 0, count: 0, winner: null };
        const circle = [[62, 53], [1, 10], [53, 62], [10, 1]];
        let moves = 0;
        while (state.winner === null) state = checkers.play(state, circle[moves++ % 4]);
        assert.deepEqual([state.winner, moves], [0, 80]);
    });

    test('random games always end, and only ever lose pieces', () => {
        for (let i = 0; i < 100; i++) {
            const moves = [];
            let state = checkers.replay([], 1 + i % 2);
            while (state.winner === null) {
                const before = state.cells.filter(Boolean).length;
                const move = pick(checkers.legalMoves(state.cells, state.turn));
                moves.push(move);
                state = checkers.play(state, move);
                assert.equal(state.cells.filter(Boolean).length, before - checkers.jumpedBy(move).length);
            }
            assert.deepEqual(copy(checkers.replay(moves, 1 + i % 2)), copy(state));
        }
    });

    test('the computer takes a win, and better levels beat worse ones', () => {
        const cells = board(empty, empty, empty, '..w.....', '.r......', empty, empty, '......r.');
        for (const level of ['medium', 'hard']) assert.deepEqual(copy(checkersComputer.chooseMove(cells, 1, level)), [33, 19]);
        const wins = { medium: 0, easy: 0, draw: 0 };
        for (let i = 0; i < 10; i++) {
            const levels = i % 2 ? [null, 'medium', 'easy'] : [null, 'easy', 'medium'];
            let state = checkers.replay([], 1);
            const past = [];
            while (state.winner === null) {
                past.push(state.cells);
                state = checkers.play(state, checkersComputer.chooseMove(state.cells, state.turn, levels[state.turn], past));
            }
            wins[state.winner ? levels[state.winner] : 'draw']++;
        }
        assert.ok(wins.medium >= 8, JSON.stringify(wins));
    });

    test('a king can jump in a loop back to where it started', () => {
        const cells = Array(64).fill(0);
        cells[42] = 3;
        for (const cell of [35, 19, 17, 33]) cells[cell] = 2;
        const moves = copy(checkers.legalMoves(cells, 1));
        assert.deepEqual(moves.map(String).sort(), ['42,24,10,28,42', '42,28,10,24,42']);
        const after = checkers.apply(cells, moves[0]);
        assert.deepEqual([after[42], after.filter(Boolean).length], [3, 1]);
        // Halfway round, the king has left its square.
        assert.deepEqual([...checkers.apply(cells, moves[0].slice(0, 2))].filter(piece => piece === 3).length, 1);
    });
});

describe('Sea Battle', () => {
    const { seaBattle, chooseShot } = load('sea-battle/rules', 'sea-battle/computer');

    test('fleets have to fit without overlapping', () => {
        const good = [[0, false], [10, false], [20, false], [30, false], [40, false]];
        const change = (ship, place) => good.map((old, i) => (i === ship ? place : old));
        assert.equal(seaBattle.isValidFleet(good), true);
        for (const fleet of [null, [], good.slice(1), change(0, [6, false]), change(0, [60, true]), change(1, [2, false]),
            change(1, [100, false]), change(1, [-1, false]), change(1, [1.5, false]), change(1, [10, 1]), change(1, [10])]) {
            assert.equal(seaBattle.isValidFleet(fleet), false, JSON.stringify(fleet));
        }
        for (let i = 0; i < 500; i++) assert.equal(seaBattle.isValidFleet(seaBattle.randomFleet()), true);
    });

    test('a ship sinks once every part is hit', () => {
        const fleet = [[0, false], [10, false], [20, false], [30, false], [40, true]];
        assert.deepEqual(copy(seaBattle.report([40, 41], fleet)), { hits: [true, false], sunk: [] });
        assert.deepEqual(copy(seaBattle.report([40, 41, 50], fleet)), { hits: [true, false, true], sunk: [4] });
        assert.equal(seaBattle.isBeaten([...Array(60).keys()], fleet), true);
        assert.equal(seaBattle.isBeaten([...Array(50).keys()], fleet), false);
    });

    test('the computer never repeats a shot, and better levels need fewer', () => {
        const average = level => {
            let total = 0;
            for (let i = 0; i < 60; i++) {
                const fleet = seaBattle.randomFleet();
                const shots = [];
                while (!seaBattle.isBeaten(shots, fleet)) {
                    const { hits, sunk } = seaBattle.report(shots, fleet);
                    const shot = chooseShot({ shots, hits, sunk: sunk.map(ship => ({ ship, place: fleet[ship] })) }, level);
                    assert.ok(shot >= 0 && shot < 100 && !shots.includes(shot));
                    shots.push(shot);
                }
                total += shots.length;
            }
            return total / 60;
        };
        const [easy, medium, hard] = ['easy', 'medium', 'hard'].map(average);
        assert.ok(hard < medium - 8 && medium < easy - 15, `${easy} ${medium} ${hard}`);
    });
});
