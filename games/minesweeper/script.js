(() => {
    const LEVELS = {
        beginner: { columns: 9, rows: 9, mines: 10 },
        intermediate: { columns: 16, rows: 16, mines: 40 },
        expert: { columns: 30, rows: 16, mines: 99 }
    };
    const LONG_PRESS = 400; // ms a finger must stay down to place a flag
    const STILL = 10; // px it may wander and still count as a press

    const grid = document.getElementById('grid');
    const message = document.getElementById('message');
    const minesLabel = document.getElementById('mines-left');
    const levelSelect = document.getElementById('level');
    const flagButton = document.getElementById('flag-mode');
    const winDialog = document.getElementById('win-dialog');
    const timer = JG.timer.create(document.getElementById('time'));

    let level = null;
    let columns = 0;
    let rows = 0;
    let mineCount = 0;
    let cells = []; // { isMine, near, isOpen, isFlagged, element }
    let phase = 'ready'; // until the first cell is opened, then 'playing', 'won' or 'lost'
    let isFlagging = false; // when clicks place flags instead of opening cells

    const savedLevel = JG.storage.get('minesweeper.level');
    if (LEVELS[savedLevel]) levelSelect.value = savedLevel;

    // ---- Setup ----

    function newGame() {
        if (phase === 'playing') JG.records.add('minesweeper', { level, won: false }); // giving up
        JG.records.start('minesweeper');
        level = levelSelect.value;
        ({ columns, rows, mines: mineCount } = LEVELS[level]);
        // On a narrow screen a wide board fits better on its side.
        if (columns > rows && window.matchMedia('(max-width: 640px)').matches) [columns, rows] = [rows, columns];

        phase = 'ready';
        createCells();
        timer.reset();
        renderAll();
    }

    function createCells() {
        cells = Array.from({ length: columns * rows }, () => {
            const element = document.createElement('button');
            element.type = 'button';
            element.className = 'cell';
            element.tabIndex = -1;
            return { isMine: false, near: 0, isOpen: false, isFlagged: false, element };
        });
        cells[0].element.tabIndex = 0;
        grid.style.setProperty('--columns', columns);
        grid.replaceChildren(...cells.map(cell => cell.element));
        message.textContent = '';
    }

    function getState() {
        if (phase !== 'playing') return null;
        const listOf = key => [...cells.keys()].filter(i => cells[i][key]);
        return {
            level,
            columns,
            rows,
            mines: listOf('isMine'),
            open: listOf('isOpen'),
            flagged: listOf('isFlagged'),
            elapsed: timer.elapsed
        };
    }

    function openGame(saved) {
        ({ level, columns, rows } = saved);
        mineCount = LEVELS[level].mines;
        levelSelect.value = level;
        createCells();
        for (const i of saved.mines) cells[i].isMine = true;
        for (const i of saved.open) cells[i].isOpen = true;
        for (const i of saved.flagged) cells[i].isFlagged = true;
        countNear();
        phase = 'playing';
        timer.reset(saved.elapsed);
        timer.start();
        renderAll();
    }

    function neighbours(index) {
        const row = Math.floor(index / columns);
        const column = index % columns;
        const found = [];
        for (let r = Math.max(0, row - 1); r <= Math.min(rows - 1, row + 1); r++) {
            for (let c = Math.max(0, column - 1); c <= Math.min(columns - 1, column + 1); c++) {
                if (r !== row || c !== column) found.push(r * columns + c);
            }
        }
        return found;
    }

    // Mines are placed after the first click, away from it, so it always opens some space.
    function placeMines(first) {
        const safe = new Set([first, ...neighbours(first)]);
        const places = [...cells.keys()].filter(i => !safe.has(i));
        for (let i = 0; i < mineCount; i++) {
            const j = i + Math.floor(Math.random() * (places.length - i));
            [places[i], places[j]] = [places[j], places[i]];
            cells[places[i]].isMine = true;
        }
        countNear();
    }

    function countNear() {
        cells.forEach((cell, i) => {
            cell.near = neighbours(i).filter(other => cells[other].isMine).length;
        });
    }

    // ---- Playing ----

    const isOver = () => phase === 'won' || phase === 'lost';

    // What a click does: opens a cell, or for an open number, the cells around it.
    function press(index) {
        if (isOver()) return;
        const cell = cells[index];
        if (cell.isOpen) openAround(index);
        else if (isFlagging) toggleFlag(index);
        else if (!cell.isFlagged) openCells([index]);
    }

    function openAround(index) {
        const around = neighbours(index);
        const flags = around.filter(i => cells[i].isFlagged).length;
        if (cells[index].near > 0 && flags === cells[index].near) {
            openCells(around.filter(i => !cells[i].isFlagged && !cells[i].isOpen));
        }
    }

    function openCells(indexes) {
        if (phase === 'ready') {
            placeMines(indexes[0]);
            phase = 'playing';
            timer.start();
        }

        const hit = indexes.filter(i => cells[i].isMine);
        if (hit.length > 0) return lose(hit);

        // An empty cell opens everything around it, which may include more empty cells.
        const waiting = [...indexes];
        while (waiting.length > 0) {
            const index = waiting.pop();
            const cell = cells[index];
            if (cell.isOpen || cell.isFlagged) continue;
            cell.isOpen = true;
            renderCell(index);
            if (cell.near === 0) waiting.push(...neighbours(index));
        }
        if (cells.every(cell => cell.isOpen || cell.isMine)) win();
    }

    function toggleFlag(index) {
        const cell = cells[index];
        if (isOver() || cell.isOpen) return;
        cell.isFlagged = !cell.isFlagged;
        renderCell(index);
        renderCount();
    }

    function win() {
        phase = 'won';
        timer.stop();
        for (const cell of cells) if (cell.isMine) cell.isFlagged = true;
        renderAll();
        document.getElementById('win-time').textContent = JG.timer.format(timer.elapsed);
        JG.records.show(winDialog,
            JG.records.add('minesweeper', { level, won: true, values: { time: timer.elapsed } }));
        winDialog.showModal();
    }

    function lose(hit) {
        phase = 'lost';
        JG.records.add('minesweeper', { level, won: false });
        timer.stop();
        cells.forEach((_, i) => renderCell(i));
        for (const i of hit) cells[i].element.classList.add('hit');
        message.textContent = 'You hit a mine! Start a new game to try again.';
    }

    // ---- Drawing ----

    function renderAll() {
        cells.forEach((_, i) => renderCell(i));
        renderCount();
    }

    function renderCell(index) {
        const { isMine, near, isOpen, isFlagged, element } = cells[index];
        const isShownMine = phase === 'lost' && isMine && !isFlagged;
        const isBadFlag = phase === 'lost' && isFlagged && !isMine;

        let text = '';
        let label = 'closed';
        if (isBadFlag) [text, label] = ['✗', 'wrong flag'];
        else if (isFlagged) [text, label] = ['⚑', 'flag'];
        else if (isShownMine) [text, label] = ['💣', 'mine'];
        else if (isOpen) [text, label] = near > 0 ? [near, `${near} nearby`] : ['', 'empty'];

        element.textContent = text;
        element.classList.toggle('open', isOpen || isShownMine);
        element.classList.toggle('flag', isFlagged && !isBadFlag);
        element.classList.toggle('bad-flag', isBadFlag);
        if (isOpen && near > 0) element.dataset.near = near;
        element.setAttribute('aria-label',
            `Row ${Math.floor(index / columns) + 1}, column ${index % columns + 1}, ${label}`);
    }

    function renderCount() {
        minesLabel.textContent = mineCount - cells.filter(cell => cell.isFlagged).length;
    }

    // ---- Mouse and touch ----

    const indexOf = target => cells.findIndex(cell => cell.element === target.closest('.cell'));

    let pointerType = 'mouse';
    let longPress = null; // { timeout, x, y } while a finger is down
    let ignoreClick = false; // set by a long press, as the browser may also send a click

    function cancelLongPress() {
        clearTimeout(longPress?.timeout);
        longPress = null;
    }

    grid.addEventListener('pointerdown', event => {
        ({ pointerType } = event);
        ignoreClick = false;
        cancelLongPress();
        const index = indexOf(event.target);
        if (index < 0 || pointerType === 'mouse' || !event.isPrimary) return;
        const timeout = setTimeout(() => {
            ignoreClick = true;
            toggleFlag(index);
        }, LONG_PRESS);
        longPress = { timeout, x: event.clientX, y: event.clientY };
    });
    grid.addEventListener('pointermove', event => {
        if (longPress && Math.hypot(event.clientX - longPress.x, event.clientY - longPress.y) > STILL) cancelLongPress();
    });
    window.addEventListener('pointerup', cancelLongPress);
    window.addEventListener('pointercancel', cancelLongPress);

    grid.addEventListener('contextmenu', event => {
        event.preventDefault();
        // On a touchscreen the long press has this covered.
        const index = indexOf(event.target);
        if (index >= 0 && pointerType === 'mouse') toggleFlag(index);
    });

    grid.addEventListener('click', event => {
        const index = indexOf(event.target);
        // Keyboard clicks have a detail of 0 and never follow a long press.
        if (ignoreClick && event.detail !== 0) ignoreClick = false;
        else if (index >= 0) press(index);
    });

    // ---- Keyboard ----

    grid.addEventListener('focusin', event => {
        const index = indexOf(event.target);
        for (const cell of cells) cell.element.tabIndex = -1;
        cells[index].element.tabIndex = 0;
    });

    grid.addEventListener('keydown', event => {
        if (event.ctrlKey || event.metaKey || event.altKey) return;
        const index = indexOf(event.target);
        const target = JG.puzzle.arrowTarget(event.key, index, columns, rows);
        if (event.key.toLowerCase() === 'f') toggleFlag(index);
        else if (target !== null) cells[target].element.focus();
        else return;
        event.preventDefault();
    });

    // ---- Buttons ----

    flagButton.addEventListener('click', () => {
        isFlagging = !isFlagging;
        flagButton.setAttribute('aria-pressed', isFlagging);
        flagButton.textContent = `Flag Mode: ${isFlagging ? 'On' : 'Off'}`;
    });
    JG.onNewGame(document.getElementById('new-game'), () => phase === 'playing', newGame);
    // This can arrive late, so check that a new game hasn't been started already.
    winDialog.addEventListener('close', () => { if (phase === 'won') newGame(); });
    levelSelect.addEventListener('change', () => {
        if (!JG.puzzle.confirmLevel(levelSelect, level, phase === 'playing')) return;
        JG.storage.set('minesweeper.level', levelSelect.value);
        newGame();
    });

    JG.storage.keepGame('minesweeper.game', { open: openGame, newGame, getState });
})();
