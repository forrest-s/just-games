(() => {
    const { legalMoves, jumpedBy, replay } = JG.checkers;
    const THINK_TIME = 600; // ms before the computer plays

    const message = document.getElementById('message');
    const opponents = document.getElementById('opponents');
    const undoButton = document.getElementById('undo');

    let moves = []; // each a path, as in rules.js
    let state = null; // the board after them
    let past = []; // the boards before each move
    let starter = 1;
    let opponent = ''; // 'easy', 'medium', 'hard' or 'person'
    let computerTimer = null;
    let isRecorded = false; // so undoing a finished game can't count it twice
    let recordNote = '';

    const isKnown = value => [...opponents.options].some(option => option.value === value);
    const saved = JG.storage.get('checkers.opponent');
    if (isKnown(saved)) opponents.value = saved;

    const board = JG.createCheckersBoard(document.getElementById('board'), path => { if (isHumanTurn()) play(path); });

    const nameOf = player => {
        if (opponent === 'person') return player === 1 ? 'Red' : 'White';
        return player === 1 ? 'You' : 'Computer';
    };
    const isOver = () => state.winner !== null;
    const isHumanTurn = () => !isOver() && (opponent === 'person' || state.turn === 1);

    // ---- Playing ----

    // One move doesn't count as playing, and may only be the computer's.
    const isPlaying = () => moves.length > 1 && !isOver();

    function setMoves(list) {
        moves = list;
        past = moves.map((_, i) => replay(moves.slice(0, i), starter).cells);
        state = replay(moves, starter);
    }

    function newGame() {
        if (state && isPlaying()) addRecord(false); // giving up
        JG.records.start('checkers');
        opponent = opponents.value;
        isRecorded = false;
        recordNote = '';
        setMoves([]);
        next();
    }

    function addRecord(won) {
        if (opponent === 'person' || isRecorded) return;
        isRecorded = true;
        recordNote = JG.records.add('checkers', { level: opponent, won });
    }

    const getState = () => (isOver() ? null : { opponent, starter, moves, isRecorded });

    function openGame(saved) {
        if (!isKnown(saved.opponent)) throw new Error('Unknown opponent');
        ({ opponent, starter, isRecorded = false } = saved);
        opponents.value = opponent;
        setMoves(saved.moves);
        next();
    }

    function play(path) {
        const player = state.turn;
        past.push(state.cells);
        moves.push(path);
        state = JG.checkers.play(state, path);
        if (isOver()) addRecord(state.winner === 0 ? null : state.winner === 1);
        const taken = jumpedBy(path).length;
        const isComputer = opponent !== 'person' && player === 2;
        next(isComputer && taken > 0 ? `Computer took ${taken === 1 ? 'a piece' : `${taken} pieces`}. ` : '');
        board.slide(path);
    }

    // Draws the board and gets the next turn going.
    function next(news = '') {
        clearTimeout(computerTimer);
        const mustJump = !isOver() && jumpedBy(legalMoves(state.cells, state.turn)[0]).length > 0;
        if (state.winner) message.textContent = `${nameOf(state.winner)} won! ${recordNote}`;
        else if (isOver()) message.textContent = "It's a draw.";
        else if (!isHumanTurn()) message.textContent = 'Computer is thinking...';
        else message.textContent = `${news}${opponent === 'person' ? `${nameOf(state.turn)}'s turn.` : 'Your turn.'}${mustJump ? ' You have to jump.' : ''}`;
        board.render({ cells: state.cells, player: isHumanTurn() ? state.turn : 0, last: moves.at(-1) ?? null });
        undoButton.disabled = !canUndo();
        if (!isOver() && !isHumanTurn()) {
            computerTimer = setTimeout(() => play(JG.checkersComputer.chooseMove(state.cells, 2, opponent, past)), THINK_TIME);
        }
    }

    // Against the computer, goes back to the player's own last move.
    function undo() {
        if (!canUndo()) return;
        const list = [...moves];
        const turnAfter = count => (count % 2 === 0 ? starter : 3 - starter);
        do list.pop(); while (opponent !== 'person' && turnAfter(list.length) !== 1);
        recordNote = '';
        setMoves(list);
        next();
    }

    function canUndo() {
        if (opponent === 'person') return moves.length > 0;
        return (isOver() || isHumanTurn()) && moves.length > (starter === 1 ? 0 : 1);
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
        JG.storage.set('checkers.opponent', opponents.value);
        starter = 1;
        newGame();
    });

    JG.storage.keepGame('checkers.game', { open: openGame, newGame, getState });
})();
