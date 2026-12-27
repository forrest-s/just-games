// Makes Sudoku puzzles that always have exactly one solution.
// Grids are arrays of 81 numbers, left to right and top to bottom, with 0 for empty.
JG.sudoku = (() => {
    // clues        how many numbers to leave in, if the puzzle allows it
    // singlesOnly  true if it can be solved by finding, one at a time, a cell that takes
    //              only one number or a number that fits only one cell of a group
    const LEVELS = {
        easy: { clues: 40, singlesOnly: true },
        medium: { clues: 32, singlesOnly: true },
        hard: { clues: 26, singlesOnly: false }
    };
    const HARD_TRIES = 30; // puzzles to try before settling for one that turned out easier

    const ALL = 0b111111111; // numbers are kept as bits: 1 is the lowest, 9 the highest
    const CELLS = Array.from({ length: 81 }, (_, i) => i);
    const NINE = [0, 1, 2, 3, 4, 5, 6, 7, 8];

    // Every row, column and box, as lists of cells.
    const GROUPS = [
        ...NINE.map(row => NINE.map(i => row * 9 + i)),
        ...NINE.map(column => NINE.map(i => i * 9 + column)),
        ...NINE.map(box => NINE.map(i =>
            (Math.floor(box / 3) * 3 + Math.floor(i / 3)) * 9 + box % 3 * 3 + i % 3))
    ];

    // For each cell, the 20 others that can't hold the same number.
    const PEERS = CELLS.map(cell => [...new Set(GROUPS.filter(group => group.includes(cell)).flat())]
        .filter(other => other !== cell));

    const numberOf = bit => Math.log2(bit) + 1;
    const isSingle = bits => bits !== 0 && (bits & (bits - 1)) === 0;

    function shuffle(items) {
        for (let i = items.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [items[i], items[j]] = [items[j], items[i]];
        }
        return items;
    }

    // The numbers, as bits, that a cell could hold.
    function candidates(grid, cell) {
        let bits = ALL;
        for (const peer of PEERS[cell]) if (grid[peer]) bits &= ~(1 << (grid[peer] - 1));
        return bits;
    }

    // Finds up to `limit` solutions, trying numbers in random order.
    function solve(grid, limit) {
        const work = [...grid];
        const solutions = [];

        function search() {
            // The empty cell with the fewest choices keeps the search short.
            let best = null;
            let choices = [];
            for (const cell of CELLS) {
                if (work[cell]) continue;
                const bits = candidates(work, cell);
                const numbers = NINE.filter(i => bits & (1 << i)).map(i => i + 1);
                if (best === null || numbers.length < choices.length) [best, choices] = [cell, numbers];
                if (choices.length <= 1) break;
            }
            if (best === null) {
                solutions.push([...work]);
                return;
            }
            for (const number of shuffle(choices)) {
                work[best] = number;
                search();
                if (solutions.length >= limit) break;
            }
            work[best] = 0;
        }

        search();
        return solutions;
    }

    // Whether the puzzle can be finished one certain number at a time, with no guessing
    // or harder techniques. If so, it also has only one solution.
    function isSolvableBySingles(grid) {
        const work = [...grid];
        for (let progress = true; progress;) {
            progress = false;
            for (const cell of CELLS) {
                if (work[cell]) continue;
                const bits = candidates(work, cell);
                if (isSingle(bits)) {
                    work[cell] = numberOf(bits);
                    progress = true;
                }
            }
            for (const group of GROUPS) {
                for (let number = 1; number <= 9; number++) {
                    if (group.some(cell => work[cell] === number)) continue;
                    const places = group.filter(cell => !work[cell] && candidates(work, cell) & (1 << (number - 1)));
                    if (places.length === 1) {
                        work[places[0]] = number;
                        progress = true;
                    }
                }
            }
        }
        return work.every(Boolean);
    }

    // Takes numbers out of a full grid for as long as the puzzle stays fair.
    function dig(solution, { clues, singlesOnly }) {
        const puzzle = [...solution];
        const isFair = singlesOnly ? isSolvableBySingles : grid => solve(grid, 2).length === 1;
        let left = 81;
        for (const cell of shuffle([...CELLS])) {
            if (left === clues) break;
            puzzle[cell] = 0;
            if (isFair(puzzle)) left--;
            else puzzle[cell] = solution[cell];
        }
        return puzzle;
    }

    function generate(level) {
        const settings = LEVELS[level];
        for (let tries = 1; ; tries++) {
            const [solution] = solve(Array(81).fill(0), 1);
            const puzzle = dig(solution, settings);
            if (settings.singlesOnly || tries === HARD_TRIES || !isSolvableBySingles(puzzle)) {
                return { puzzle, solution };
            }
        }
    }

    return { LEVELS, GROUPS, PEERS, generate, solve, isSolvableBySingles };
})();
