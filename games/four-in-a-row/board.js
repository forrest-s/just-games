// Draws a Four in a Row board. Calls onPlay(column) when one is chosen.
// Returns { render(state), drop(cell) }, where the state is:
//   cells    who has a disc in each cell, as in computer.js
//   winLine  the winning cells, or null
//   player   whose disc would be played next, or 0 while nobody here can play
//   nameOf   what to call a player, for screen readers
JG.createFourInARowBoard = (board, onPlay) => {
    const { COLUMNS, ROWS, landing } = JG.fourInARow;

    const columns = Array.from({ length: COLUMNS }, (_, column) => {
        const element = document.createElement('button');
        element.type = 'button';
        element.className = 'column';
        element.append(...Array.from({ length: ROWS }, () => {
            const slot = document.createElement('span');
            slot.className = 'slot';
            return slot;
        }));
        element.addEventListener('click', () => onPlay(column));
        return element;
    });
    board.append(...columns);

    board.addEventListener('keydown', event => {
        const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
        const column = columns.indexOf(event.target.closest('.column'));
        if (!step || column < 0) return;
        columns[Math.min(COLUMNS - 1, Math.max(0, column + step))].focus();
        event.preventDefault();
    });

    const slotAt = cell => columns[cell % COLUMNS].children[Math.floor(cell / COLUMNS)];

    return {
        render({ cells, winLine, player: next, nameOf }) {
            cells.forEach((player, cell) => {
                const slot = slotAt(cell);
                const isNext = next !== 0 && landing(cells, cell % COLUMNS) === cell;
                slot.classList.toggle('next', isNext);
                slot.dataset.next = isNext ? next : '';
                slot.classList.toggle('winner', winLine?.includes(cell) ?? false);
                if (player === 0) {
                    slot.replaceChildren();
                } else if (slot.firstChild?.dataset.player !== String(player)) {
                    const disc = document.createElement('span');
                    disc.className = 'disc';
                    disc.dataset.player = player;
                    disc.style.setProperty('--fall', Math.floor(cell / COLUMNS) + 1);
                    slot.replaceChildren(disc);
                }
            });
            columns.forEach((element, column) => {
                const discs = Array.from({ length: ROWS }, (_, row) => cells[row * COLUMNS + column]).filter(Boolean);
                // Not `disabled`, which would take keyboard focus away on every turn.
                element.setAttribute('aria-disabled', next === 0 || discs.length === ROWS);
                element.setAttribute('aria-label', `Column ${column + 1}, ${discs.length === 0
                    ? 'empty' : `from the top: ${discs.map(nameOf).join(', ')}`}`);
            });
        },

        // Shows the disc in this cell falling into place.
        drop: cell => slotAt(cell).firstChild.classList.add('dropped')
    };
};
