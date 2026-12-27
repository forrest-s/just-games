// The computer player for Four in a Row.
// A board is 42 cells, left to right and top to bottom: 0 if empty, or the player, 1 or 2.
JG.fourInARow = (() => {
    const COLUMNS = 7;
    const ROWS = 6;
    const WIN = 100000;
    const CENTRE_FIRST = [3, 2, 4, 1, 5, 0, 6]; // the middle is usually best, so try it first

    // How many moves ahead each level looks, and how long it may take.
    const LEVELS = {
        medium: { depth: 3, time: Infinity },
        hard: { depth: COLUMNS * ROWS, time: 500 } // ms
    };
    const EASY_NOTICES = 0.6; // how often the easy level spots that it has to block

    // Every line of four cells.
    const LINES = [];
    for (let row = 0; row < ROWS; row++) {
        for (let column = 0; column < COLUMNS; column++) {
            for (const [down, across] of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
                const line = [0, 1, 2, 3].map(i => [row + down * i, column + across * i]);
                if (line.every(([r, c]) => r < ROWS && c >= 0 && c < COLUMNS)) {
                    LINES.push(line.map(([r, c]) => r * COLUMNS + c));
                }
            }
        }
    }
    const LINES_THROUGH = Array.from({ length: COLUMNS * ROWS }, (_, cell) =>
        LINES.filter(line => line.includes(cell)));

    // The cell a disc dropped in this column lands in, or -1 if it's full.
    function landing(board, column) {
        for (let cell = (ROWS - 1) * COLUMNS + column; cell >= 0; cell -= COLUMNS) {
            if (board[cell] === 0) return cell;
        }
        return -1;
    }

    // The line of four that includes this cell, if there is one.
    const winningLine = (board, cell) =>
        LINES_THROUGH[cell].find(line => line.every(other => board[other] === board[cell]));

    const openColumns = board => CENTRE_FIRST.filter(column => board[column] === 0);

    // How promising a board is for a player: lines only one side can still fill count for it.
    function rate(board, player) {
        let score = 0;
        for (const [a, b, c, d] of LINES) {
            let mine = 0;
            let theirs = 0;
            for (const owner of [board[a], board[b], board[c], board[d]]) {
                if (owner === player) mine++;
                else if (owner !== 0) theirs++;
            }
            if (theirs === 0) score += mine * mine;
            else if (mine === 0) score -= theirs * theirs;
        }
        return score;
    }

    const OUT_OF_TIME = Symbol('out of time');

    // The best score the player to move can force, looking `depth` moves ahead. Lines of
    // play that can't beat `floor`, or that the opponent would avoid because of `ceiling`,
    // are cut short.
    function search(board, player, depth, floor, ceiling, deadline) {
        const columns = openColumns(board);
        if (columns.length === 0) return 0;
        if (depth === 0) return rate(board, player);
        if (performance.now() > deadline) throw OUT_OF_TIME;
        for (const column of columns) {
            const score = scoreMove(board, player, column, depth, floor, ceiling, deadline);
            if (score >= ceiling) return score;
            floor = Math.max(floor, score);
        }
        return floor;
    }

    function scoreMove(board, player, column, depth, floor, ceiling, deadline) {
        const cell = landing(board, column);
        board[cell] = player;
        try {
            if (winningLine(board, cell)) return WIN + depth; // sooner is better
            return -search(board, 3 - player, depth - 1, -ceiling, -floor, deadline);
        } finally {
            board[cell] = 0;
        }
    }

    function bestColumn(board, player, { depth: maxDepth, time }) {
        const deadline = performance.now() + time;
        const movesLeft = board.filter(owner => owner === 0).length;
        let columns = openColumns(board);
        let best = columns[0];
        // Looks one move further each time, and uses the last look it had time to finish.
        for (let depth = 1; depth <= Math.min(maxDepth, movesLeft); depth++) {
            let floor = -Infinity;
            let found = columns[0];
            try {
                for (const column of columns) {
                    const score = scoreMove(board, player, column, depth, floor, Infinity, deadline);
                    if (score > floor) [floor, found] = [score, column];
                }
            } catch (error) {
                if (error !== OUT_OF_TIME) throw error;
                break;
            }
            best = found;
            if (Math.abs(floor) >= WIN) break; // the result is already certain
            // Trying the best move first makes the next look faster.
            columns = [best, ...columns.filter(column => column !== best)];
        }
        return best;
    }

    // Takes a win, sometimes blocks one, and otherwise plays anywhere.
    function easyColumn(board, player) {
        const columns = openColumns(board);
        const winsAt = owner => columns.find(column => {
            const after = [...board];
            const cell = landing(board, column);
            after[cell] = owner;
            return winningLine(after, cell);
        });
        const block = Math.random() < EASY_NOTICES ? winsAt(3 - player) : undefined;
        return winsAt(player) ?? block ?? columns[Math.floor(Math.random() * columns.length)];
    }

    function chooseColumn(board, player, level) {
        return level === 'easy' ? easyColumn(board, player) : bestColumn([...board], player, LEVELS[level]);
    }

    return { COLUMNS, ROWS, landing, winningLine, chooseColumn };
})();
