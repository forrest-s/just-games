(() => {
    const { COLUMNS, ROWS, landing, winningLine, chooseColumn } = JG.fourInARow;
    const THINK_TIME = 500; // ms before the computer plays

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

    const board = JG.createFourInARowBoard(document.getElementById('board'), column => {
        if (isHumanTurn()) play(column);
    });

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
        board.drop(cell);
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

    function render() {
        board.render({ cells, winLine, player: isHumanTurn() ? turn() : 0, nameOf });
        undoButton.disabled = !canUndo();
    }

    // ---- Controls ----

    // The players take turns at going first.
    JG.onNewGame(document.getElementById('new-game'), isPlaying, () => {
        if (moves.length > 0) starter = 3 - starter;
        newGame();
    });
    undoButton.addEventListener('click', undo);

    // Online games have a page of their own. The one here stays saved.
    if (JG.backend.isAvailable) opponents.append(new Option('Online: invite a friend', 'online'));

    opponents.addEventListener('change', () => {
        if (opponents.value === 'online') {
            opponents.value = opponent;
            location.assign('online.html');
            return;
        }
        if (isPlaying() && !window.confirm('Changing your opponent starts a new game. Leave this one?')) {
            opponents.value = opponent;
            return;
        }
        JG.storage.set('four-in-a-row.opponent', opponents.value);
        starter = 1;
        newGame();
    });

    JG.storage.keepGame('four-in-a-row.game', { open: openGame, newGame, getState });
})();
