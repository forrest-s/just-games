(() => {
    const { LEVELS, generate, line } = JG.wordSearch;
    const SVG = 'http://www.w3.org/2000/svg';

    const grid = document.getElementById('grid');
    const lines = document.getElementById('lines');
    const list = document.getElementById('words');
    const message = document.getElementById('message');
    const levelSelect = document.getElementById('level');
    const hintButton = document.getElementById('hint');
    const winDialog = document.getElementById('win-dialog');
    const timer = JG.timer.create(document.getElementById('time'));

    let game = null; // { level, theme, size, letters, words, found, hinted, hasHints }
    let cells = [];
    let selected = 0; // the cell the keyboard is on
    let anchor = null; // where a word starts, once picked
    let reach = null; // the cell it stretches to for now
    let isDragging = false;

    const isDone = () => game.found.length === game.words.length;
    const isStarted = () => game.found.length > 0 || game.hasHints;

    // ---- Starting and saving ----

    function newGame() {
        const level = levelSelect.value;
        JG.records.start('word-search');
        open({ level, ...generate(level), found: [], hinted: null, hasHints: false }, 0);
    }

    function open(opened, elapsed) {
        game = opened;
        levelSelect.value = game.level;
        selected = 0;
        anchor = reach = null;
        message.textContent = '';
        document.getElementById('theme').textContent = game.theme;
        grid.style.setProperty('--size', game.size);
        lines.setAttribute('viewBox', `0 0 ${game.size} ${game.size}`);
        cells = [...game.letters].map((letter, i) => {
            const cell = document.createElement('button');
            cell.type = 'button';
            cell.className = 'cell';
            cell.textContent = letter;
            cell.setAttribute('aria-label', `${letter}, row ${Math.floor(i / game.size) + 1}, column ${i % game.size + 1}`);
            return cell;
        });
        grid.replaceChildren(...cells);
        timer.reset(elapsed);
        timer.start();
        render();
    }

    const getState = () => (isDone() ? null : { ...game, elapsed: timer.elapsed });

    function openSaved({ elapsed, ...saved }) {
        const isUsable = LEVELS[saved.level] && saved.letters.length === saved.size ** 2 && saved.words.length > 0 && saved.found;
        if (!isUsable) throw new Error('Not a saved game');
        open(saved, elapsed || 0);
    }

    // ---- Playing ----

    // Checks the letters between two cells, read in either direction.
    function tryWord(from, to) {
        const covered = line(from, to, game.size);
        const letters = covered?.map(cell => game.letters[cell]).join('');
        const reversed = letters && [...letters].reverse().join('');
        const i = game.words.findIndex(({ word }) => word === letters || word === reversed);
        anchor = reach = null;
        if (i < 0) {
            message.textContent = letters ? `${letters} isn't one of the words.` : 'Words go in a straight line.';
        } else if (game.found.includes(i)) {
            message.textContent = `You already found ${game.words[i].word}.`;
        } else {
            game.found.push(i);
            game.hinted = null;
            message.textContent = `You found ${game.words[i].word}!`;
        }
        render();
        if (i >= 0) save();
        if (isDone()) finish();
    }

    function finish() {
        timer.stop();
        document.getElementById('win-time').textContent = JG.timer.format(timer.elapsed);
        // Hints would make a best time too easy.
        const values = game.hasHints ? {} : { time: timer.elapsed };
        const note = JG.records.add('word-search', { level: game.level, won: true, values });
        JG.records.show(winDialog, game.hasHints ? 'Times with hints don\'t count as records.' : note);
        winDialog.showModal();
    }

    // Picks a cell with a tap or Enter: first one end of the word, then the other.
    function choose(cell) {
        if (isDone()) return;
        selected = cell;
        if (anchor === null) {
            anchor = reach = cell;
            message.textContent = 'Now pick the other end of the word.';
            render();
        } else if (anchor === cell) {
            anchor = reach = null;
            message.textContent = '';
            render();
        } else {
            tryWord(anchor, cell);
        }
    }

    function hint() {
        const left = game.words.filter((_, i) => !game.found.includes(i));
        if (left.length === 0) return;
        game.hasHints = true;
        const { word, start } = left[Math.floor(Math.random() * left.length)];
        game.hinted = start;
        message.textContent = `${word} starts at the marked letter.`;
        render();
        save();
    }

    // ---- Drawing ----

    function createLine(from, to, className) {
        const { size } = game;
        const element = document.createElementNS(SVG, 'line');
        element.setAttribute('class', className);
        for (const [name, value] of Object.entries({
            x1: from % size + 0.5, y1: Math.floor(from / size) + 0.5, x2: to % size + 0.5, y2: Math.floor(to / size) + 0.5
        })) element.setAttribute(name, value);
        return element;
    }

    function render() {
        const found = game.found.map(i => createLine(game.words[i].start, game.words[i].end, 'found'));
        const current = anchor !== null && line(anchor, reach, game.size) ? [createLine(anchor, reach, 'current')] : [];
        lines.replaceChildren(...found, ...current);
        cells.forEach((cell, i) => {
            cell.tabIndex = i === selected ? 0 : -1;
            cell.classList.toggle('hinted', i === game.hinted);
            cell.classList.toggle('anchor', i === anchor);
        });
        list.replaceChildren(...game.words.map(({ word }, i) => {
            const item = document.createElement('li');
            const isFound = game.found.includes(i);
            const text = document.createElement(isFound ? 's' : 'span');
            text.textContent = word;
            item.append(text);
            if (isFound) item.setAttribute('aria-label', `${word}, found`);
            return item;
        }));
        document.getElementById('left').textContent = `${game.found.length} of ${game.words.length}`;
        hintButton.disabled = isDone();
    }

    // ---- Pointer ----

    function cellAt(event) {
        const box = grid.getBoundingClientRect();
        const place = (position, start, length) =>
            Math.min(game.size - 1, Math.max(0, Math.floor((position - start) / length * game.size)));
        return place(event.clientY, box.top, box.height) * game.size + place(event.clientX, box.left, box.width);
    }

    // The nearest cell in a straight line from the start, so a finger needn't be exact.
    function snap(from, to) {
        const { size } = game;
        const row = Math.floor(from / size);
        const column = from % size;
        const down = Math.floor(to / size) - row;
        const right = to % size - column;
        const angle = Math.round(Math.atan2(down, right) / (Math.PI / 4)) * (Math.PI / 4);
        const [stepDown, stepRight] = [Math.round(Math.sin(angle)), Math.round(Math.cos(angle))];
        let steps = Math.max(Math.abs(down), Math.abs(right));
        const isInside = value => value >= 0 && value < size;
        while (!isInside(row + stepDown * steps) || !isInside(column + stepRight * steps)) steps--;
        return (row + stepDown * steps) * size + column + stepRight * steps;
    }

    let pressed = null; // the cell where the pointer went down

    grid.addEventListener('pointerdown', event => {
        if (event.button !== 0 || !event.isPrimary || isDone()) return;
        pressed = cellAt(event);
        isDragging = false;
        grid.setPointerCapture(event.pointerId);
    });
    grid.addEventListener('pointermove', event => {
        if (pressed === null) return;
        const cell = cellAt(event);
        if (!isDragging && cell === pressed) return;
        isDragging = true;
        anchor = pressed;
        reach = snap(pressed, cell);
        render();
    });
    grid.addEventListener('pointerup', () => {
        if (pressed === null) return;
        const cell = pressed;
        pressed = null;
        if (!isDragging) choose(cell);
        else if (reach !== anchor) tryWord(anchor, reach);
        else {
            anchor = reach = null;
            render();
        }
        cells[selected].focus({ preventScroll: true, focusVisible: false });
    });
    grid.addEventListener('pointercancel', () => {
        pressed = null;
        if (isDragging) anchor = reach = null;
        render();
    });
    // Shows the line while the second end is being picked with a mouse.
    grid.addEventListener('mousemove', event => {
        if (pressed !== null || anchor === null) return;
        reach = snap(anchor, cellAt(event));
        render();
    });

    // ---- Buttons and keys ----

    // Taps are handled above, so this is only for keyboards and screen readers.
    grid.addEventListener('click', event => {
        const cell = cells.indexOf(event.target.closest('.cell'));
        if (event.detail === 0 && cell >= 0) choose(cell);
    });

    grid.addEventListener('keydown', event => {
        if (event.key === 'Escape' && anchor !== null) {
            choose(anchor);
            return;
        }
        const target = JG.puzzle.arrowTarget(event.key, selected, game.size, game.size);
        if (target === null) return;
        selected = target;
        if (anchor !== null) reach = target;
        render();
        cells[target].focus();
        event.preventDefault();
    });

    JG.onNewGame(document.getElementById('new-game'), () => isStarted() && !isDone(), newGame);
    hintButton.addEventListener('click', hint);
    // This can arrive late, so check that a new game hasn't been started already.
    winDialog.addEventListener('close', () => { if (isDone()) newGame(); });
    levelSelect.addEventListener('change', () => {
        if (JG.puzzle.confirmLevel(levelSelect, game.level, isStarted())) newGame();
    });

    const save = JG.storage.keepGame('word-search.game', { open: openSaved, newGame, getState });
})();
