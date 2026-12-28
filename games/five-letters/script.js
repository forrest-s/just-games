(() => {
    const LENGTH = 5;
    const GUESSES = 6;
    const KEY_ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
    const MARKS = { right: 'in the right place', close: 'in the word, but elsewhere', no: 'not in the word' };

    const board = document.getElementById('board');
    const keyboard = document.getElementById('keyboard');
    const message = document.getElementById('message');
    const statsLabel = document.getElementById('stats');
    const newButton = document.getElementById('new-game');

    let answer = '';
    let guesses = []; // finished guesses
    let current = ''; // letters typed so far
    let isOver = false;

    const rows = Array.from({ length: GUESSES }, () => {
        const row = document.createElement('div');
        row.className = 'row';
        row.setAttribute('role', 'img');
        row.append(...Array.from({ length: LENGTH }, () => {
            const tile = document.createElement('span');
            tile.className = 'letter';
            return tile;
        }));
        board.append(row);
        return row;
    });

    const keys = new Map(); // letter to its button
    KEY_ROWS.forEach((letters, i) => {
        const row = document.createElement('div');
        row.className = 'key-row';
        row.append(...[...letters].map(letter => {
            const key = createKey(letter, letter, () => type(letter));
            keys.set(letter, key);
            return key;
        }));
        if (i === KEY_ROWS.length - 1) {
            row.prepend(createKey('Enter', 'Enter', submit));
            row.append(createKey('⌫', 'Delete', erase));
        }
        keyboard.append(row);
    });

    function createKey(text, label, action) {
        const key = document.createElement('button');
        key.type = 'button';
        key.className = text.length > 1 || label === 'Delete' ? 'key wide' : 'key';
        key.textContent = text;
        key.setAttribute('aria-label', label);
        key.addEventListener('click', action);
        return key;
    }

    // ---- Playing ----

    function newGame() {
        const words = JG.fiveLetterWords.filter(word => word !== answer);
        answer = words[Math.floor(Math.random() * words.length)];
        guesses = [];
        current = '';
        isOver = false;
        message.textContent = '';
        render();
    }

    const getState = () => (isOver ? null : { answer, guesses, current });

    function openGame(saved) {
        ({ answer, guesses, current } = saved);
        render();
    }

    // Marks each letter of a guess 'right', 'close' or 'no'.
    function markGuess(guess) {
        const marks = Array(LENGTH).fill('no');
        const left = [...answer]; // letters of the answer not yet matched
        for (let i = 0; i < LENGTH; i++) {
            if (guess[i] === answer[i]) {
                marks[i] = 'right';
                left[i] = null;
            }
        }
        for (let i = 0; i < LENGTH; i++) {
            const match = left.indexOf(guess[i]);
            if (marks[i] === 'no' && match >= 0) {
                marks[i] = 'close';
                left[match] = null;
            }
        }
        return marks;
    }

    function type(letter) {
        if (isOver || current.length === LENGTH) return;
        current += letter;
        message.textContent = '';
        render();
    }

    function erase() {
        current = current.slice(0, -1);
        message.textContent = '';
        render();
    }

    function submit() {
        if (isOver) return;
        if (current.length < LENGTH) {
            message.textContent = 'Type five letters first.';
            return;
        }
        if (guesses.includes(current)) {
            message.textContent = 'You already tried that one.';
            return;
        }
        guesses.push(current);
        const isRight = current === answer;
        current = '';
        if (isRight || guesses.length === GUESSES) finish(isRight);
        render();
    }

    function finish(isWin) {
        isOver = true;
        const stats = readStats();
        stats.played++;
        if (isWin) stats.won++;
        stats.streak = isWin ? stats.streak + 1 : 0;
        JG.storage.set('five-letters.stats', stats);
        message.textContent = isWin
            ? `You got it in ${guesses.length}!` : `The word was ${answer.toUpperCase()}.`;
        newButton.focus();
    }

    const readStats = () => ({ played: 0, won: 0, streak: 0, ...JG.storage.get('five-letters.stats') });

    // ---- Drawing ----

    function render() {
        const known = new Map(); // the best mark each letter has had
        rows.forEach((row, i) => {
            const word = guesses[i] ?? (i === guesses.length ? current : '');
            const marks = guesses[i] ? markGuess(word) : [];
            [...row.children].forEach((tile, j) => {
                tile.textContent = word[j] ?? '';
                tile.dataset.mark = marks[j] ?? '';
                tile.classList.toggle('typed', !guesses[i] && Boolean(word[j]));
            });
            row.setAttribute('aria-label', `Guess ${i + 1}: ${[...word].map((letter, j) =>
                (marks[j] ? `${letter} ${MARKS[marks[j]]}` : letter)).join(', ') || 'empty'}`);
            marks.forEach((mark, j) => {
                const order = ['no', 'close', 'right'];
                if (order.indexOf(mark) > order.indexOf(known.get(word[j]))) known.set(word[j], mark);
            });
        });

        for (const [letter, key] of keys) {
            const mark = known.get(letter);
            key.dataset.mark = mark ?? '';
            key.setAttribute('aria-label', mark ? `${letter}, ${MARKS[mark]}` : letter);
        }

        const { played, won, streak } = readStats();
        statsLabel.textContent = played > 0 ? `Won ${won} of ${played}. Streak: ${streak}` : '';
    }

    // ---- Controls ----

    JG.onNewGame(newButton, () => guesses.length > 0 && !isOver, newGame);

    document.addEventListener('keydown', event => {
        if (event.ctrlKey || event.metaKey || event.altKey || event.target.closest('.appearance-menu')) return;
        // Enter still presses other buttons, such as New Word, but not the on-screen keys:
        // the last one clicked keeps the focus, and would be typed again.
        if (event.key === 'Enter') {
            if (event.target.closest('button, a, summary') && !event.target.closest('.key')) return;
            submit();
        } else if (event.key === 'Backspace') {
            erase();
        } else if (/^[a-z]$/i.test(event.key)) {
            type(event.key.toLowerCase());
        } else {
            return;
        }
        event.preventDefault();
    });

    JG.storage.keepGame('five-letters.game', { open: openGame, newGame, getState });
})();
