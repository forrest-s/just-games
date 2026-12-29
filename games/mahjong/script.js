(() => {
    const { LAYOUTS, PLAIN, isMatch, isFree, findMatches, deal, reshuffle } = JG.mahjong;

    const board = document.getElementById('board');
    const message = document.getElementById('message');
    const levelSelect = document.getElementById('level');
    const undoButton = document.getElementById('undo');
    const hintButton = document.getElementById('hint');
    const shuffleButton = document.getElementById('shuffle');
    const winDialog = document.getElementById('win-dialog');
    const timer = JG.timer.create(document.getElementById('time'));

    let game = null; // { level, faces, taken, hasHelp }, where `taken` lists the pairs of places cleared
    let left = []; // whether each place still has its tile
    let tiles = [];
    let picked = null; // the place of the first tile of a pair
    let hinted = [];
    let current = 0; // the place the keyboard is on

    const isDone = () => game.taken.length * 2 === game.faces.length;
    const isStarted = () => game.taken.length > 0 || game.hasHelp;

    // ---- Starting and saving ----

    function newGame() {
        const level = levelSelect.value;
        JG.records.start('mahjong');
        open({ level, faces: deal(level), taken: [], hasHelp: false }, 0);
    }

    function open(opened, elapsed) {
        game = opened;
        levelSelect.value = game.level;
        picked = null;
        hinted = [];
        message.textContent = '';

        const layout = LAYOUTS[game.level];
        const most = side => Math.max(...layout.map(place => place[side]));
        board.style.setProperty('--columns', most('x') / 2 + 1);
        board.style.setProperty('--rows', most('y') / 2 + 1);
        board.style.setProperty('--layers', most('z'));
        tiles = layout.map(({ x, y, z }, i) => {
            const tile = document.createElement('button');
            tile.type = 'button';
            tile.className = 'tile';
            tile.style.cssText = `--x: ${x / 2}; --y: ${y / 2}; --z: ${z}; z-index: ${z * 1000 + y * 30 + x}`;
            tile.addEventListener('click', () => pick(i));
            return tile;
        });
        board.replaceChildren(...tiles);
        drawFaces();
        timer.reset(elapsed);
        timer.start();
        render();
        current = left.findIndex((_, i) => isFree(game.level, left, i));
        render();
    }

    const getState = () => (isDone() ? null : { ...game, elapsed: timer.elapsed });

    function openSaved({ elapsed, ...saved }) {
        const layout = LAYOUTS[saved.level];
        const isFace = face => PLAIN.includes(face) || /^[fs][1-4]$/.test(face);
        const isUsable = layout && saved.faces.length === layout.length && saved.faces.every(isFace) && Array.isArray(saved.taken);
        if (!isUsable) throw new Error('Not a saved game');
        open(saved, elapsed || 0);
    }

    // ---- Playing ----

    function pick(i) {
        if (isDone() || !left[i]) return;
        current = i;
        hinted = [];
        if (!isFree(game.level, left, i)) {
            message.textContent = 'That tile is blocked. Its left or right side has to be open, with nothing on top.';
        } else if (picked === i) {
            picked = null;
            message.textContent = '';
        } else if (picked !== null && isMatch(game.faces[picked], game.faces[i])) {
            take(picked, i);
            return;
        } else {
            picked = i;
            message.textContent = '';
        }
        render();
    }

    function take(a, b) {
        for (const i of [a, b]) fly(tiles[i]);
        game.taken.push([a, b]);
        picked = null;
        message.textContent = '';
        const hadFocus = board.contains(document.activeElement);
        render();
        if (!isDone()) {
            current = nearest(b) ?? current;
            render();
            // Only for keyboards, as focusing a tile after a tap would draw a ring around it.
            if (hadFocus) tiles[current].focus({ preventScroll: true, focusVisible: false });
        }
        save();
        if (isDone()) finish();
    }

    // Shows a copy of the tile fading away, since the tile itself goes at once.
    function fly(tile) {
        if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        const copy = tile.cloneNode(true);
        copy.className = 'tile leaving';
        copy.tabIndex = -1;
        copy.setAttribute('aria-hidden', 'true');
        board.append(copy);
        copy.animate([{ opacity: 1 }, { opacity: 0, scale: 1.25 }], { duration: 220, easing: 'ease-out' })
            .finished.finally(() => copy.remove());
    }

    function finish() {
        timer.stop();
        document.getElementById('win-time').textContent = JG.timer.format(timer.elapsed);
        // Hints and shuffles would make a best time too easy.
        const values = game.hasHelp ? {} : { time: timer.elapsed };
        const note = JG.records.add('mahjong', { level: game.level, won: true, values });
        JG.records.show(winDialog, game.hasHelp ? 'Times with a hint or shuffle don\'t count as records.' : note);
        winDialog.showModal();
    }

    function undo() {
        if (game.taken.length === 0 || isDone()) return;
        [current] = game.taken.pop();
        picked = null;
        hinted = [];
        message.textContent = '';
        render();
        save();
    }

    function hint() {
        const matches = findMatches(game.level, game.faces, left);
        if (matches.length === 0) return;
        game.hasHelp = true;
        picked = null;
        hinted = matches[Math.floor(Math.random() * matches.length)];
        message.textContent = `The two marked tiles match: ${JG.mahjongFace(game.faces[hinted[0]]).name}.`;
        render();
        save();
    }

    function shuffle() {
        const faces = reshuffle(game.level, game.faces, left);
        if (!faces) {
            message.textContent = 'Shuffling can\'t help here, because of how the last tiles are stacked. Undo a few pairs first.';
            return;
        }
        Object.assign(game, { faces, hasHelp: true });
        picked = null;
        hinted = [];
        message.textContent = 'Shuffled. There is a way to clear every tile from here.';
        drawFaces();
        render();
        save();
    }

    // ---- Drawing ----

    function drawFaces() {
        tiles.forEach((tile, i) => { tile.innerHTML = JG.mahjongFace(game.faces[i]).svg; });
    }

    function render() {
        left = game.faces.map(() => true);
        for (const i of game.taken.flat()) left[i] = false;
        tiles.forEach((tile, i) => {
            const isOpen = isFree(game.level, left, i);
            tile.hidden = !left[i];
            tile.classList.toggle('blocked', !isOpen);
            tile.classList.toggle('picked', i === picked);
            tile.classList.toggle('hinted', hinted.includes(i));
            tile.tabIndex = i === current ? 0 : -1;
            const notes = [!isOpen && 'blocked', i === picked && 'picked', hinted.includes(i) && 'marked'];
            tile.setAttribute('aria-label', [JG.mahjongFace(game.faces[i]).name, ...notes.filter(Boolean)].join(', '));
        });
        const count = left.filter(Boolean).length;
        const matches = findMatches(game.level, game.faces, left).length;
        document.getElementById('left').textContent = count;
        document.getElementById('matches').textContent = matches;
        undoButton.disabled = game.taken.length === 0 || isDone();
        hintButton.disabled = matches === 0;
        shuffleButton.disabled = isDone();
        if (matches === 0 && !isDone() && !message.textContent) message.textContent = 'No matches left. Undo or shuffle to carry on.';
    }

    // ---- Keyboard ----

    // The closest free tile to a place, only looking in one direction if there is one.
    function nearest(from, [right, down] = [0, 0]) {
        const layout = LAYOUTS[game.level];
        let best = null;
        let shortest = Infinity;
        layout.forEach(({ x, y }, i) => {
            if (i === from || !isFree(game.level, left, i)) return;
            const across = x - layout[from].x;
            const along = y - layout[from].y;
            const forward = across * right + along * down;
            if ((right || down) && forward <= 0) return;
            const sideways = right ? Math.abs(along) : Math.abs(across);
            const distance = right || down ? forward + sideways * 2 : Math.hypot(across, along);
            if (distance < shortest) [best, shortest] = [i, distance];
        });
        return best;
    }

    board.addEventListener('keydown', event => {
        if (event.key === 'Escape' && picked !== null) return pick(picked);
        const direction = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[event.key];
        if (!direction) return;
        event.preventDefault();
        current = nearest(current, direction) ?? current;
        render();
        tiles[current].focus();
    });

    // ---- Buttons ----

    JG.onNewGame(document.getElementById('new-game'), () => isStarted() && !isDone(), newGame);
    undoButton.addEventListener('click', undo);
    hintButton.addEventListener('click', hint);
    shuffleButton.addEventListener('click', shuffle);
    // This can arrive late, so check that a new game hasn't been started already.
    winDialog.addEventListener('close', () => { if (isDone()) newGame(); });
    levelSelect.addEventListener('change', () => {
        if (JG.puzzle.confirmLevel(levelSelect, game.level, isStarted() && !isDone())) newGame();
    });

    const save = JG.storage.keepGame('mahjong.game', { open: openSaved, newGame, getState });
})();
