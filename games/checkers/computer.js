// The computer player for Checkers. It looks a few moves ahead and picks the best it can find.
//   easy    looks at its own move and the reply, and sometimes plays at random
//   medium  looks 4 moves ahead
//   hard    looks as far as it can in half a second
JG.checkersComputer = (() => {
    const { SIZE, legalMoves, apply, ownerOf, isKing } = JG.checkers;
    const LEVELS = {
        easy: { depth: 2, mistakes: 0.25 },
        medium: { depth: 4, mistakes: 0 },
        hard: { depth: 20, mistakes: 0, time: 500 }
    };
    const WIN = 100_000;
    const OUT_OF_TIME = Symbol('out of time');

    // How good the board is for `player`. A piece is worth 100.
    function score(cells, player) {
        let total = 0;
        let pieces = 0;
        let men = 0;
        const kings = [[], []];
        for (let cell = 0; cell < cells.length; cell++) {
            const piece = cells[cell];
            if (piece === 0) continue;
            const owner = ownerOf(piece);
            const row = Math.floor(cell / SIZE);
            const column = cell % SIZE;
            const isCentral = column > 1 && column < 6 && row > 1 && row < 6;
            let value = isCentral ? 4 : 0;
            if (isKing(piece)) {
                value += 160;
                kings[owner - 1].push([row, column]);
            } else {
                const forward = owner === 1 ? SIZE - 1 - row : row;
                value += 100 + forward * 3 + (forward === 0 ? 8 : 0); // the back row keeps kings out
                men++;
            }
            pieces++;
            total += owner === player ? value : -value;
        }
        // Whoever is ahead does well to trade pieces, and to go after the kings that are left.
        total += Math.sign(total) * (24 - pieces) * 2;
        if (men === 0 && kings[0].length > 0 && kings[1].length > 0) {
            const distance = Math.min(...kings[0].flatMap(a => kings[1].map(b => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])))));
            total -= Math.sign(total) * distance * 3;
        }
        return total;
    }

    // The best score `player` can be sure of, from their side.
    function search(cells, player, depth, ply, alpha, beta, deadline) {
        if (performance.now() > deadline) throw OUT_OF_TIME;
        const moves = legalMoves(cells, player);
        if (moves.length === 0) return ply - WIN;
        const isJump = Math.abs(moves[0][0] - moves[0][1]) > SIZE + 1;
        // Stopping halfway through an exchange of jumps would give the wrong idea.
        if (depth <= 0 && !isJump) return score(cells, player);
        for (const move of moves) {
            const value = -search(apply(cells, move), 3 - player, depth - 1, ply + 1, -beta, -alpha, deadline);
            if (value > alpha) alpha = value;
            if (alpha >= beta) break;
        }
        return alpha;
    }

    // `past` is the boards there have been, which it avoids going back to when it's ahead.
    function chooseMove(cells, player, level, past = []) {
        const { depth, mistakes, time = Infinity } = LEVELS[level];
        let moves = legalMoves(cells, player);
        const pick = list => list[Math.floor(Math.random() * list.length)];
        if (moves.length === 1 || Math.random() < mistakes) return pick(moves);

        const seen = new Map();
        for (const board of past) seen.set(board.join(''), (seen.get(board.join('')) ?? 0) + 1);
        const isAhead = score(cells, player) > 50;
        const deadline = performance.now() + time;
        let best = moves;
        try {
            for (let d = time === Infinity ? depth : 2; d <= depth; d++) {
                const scored = moves.map(move => {
                    const after = apply(cells, move);
                    const repeats = isAhead ? (seen.get(after.join('')) ?? 0) * 60 : 0;
                    return { move, value: -search(after, 3 - player, d - 1, 1, -Infinity, Infinity, deadline) - repeats };
                });
                scored.sort((a, b) => b.value - a.value);
                best = scored.filter(({ value }) => value >= scored[0].value - 1).map(({ move }) => move);
                moves = scored.map(({ move }) => move); // the likely best first, for the next round
                if (Math.abs(scored[0].value) > WIN / 2) break;
            }
        } catch (error) {
            if (error !== OUT_OF_TIME) throw error;
        }
        return pick(best);
    }

    return { chooseMove };
})();
