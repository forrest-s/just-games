// Draws a Checkers board and lets a player pick moves. Calls onMove(path) with a whole move.
// `viewer` is the player who sits at the bottom. Returns { render(state), slide(path) }, where
// the state is:
//   cells    the board, as in rules.js
//   player   whose pieces can be moved here now, or 0 for nobody
//   last     the last move, or null
JG.createCheckersBoard = (board, onMove, { viewer = 1 } = {}) => {
    const { SIZE, isDark, isKing, ownerOf, legalMoves, apply } = JG.checkers;
    const NAMES = ['empty', 'red', 'white', 'red king', 'white king'];

    let state = null;
    let moves = []; // the ones the player can choose from
    let chosen = []; // the start of one of them
    let current = 0; // the square the keyboard is on
    let position = ''; // to notice when the board changes

    const squares = Array.from({ length: SIZE * SIZE }, (_, cell) => {
        const square = document.createElement(isDark(cell) ? 'button' : 'span');
        square.className = 'square';
        if (isDark(cell)) {
            square.type = 'button';
            square.addEventListener('click', () => pick(cell));
        }
        return square;
    });

    // Player 2 sees the board the other way up.
    function turnTo(player) {
        viewer = player;
        current = player === 1 ? SIZE * (SIZE - 1) : SIZE - 1;
        board.replaceChildren(...(player === 1 ? squares : [...squares].reverse()));
    }
    turnTo(viewer);

    const startsWith = (move, path) => path.every((cell, i) => move[i] === cell);

    function pick(cell) {
        current = cell;
        const possible = moves.filter(move => startsWith(move, chosen));
        if (chosen.length > 0) {
            const step = possible.some(move => move[chosen.length] === cell);
            const ends = possible.filter(move => move.at(-1) === cell);
            const longer = step ? [...chosen, cell] : ends.length === 1 ? ends[0] : null;
            if (longer) {
                const isWhole = possible.some(move => move.length === longer.length && startsWith(move, longer));
                chosen = isWhole ? [] : longer;
                if (isWhole) onMove(longer);
                else draw();
                return;
            }
        }
        const isSame = chosen.length === 1 && chosen[0] === cell;
        chosen = !isSame && moves.some(move => move[0] === cell) ? [cell] : [];
        draw();
    }

    function draw() {
        const { last } = state;
        // Halfway through a jump, shows where the piece has got to.
        const cells = chosen.length > 1 ? apply(state.cells, chosen) : state.cells;
        const possible = chosen.length > 0 ? moves.filter(move => startsWith(move, chosen)) : [];
        const targets = new Set(possible.map(move => move[chosen.length]));
        const movable = new Set(chosen.length > 0 ? [] : moves.map(move => move[0]));

        squares.forEach((square, cell) => {
            if (!isDark(cell)) return;
            const piece = cells[cell];
            const isTarget = targets.has(cell);
            const isChosen = chosen.at(-1) === cell;
            square.classList.toggle('target', isTarget);
            square.classList.toggle('chosen', isChosen);
            square.classList.toggle('movable', movable.has(cell));
            square.classList.toggle('last', Boolean(last?.includes(cell)));
            square.tabIndex = cell === current ? 0 : -1;
            const notes = [NAMES[piece], isChosen && 'picked', isTarget && 'can go here', movable.has(cell) && 'can move'];
            square.setAttribute('aria-label', `Row ${rowOf(cell) + 1}, column ${columnOf(cell) + 1}: ${notes.filter(Boolean).join(', ')}`);
            if (piece === 0) {
                square.replaceChildren();
            } else if (square.firstChild?.dataset.piece !== String(piece)) {
                square.replaceChildren(createPiece(piece));
            }
        });
    }

    function createPiece(piece) {
        const element = document.createElement('span');
        element.className = 'piece';
        element.dataset.piece = piece;
        element.dataset.player = ownerOf(piece);
        if (isKing(piece)) element.textContent = '♛';
        return element;
    }

    // Where a cell is on the screen.
    const seen = cell => (viewer === 1 ? cell : SIZE * SIZE - 1 - cell);
    const rowOf = cell => Math.floor(seen(cell) / SIZE);
    const columnOf = cell => seen(cell) % SIZE;

    board.addEventListener('keydown', event => {
        const step = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -2], ArrowRight: [0, 2] }[event.key];
        if (!step) return;
        event.preventDefault();
        const row = rowOf(current) + step[0];
        let column = columnOf(current) + step[1];
        // Dark squares are one to the side in the next row.
        if (step[0] !== 0) column += column % 2 === 0 ? 1 : -1;
        if (Math.min(row, column) < 0 || Math.max(row, column) >= SIZE) return;
        current = seen(row * SIZE + column);
        draw();
        squares[current].focus();
    });

    return {
        turnTo,

        render(latest) {
            state = latest;
            const before = position;
            position = state.cells.join('');
            if (position !== before || state.player === 0) chosen = [];
            moves = state.player === 0 ? [] : legalMoves(state.cells, state.player);
            draw();
        },

        // Shows the piece at the end of a move sliding there.
        slide(path) {
            const piece = squares[path.at(-1)].firstChild;
            if (!piece || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
            const { offsetWidth: size } = squares[0];
            const end = path.at(-1);
            piece.animate(path.map(cell => ({
                translate: `${(columnOf(cell) - columnOf(end)) * size}px ${(rowOf(cell) - rowOf(end)) * size}px`
            })), { duration: 200 * (path.length - 1), easing: 'ease-in-out' });
        }
    };
};
