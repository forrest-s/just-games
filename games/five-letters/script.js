(() => {
    const { LENGTH, GUESSES } = JG.fiveLetters;

    const message = document.getElementById('message');
    const statsLabel = document.getElementById('stats');
    const newButton = document.getElementById('new-game');

    let answer = '';
    let guesses = []; // finished guesses
    let current = ''; // letters typed so far
    let isOver = false;

    const board = JG.createFiveLettersBoard(document.getElementById('board'), document.getElementById('keyboard'), {
        onType: type, onErase: erase, onSubmit: submit
    });

    // ---- Playing ----

    function newGame() {
        if (guesses.length > 0 && !isOver) JG.records.add('five-letters', { won: false }); // giving up
        JG.records.start('five-letters');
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
        const note = JG.records.add('five-letters', { won: isWin, guesses: guesses.length });
        message.textContent = isWin
            ? `You got it in ${guesses.length}! ${note}` : `The word was ${answer.toUpperCase()}.`;
        newButton.focus();
    }

    // ---- Drawing ----

    function render() {
        board.render({ guesses: guesses.map(word => ({ word, marks: JG.fiveLetters.markGuess(word, answer) })), current });
        const { played, won, streak } = JG.records.get('five-letters');
        statsLabel.textContent = played > 0 ? `Won ${won} of ${played}. Streak: ${streak}` : '';
    }

    // ---- Controls ----

    JG.onNewGame(newButton, () => guesses.length > 0 && !isOver, newGame);

    // Only the live site has a word that is the same for everyone.
    document.getElementById('daily-link').hidden = !JG.backend.isAvailable;

    JG.storage.keepGame('five-letters.game', { open: openGame, newGame, getState });
})();
