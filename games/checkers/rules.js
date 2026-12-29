// The rules of Checkers, as played in the US and UK. The server runs this same file to check
// online games, so it can't use anything from the page.
//
// The board is 64 cells, left to right and top to bottom. A cell is 0 if empty, 1 or 2 for a
// player's piece, or 3 or 4 for their king. Player 1 starts at the bottom and moves up.
// A move is the list of cells a piece visits: where it starts, then each place it lands.
JG.checkers = (() => {
    const SIZE = 8;
    const QUIET_LIMIT = 80; // moves by either player without a jump or a piece going forward
    const MOST_MOVES = 500;

    const isDark = cell => (Math.floor(cell / SIZE) + cell % SIZE) % 2 === 1;
    const ownerOf = piece => (piece === 0 ? 0 : (piece - 1) % 2 + 1);
    const isKing = piece => piece > 2;
    const lastRow = player => (player === 1 ? 0 : SIZE - 1);

    const start = () => Array.from({ length: SIZE * SIZE }, (_, cell) => {
        if (!isDark(cell)) return 0;
        const row = Math.floor(cell / SIZE);
        return row < 3 ? 2 : row > 4 ? 1 : 0;
    });

    const DIAGONALS = [[-1, -1], [-1, 1], [1, -1], [1, 1]];

    // For each cell and direction, the next cell and the one after, or -1 off the board.
    const NEIGHBORS = Array.from({ length: SIZE * SIZE }, (_, cell) => DIAGONALS.map(([down, right]) => {
        const at = steps => {
            const row = Math.floor(cell / SIZE) + down * steps;
            const column = cell % SIZE + right * steps;
            return Math.min(row, column) < 0 || Math.max(row, column) >= SIZE ? -1 : row * SIZE + column;
        };
        return [at(1), at(2)];
    }));
    const UP = [0, 1];
    const DOWN = [2, 3];
    const ALL = [0, 1, 2, 3];
    const directionsOf = piece => (isKing(piece) ? ALL : piece === 1 ? UP : DOWN);

    // Every way to jump from the end of `path`. A jump has to carry on for as long as it can.
    function findJumps(cells, piece, path, jumped, found) {
        const from = path[path.length - 1];
        const player = ownerOf(piece);
        let canGoOn = false;
        for (const direction of directionsOf(piece)) {
            const [over, to] = NEIGHBORS[from][direction];
            if (to < 0 || cells[over] === 0 || ownerOf(cells[over]) === player || jumped.includes(over)) continue;
            if (cells[to] !== 0 && to !== path[0]) continue;
            canGoOn = true;
            const longer = [...path, to];
            // Becoming a king ends the turn.
            if (!isKing(piece) && Math.floor(to / SIZE) === lastRow(player)) found.push(longer);
            else findJumps(cells, piece, longer, [...jumped, over], found);
        }
        if (!canGoOn && path.length > 1) found.push(path);
    }

    // Every move a player can make. If they can jump, they have to.
    function legalMoves(cells, player) {
        const jumps = [];
        const steps = [];
        for (let cell = 0; cell < cells.length; cell++) {
            const piece = cells[cell];
            if (ownerOf(piece) !== player) continue;
            findJumps(cells, piece, [cell], [], jumps);
            if (jumps.length > 0) continue;
            for (const direction of directionsOf(piece)) {
                const [to] = NEIGHBORS[cell][direction];
                if (to >= 0 && cells[to] === 0) steps.push([cell, to]);
            }
        }
        return jumps.length > 0 ? jumps : steps;
    }

    // The cells jumped over along a path.
    const jumpedBy = path => path.slice(1).map((to, i) => [path[i], to])
        .filter(([from, to]) => Math.abs(to - from) > SIZE + 1).map(([from, to]) => (from + to) / 2);

    // The board after a move. Also works for the first part of a jump.
    function apply(cells, path) {
        const after = [...cells];
        const piece = cells[path[0]];
        after[path[0]] = 0;
        for (const cell of jumpedBy(path)) after[cell] = 0;
        const to = path[path.length - 1];
        const isCrowned = !isKing(piece) && Math.floor(to / SIZE) === lastRow(ownerOf(piece));
        after[to] = isCrowned ? piece + 2 : piece;
        return after;
    }

    // Plays a list of moves from the start. Returns the board, whose turn it is, how many moves
    // there have been without progress, and the winner: 0 for a draw, or null if it isn't over.
    function replay(moves, firstPlayer) {
        let state = { cells: start(), turn: firstPlayer, quiet: 0, count: 0, winner: null };
        for (const path of moves) state = play(state, path);
        return state;
    }

    // The state after one more move, which must be legal.
    function play({ cells, turn, quiet, count }, path) {
        const isProgress = !isKing(cells[path[0]]) || jumpedBy(path).length > 0;
        const next = {
            cells: apply(cells, path), turn: 3 - turn, quiet: isProgress ? 0 : quiet + 1, count: count + 1, winner: null
        };
        if (legalMoves(next.cells, next.turn).length === 0) next.winner = turn;
        else if (next.quiet >= QUIET_LIMIT || next.count >= MOST_MOVES) next.winner = 0;
        return next;
    }

    return { SIZE, start, isDark, isKing, ownerOf, legalMoves, jumpedBy, apply, play, replay };
})();
