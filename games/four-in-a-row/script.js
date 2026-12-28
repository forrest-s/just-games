(() => {
    const { COLUMNS, ROWS, landing, winningLine, chooseColumn } = JG.fourInARow;
    const THINK_TIME = 500; // ms before the computer plays

    const board = document.getElementById('board');
    const message = document.getElementById('message');
    const opponents = document.getElementById('opponents');
    const undoButton = document.getElementById('undo');

    let cells = []; // 0 if empty, or the player, 1 or 2
    let moves = []; // the cells played, in order
    let starter = 1;
    let opponent = ''; // 'easy', 'medium', 'hard' or 'person'
    let winLine = null;
    let computerTimer = null;
    let isRecorded = false; // so undoing a finished game can't count it twice
    let recordNote = '';

    const saved = JG.storage.get('four-in-a-row.opponent');
    if ([...opponents.options].some(option => option.value === saved)) opponents.value = saved;

    const columns = Array.from({ length: COLUMNS }, (_, column) => {
        const element = document.createElement('button');
        element.type = 'button';
        element.className = 'column';
        element.append(...Array.from({ length: ROWS }, () => {
            const slot = document.createElement('span');
            slot.className = 'slot';
            return slot;
        }));
        element.addEventListener('click', () => { if (isHumanTurn()) play(column); });
        return element;
    });
    board.append(...columns);

    const nameOf = player => {
        if (opponent === 'person') return player === 1 ? 'Red' : 'Yellow';
        return player === 1 ? 'You' : 'Computer';
    };
    const turn = () => (moves.length % 2 === 0 ? starter : 3 - starter);
    const isOver = () => winLine !== null || moves.length === cells.length;
    const isHumanTurn = () => !isOver() && (opponent === 'person' || turn() === 1);

    // ---- Playing ----

    // One disc doesn't count as playing, and may only be the computer's.
    const isPlaying = () => moves.length > 1 && !isOver();

    function newGame() {
        if (cells.length > 0 && isPlaying()) addRecord(false); // giving up
        JG.records.start('four-in-a-row');
        opponent = opponents.value;
        cells = Array(COLUMNS * ROWS).fill(0);
        moves = [];
        winLine = null;
        isRecorded = false;
        recordNote = '';
        next();
    }

    function addRecord(won) {
        if (opponent === 'person' || isRecorded) return;
        isRecorded = true;
        recordNote = JG.records.add('four-in-a-row', { level: opponent, won });
    }

    const getState = () => (isOver() ? null : { opponent, starter, moves, isRecorded });

    function openGame(saved) {
        if (![...opponents.options].some(option => option.value === saved.opponent)) throw new Error('Unknown opponent');
        ({ opponent, starter, isRecorded = false } = saved);
        opponents.value = opponent;
        cells = Array(COLUMNS * ROWS).fill(0);
        moves = [];
        for (const cell of saved.moves) {
            cells[cell] = turn();
            moves.push(cell);
        }
        next();
    }

    function play(column) {
        const cell = landing(cells, column);
        if (cell < 0) return;
        const player = turn();
        cells[cell] = player;
        moves.push(cell);
        winLine = winningLine(cells, cell) ?? null;
        if (isOver()) addRecord(winLine ? player === 1 : null);
        next(opponent !== 'person' && player === 2 ? `Computer played column ${column + 1}. ` : '');
        slotAt(cell).firstChild.classList.add('dropped');
    }

    // Draws the board and gets the next turn going.
    function next(news = '') {
        clearTimeout(computerTimer);
        if (winLine) message.textContent = `${nameOf(cells[winLine[0]])} won! ${recordNote}`;
        else if (isOver()) message.textContent = "It's a draw.";
        else if (!isHumanTurn()) message.textContent = 'Computer is thinking...';
        else message.textContent = `${news}${opponent === 'person' ? `${nameOf(turn())}'s turn.` : 'Your turn.'}`;
        render();
        if (!isOver() && !isHumanTurn()) {
            computerTimer = setTimeout(() => play(chooseColumn(cells, 2, opponent)), THINK_TIME);
        }
    }

    // Against the computer, goes back to the player's own last move.
    function undo() {
        if (!canUndo()) return;
        do cells[moves.pop()] = 0; while (opponent !== 'person' && turn() !== 1);
        winLine = null;
        recordNote = '';
        next();
    }

    function canUndo() {
        if (opponent === 'person') return moves.length > 0;
        return (isOver() || isHumanTurn()) && moves.some(cell => cells[cell] === 1);
    }

    // ---- Drawing ----

    const slotAt = cell => columns[cell % COLUMNS].children[Math.floor(cell / COLUMNS)];

    function render() {
        const isPlayable = isHumanTurn();
        cells.forEach((player, cell) => {
            const slot = slotAt(cell);
            const isNext = isPlayable && landing(cells, cell % COLUMNS) === cell;
            slot.classList.toggle('next', isNext);
            slot.dataset.next = isNext ? turn() : '';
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
            element.setAttribute('aria-disabled', !isPlayable || discs.length === ROWS);
            element.setAttribute('aria-label', `Column ${column + 1}, ${discs.length === 0
                ? 'empty' : `from the top: ${discs.map(nameOf).join(', ')}`}`);
        });
        undoButton.disabled = !canUndo();
    }

    // ---- Controls ----

    // The players take turns at going first.
    JG.onNewGame(document.getElementById('new-game'), isPlaying, () => {
        if (moves.length > 0) starter = 3 - starter;
        newGame();
    });
    undoButton.addEventListener('click', undo);

    opponents.addEventListener('change', () => {
        if (isPlaying() && !window.confirm('Changing your opponent starts a new game. Leave this one?')) {
            opponents.value = opponent;
            return;
        }
        JG.storage.set('four-in-a-row.opponent', opponents.value);
        starter = 1;
        newGame();
    });

    board.addEventListener('keydown', event => {
        const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
        const column = columns.indexOf(event.target.closest('.column'));
        if (!step || column < 0) return;
        columns[Math.min(COLUMNS - 1, Math.max(0, column + step))].focus();
        event.preventDefault();
    });

    JG.storage.keepGame('four-in-a-row.game', { open: openGame, newGame, getState });
})();
