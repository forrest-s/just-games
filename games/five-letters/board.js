// Draws the tiles and keyboard for Five Letters, and listens for typing.
//   onType(letter), onErase(), onSubmit()   what the player pressed
// Returns { render({ guesses, current }) }, where guesses are the finished ones, as
// { word, marks }, and current is what has been typed so far.
JG.createFiveLettersBoard = (board, keyboard, { onType, onErase, onSubmit }) => {
    const { LENGTH, GUESSES } = JG.fiveLetters;
    const KEY_ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
    const MARKS = { right: 'in the right place', close: 'in the word, but elsewhere', no: 'not in the word' };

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
            const key = createKey(letter, letter, () => onType(letter));
            keys.set(letter, key);
            return key;
        }));
        if (i === KEY_ROWS.length - 1) {
            row.prepend(createKey('Enter', 'Enter', onSubmit));
            row.append(createKey('⌫', 'Delete', onErase));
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

    document.addEventListener('keydown', event => {
        if (board.hidden || event.ctrlKey || event.metaKey || event.altKey || event.target.closest('.appearance-menu')) return;
        // Enter still presses other buttons, such as New Word, but not the on-screen keys:
        // the last one clicked keeps the focus, and would be typed again.
        if (event.key === 'Enter') {
            if (event.target.closest('button, a, summary') && !event.target.closest('.key')) return;
            onSubmit();
        } else if (event.key === 'Backspace') {
            onErase();
        } else if (/^[a-z]$/i.test(event.key)) {
            onType(event.key.toLowerCase());
        } else {
            return;
        }
        event.preventDefault();
    });

    return {
        render({ guesses, current }) {
            const known = new Map(); // the best mark each letter has had
            rows.forEach((row, i) => {
                const { word, marks } = guesses[i] ?? { word: i === guesses.length ? current : '', marks: [] };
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
        }
    };
};
