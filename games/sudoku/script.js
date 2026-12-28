(() => {
    const { LEVELS, PEERS, generate } = JG.sudoku;

    const grid = document.getElementById('grid');
    const pad = document.getElementById('pad');
    const message = document.getElementById('message');
    const levelSelect = document.getElementById('level');
    const undoButton = document.getElementById('undo');
    const eraseButton = document.getElementById('erase');
    const notesButton = document.getElementById('notes');
    const checkButton = document.getElementById('check');
    const winDialog = document.getElementById('win-dialog');
    const timer = JG.timer.create(document.getElementById('time'));

    let game = null; // { level, puzzle, solution, values, notes } with notes as bits
    let history = []; // { values, notes } before each change
    let selected = 0;
    let isNoting = false;
    let wrong = []; // cells found by the Check button, until the next change

    const cells = Array.from({ length: 81 }, (_, i) => {
        const element = document.createElement('button');
        element.type = 'button';
        element.className = 'cell';
        element.addEventListener('click', () => select(i));
        return element;
    });
    grid.append(...cells);

    const padButtons = Array.from({ length: 9 }, (_, i) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'pad-number';
        button.addEventListener('click', () => enter(i + 1));
        return button;
    });
    pad.append(...padButtons);

    const isDone = () => game.values.every((value, i) => value === game.solution[i]);
    const isStarted = () => game.notes.some(Boolean) || game.values.some((value, i) => value !== game.puzzle[i]);
    const isGiven = cell => game.puzzle[cell] !== 0;

    // ---- Starting and saving ----

    function newGame() {
        const level = levelSelect.value;
        const { puzzle, solution } = generate(level);
        open({ level, puzzle, solution, values: [...puzzle], notes: Array(81).fill(0) }, 0);
    }

    function open(opened, elapsed) {
        game = opened;
        history = [];
        wrong = [];
        levelSelect.value = game.level;
        selected = game.values.indexOf(0);
        message.textContent = '';
        timer.reset(elapsed);
        timer.start();
        render();
        save();
    }

    // Sudoku can take a while, so the game is kept if the player leaves the page.
    function save() {
        JG.storage.set('sudoku.game', isDone() ? null : { ...game, elapsed: timer.elapsed });
    }

    function openSaved() {
        const saved = JG.storage.get('sudoku.game');
        const isUsable = saved && LEVELS[saved.level]
            && ['puzzle', 'solution', 'values', 'notes'].every(key => saved[key]?.length === 81);
        if (!isUsable) return false;
        const { elapsed, ...rest } = saved;
        open(rest, elapsed || 0);
        return true;
    }

    // ---- Playing ----

    function select(cell) {
        selected = cell;
        render();
    }

    // Makes a change that can be undone.
    function change(action) {
        history.push({ values: [...game.values], notes: [...game.notes] });
        action();
        afterChange();
    }

    function afterChange() {
        wrong = [];
        const isFull = game.values.every(Boolean);
        message.textContent = isFull && !isDone() ? 'Not quite. Some numbers clash.' : '';
        if (isDone()) timer.stop();
        render();
        save();
        if (isDone()) {
            document.getElementById('win-time').textContent = JG.timer.format(timer.elapsed);
            JG.records.show(winDialog,
                JG.records.add('sudoku', { level: game.level, won: true, values: { time: timer.elapsed } }));
            winDialog.showModal();
        }
    }

    // Puts a number or a note in the selected cell, or takes it out if it's already there.
    function enter(number) {
        if (isGiven(selected) || isDone()) return;
        const bit = 1 << (number - 1);
        if (isNoting) {
            if (game.values[selected] === 0) change(() => { game.notes[selected] ^= bit; });
            return;
        }
        change(() => {
            if (game.values[selected] === number) {
                game.values[selected] = 0;
                return;
            }
            game.values[selected] = number;
            game.notes[selected] = 0;
            for (const peer of PEERS[selected]) game.notes[peer] &= ~bit;
        });
    }

    function erase() {
        if (isGiven(selected) || isDone() || !(game.values[selected] || game.notes[selected])) return;
        change(() => { game.values[selected] = game.notes[selected] = 0; });
    }

    function undo() {
        if (history.length === 0 || isDone()) return;
        Object.assign(game, history.pop());
        afterChange();
    }

    function toggleNotes() {
        isNoting = !isNoting;
        render();
    }

    function check() {
        wrong = [...cells.keys()].filter(i => game.values[i] && game.values[i] !== game.solution[i]);
        message.textContent = 'No mistakes so far.';
        if (wrong.length > 0) message.textContent = `${wrong.length} ${wrong.length === 1 ? 'number is' : 'numbers are'} wrong.`;
        render();
    }

    // ---- Drawing ----

    function render() {
        const { values, notes } = game;
        const value = values[selected];
        cells.forEach((element, i) => {
            const clashes = values[i] !== 0 && PEERS[i].some(peer => values[peer] === values[i]);
            const isWrong = clashes || wrong.includes(i);
            element.classList.toggle('given', isGiven(i));
            element.classList.toggle('wrong', isWrong);
            element.classList.toggle('peer', PEERS[selected].includes(i));
            element.classList.toggle('same', value !== 0 && values[i] === value);
            element.classList.toggle('selected', i === selected);
            element.tabIndex = i === selected ? 0 : -1;
            element.setAttribute('aria-pressed', i === selected);
            element.setAttribute('aria-label', describe(i, isWrong));
            if (values[i] || !notes[i]) element.textContent = values[i] || '';
            else element.replaceChildren(createNotes(notes[i]));
        });

        padButtons.forEach((button, i) => {
            const left = 9 - values.filter(other => other === i + 1).length;
            button.textContent = i + 1;
            button.classList.toggle('used-up', left <= 0);
            button.setAttribute('aria-label', `${isNoting ? 'Note ' : ''}${i + 1}, ${Math.max(0, left)} left`);
        });
        pad.classList.toggle('noting', isNoting);
        notesButton.setAttribute('aria-pressed', isNoting);
        notesButton.textContent = `Notes: ${isNoting ? 'On' : 'Off'}`;
        undoButton.disabled = history.length === 0;
        eraseButton.disabled = isGiven(selected) || !(value || notes[selected]);
    }

    function createNotes(bits) {
        const element = document.createElement('span');
        element.className = 'notes';
        for (let i = 0; i < 9; i++) {
            const note = document.createElement('i');
            note.textContent = bits & (1 << i) ? i + 1 : '';
            element.append(note);
        }
        return element;
    }

    function describe(cell, isWrong) {
        const place = `Row ${Math.floor(cell / 9) + 1}, column ${cell % 9 + 1}`;
        const noted = [1, 2, 3, 4, 5, 6, 7, 8, 9].filter(number => game.notes[cell] & (1 << (number - 1)));
        let content = noted.length > 0 ? `notes ${noted.join(' ')}` : 'empty';
        if (game.values[cell]) content = `${game.values[cell]}${isGiven(cell) ? ', given' : ''}`;
        return `${place}, ${content}${isWrong ? ', wrong' : ''}`;
    }

    // ---- Buttons and keys ----

    JG.onNewGame(document.getElementById('new-game'), () => isStarted() && !isDone(), newGame);
    undoButton.addEventListener('click', undo);
    eraseButton.addEventListener('click', erase);
    notesButton.addEventListener('click', toggleNotes);
    checkButton.addEventListener('click', check);
    // This can arrive late, so check that a new game hasn't been started already.
    winDialog.addEventListener('close', () => { if (isDone()) newGame(); });
    window.addEventListener('pagehide', save);

    levelSelect.addEventListener('change', () => {
        if (JG.puzzle.confirmLevel(levelSelect, game.level, isStarted())) newGame();
    });

    document.addEventListener('keydown', event => {
        if (winDialog.open || event.target.closest('select, .appearance-menu')) return;
        if (event.ctrlKey || event.metaKey) {
            if (event.key.toLowerCase() !== 'z' || event.shiftKey) return;
            undo();
        } else if (event.altKey) {
            return;
        } else if (/^[1-9]$/.test(event.key)) {
            enter(Number(event.key));
        } else if (['Backspace', 'Delete', '0'].includes(event.key)) {
            erase();
        } else if (event.key.toLowerCase() === 'n') {
            toggleNotes();
        } else {
            const target = JG.puzzle.arrowTarget(event.key, selected, 9, 9);
            if (target === null) return;
            select(target);
            cells[target].focus();
        }
        event.preventDefault();
    });

    if (!openSaved()) newGame();
})();
