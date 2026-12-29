// Makes Word Search grids. Every word is in the grid exactly once.
JG.wordSearch = (() => {
    const EAST = [0, 1];
    const SOUTH = [1, 0];
    const DIAGONALS = [[1, 1], [-1, 1]];
    const BACKWARD = [[0, -1], [-1, 0], [-1, -1], [1, -1]];
    const LEVELS = {
        easy: { size: 9, count: 8, longest: 8, directions: [EAST, SOUTH] },
        medium: { size: 12, count: 12, longest: 10, directions: [EAST, SOUTH, ...DIAGONALS] },
        hard: { size: 14, count: 16, longest: 10, directions: [EAST, SOUTH, ...DIAGONALS, ...BACKWARD] }
    };
    const ALL_DIRECTIONS = LEVELS.hard.directions;
    // Common letters come up more often, so that the words don't stand out.
    const FILLER = 'EEEEAAAARRRIIIOOOTTTNNNSSSLLLCCUUDDPPMMHHGGBBFYWKVXZJQ';

    const pick = list => list[Math.floor(Math.random() * list.length)];

    function shuffle(list) {
        const shuffled = [...list];
        for (let i = shuffled.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
        }
        return shuffled;
    }

    // The cells a word covers from `start`, or null if it would leave the grid.
    function cellsFrom(start, [down, right], length, size) {
        const row = Math.floor(start / size);
        const column = start % size;
        const lastRow = row + down * (length - 1);
        const lastColumn = column + right * (length - 1);
        if (Math.min(lastRow, lastColumn) < 0 || Math.max(lastRow, lastColumn) >= size) return null;
        return Array.from({ length }, (_, i) => (row + down * i) * size + column + right * i);
    }

    // The cells in a straight line between two, or null if they aren't in one.
    function line(from, to, size) {
        const down = Math.floor(to / size) - Math.floor(from / size);
        const right = to % size - from % size;
        if (down !== 0 && right !== 0 && Math.abs(down) !== Math.abs(right)) return null;
        return cellsFrom(from, [Math.sign(down), Math.sign(right)], Math.max(Math.abs(down), Math.abs(right)) + 1, size);
    }

    function countIn(letters, word, size) {
        let count = 0;
        for (let start = 0; start < letters.length; start++) {
            if (letters[start] !== word[0]) continue;
            for (const direction of ALL_DIRECTIONS) {
                if (cellsFrom(start, direction, word.length, size)?.every((cell, i) => letters[cell] === word[i])) count++;
            }
        }
        return count;
    }

    // Words where none is inside another, forwards or backwards.
    function chooseWords(theme, count, longest) {
        const chosen = [];
        for (const word of shuffle(JG.wordSearchThemes[theme].filter(word => word.length <= longest))) {
            const reversed = [...word].reverse().join('');
            if (chosen.some(other => other.includes(word) || other.includes(reversed)
                || word.includes(other) || reversed.includes(other))) continue;
            chosen.push(word);
            if (chosen.length === count) break;
        }
        return chosen;
    }

    // Puts the words in an empty grid, or returns null if one doesn't fit.
    function place(words, { size, directions }) {
        const letters = Array(size * size).fill('');
        const cells = {};
        for (const word of [...words].sort((a, b) => b.length - a.length)) {
            for (let tries = 0; tries < 200 && !cells[word]; tries++) {
                const covered = cellsFrom(Math.floor(Math.random() * letters.length), pick(directions), word.length, size);
                if (!covered?.every((cell, i) => ['', word[i]].includes(letters[cell]))) continue;
                covered.forEach((cell, i) => { letters[cell] = word[i]; });
                cells[word] = covered;
            }
            if (!cells[word]) return null;
        }
        return { letters, cells };
    }

    // Returns { theme, size, letters, words: [{ word, start, end }] }, with the words in
    // alphabetical order.
    function generate(level) {
        const rules = LEVELS[level];
        for (;;) {
            const theme = pick(Object.keys(JG.wordSearchThemes));
            const words = chooseWords(theme, rules.count, rules.longest).sort();
            const placed = place(words, rules);
            if (!placed) continue;
            const letters = placed.letters.map(letter => letter || pick(FILLER)).join('');
            // The filling can spell a word a second time by chance.
            if (words.some(word => countIn(letters, word, rules.size) !== 1)) continue;
            return {
                theme, size: rules.size, letters,
                words: words.map(word => ({ word, start: placed.cells[word][0], end: placed.cells[word].at(-1) }))
            };
        }
    }

    return { LEVELS, generate, line };
})();
