(() => {
    const SIZE = 4;
    const GOAL = 2048;
    const SLIDE_TIME = 120; // ms, matching the transition in styles.css
    const SWIPE = 24; // px a finger must travel to count as a swipe

    const board = document.getElementById('board');
    const message = document.getElementById('message');
    const scoreLabel = document.getElementById('score');
    const bestLabel = document.getElementById('best');
    const undoButton = document.getElementById('undo');

    // The rows or columns for each direction, as cells listed from the edge tiles slide to.
    const NUMBERS = Array.from({ length: SIZE }, (_, i) => i);
    const rows = NUMBERS.map(row => NUMBERS.map(column => row * SIZE + column));
    const columns = NUMBERS.map(column => NUMBERS.map(row => row * SIZE + column));
    const LINES = {
        left: rows,
        right: rows.map(line => [...line].reverse()),
        up: columns,
        down: columns.map(line => [...line].reverse())
    };

    const KEYS = {
        ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down',
        a: 'left', d: 'right', w: 'up', s: 'down'
    };

    let grid = []; // a tile { value, element } or null for each cell
    let score = 0;
    let save = () => {}; // until the saved game has been opened
    let history = []; // { values, score } before each move

    for (let i = 0; i < SIZE * SIZE; i++) {
        const cell = document.createElement('div');
        cell.className = 'cell';
        board.append(cell);
    }

    // ---- Setup ----

    const values = () => grid.map(tile => tile?.value ?? 0);

    function createTile(cell, value) {
        const element = document.createElement('div');
        element.className = 'tile';
        board.append(element);
        grid[cell] = { value, element };
    }

    function addRandomTile() {
        const empty = [...grid.keys()].filter(i => grid[i] === null);
        const cell = empty[Math.floor(Math.random() * empty.length)];
        createTile(cell, Math.random() < 0.9 ? 2 : 4);
        grid[cell].element.classList.add('new');
    }

    function load(state) {
        for (const tile of board.querySelectorAll('.tile')) tile.remove();
        grid = Array(SIZE * SIZE).fill(null);
        score = state.score;
        state.values.forEach((value, cell) => { if (value) createTile(cell, value); });
        render();
    }

    function newGame() {
        JG.records.start('2048');
        history = [];
        load({ values: [], score: 0 });
        addRandomTile();
        addRandomTile();
        render();
    }

    // ---- Playing ----

    function move(direction) {
        const before = { values: values(), score };
        const next = Array(SIZE * SIZE).fill(null);
        const merged = []; // tiles that slide into another and disappear

        for (const line of LINES[direction]) {
            const tiles = line.map(cell => grid[cell]).filter(Boolean);
            let filled = 0;
            for (let i = 0; i < tiles.length; i++) {
                const tile = tiles[i];
                const cell = line[filled++];
                next[cell] = tile;
                // A tile only merges once in a move.
                if (tiles[i + 1]?.value === tile.value) {
                    i++;
                    merged.push({ tile: tiles[i], into: tile, cell });
                }
            }
        }
        if (next.every((tile, cell) => tile === grid[cell])) return;

        history.push(before);
        grid = next;
        for (const { tile, into, cell } of merged) {
            into.value *= 2;
            score += into.value;
            place(tile, cell);
            setTimeout(() => tile.element.remove(), SLIDE_TIME);
        }
        addRandomTile();
        render();
        for (const { into } of merged) restartAnimation(into.element, 'merged');
        if (Math.max(...before.values) < GOAL && Math.max(...values()) >= GOAL) {
            message.textContent = `You made ${GOAL}! Keep going for a higher score.`;
        }
    }

    function canMove() {
        return grid.includes(null) || Object.values(LINES).flat().some(line =>
            line.some((cell, i) => i > 0 && grid[cell].value === grid[line[i - 1]].value));
    }

    function undo() {
        if (history.length > 0) load(history.pop());
    }

    // ---- Drawing ----

    function place({ element }, cell) {
        element.style.setProperty('--row', Math.floor(cell / SIZE));
        element.style.setProperty('--column', cell % SIZE);
    }

    function restartAnimation(element, name) {
        element.classList.remove('new', name);
        void element.offsetWidth; // makes the browser notice the class was removed
        element.classList.add(name);
    }

    function render() {
        grid.forEach((tile, cell) => {
            if (!tile) return;
            place(tile, cell);
            tile.element.textContent = tile.value;
            tile.element.dataset.value = Math.min(tile.value, GOAL * 2);
            tile.element.dataset.digits = String(tile.value).length;
        });

        // Kept up to date as you play, since a game can go on for days.
        if (score > 0) JG.records.add('2048', { values: { score, tile: Math.max(...values()) } });
        const best = JG.records.get('2048').best.score ?? 0;
        scoreLabel.textContent = score.toLocaleString('en-US');
        bestLabel.textContent = best.toLocaleString('en-US');
        undoButton.disabled = history.length === 0;
        board.setAttribute('aria-label', `Board. ${rows.map((line, i) =>
            `Row ${i + 1}: ${line.map(cell => grid[cell]?.value ?? 'empty').join(', ')}`).join('. ')}`);
        message.textContent = canMove() ? '' : 'No moves left. Undo or start a new game.';

        save(); // straight away, as a game can go on for days
    }

    // ---- Controls ----

    document.addEventListener('keydown', event => {
        if (event.target.closest('.appearance-menu') || event.altKey) return;
        const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
        if (event.ctrlKey || event.metaKey) {
            if (key !== 'z' || event.shiftKey) return;
            undo();
        } else if (KEYS[key]) {
            move(KEYS[key]);
        } else {
            return;
        }
        event.preventDefault();
    });

    let swipe = null; // where a finger or mouse button went down
    board.addEventListener('pointerdown', event => {
        if (event.isPrimary) swipe = { x: event.clientX, y: event.clientY };
    });
    window.addEventListener('pointerup', event => {
        if (!swipe || !event.isPrimary) return;
        const x = event.clientX - swipe.x;
        const y = event.clientY - swipe.y;
        swipe = null;
        if (Math.max(Math.abs(x), Math.abs(y)) < SWIPE) return;
        if (Math.abs(x) > Math.abs(y)) move(x > 0 ? 'right' : 'left');
        else move(y > 0 ? 'down' : 'up');
    });
    window.addEventListener('pointercancel', () => { swipe = null; });

    JG.onNewGame(document.getElementById('new-game'), () => score > 0 && canMove(), newGame);
    undoButton.addEventListener('click', undo);

    save = JG.storage.keepGame('2048.game', {
        open(saved) {
            if (saved.values?.length !== SIZE * SIZE || !saved.values.some(Boolean)) throw new Error('Not a saved game');
            load(saved);
        },
        newGame,
        getState: () => ({ values: values(), score })
    });
})();
