// The daily word. The server knows the word, marks each guess and remembers the game, so this
// only shows what it says.
(() => {
    const { LENGTH, GUESSES } = JG.fiveLetters;
    const NEW_WORD = 'A new word has started, so here it is.';
    const find = id => document.getElementById(id);
    const message = find('message');

    let game = null; // the latest from the server: { day, guesses, won, answer }
    let current = ''; // letters typed so far
    let isSending = false;
    let endsAt = Infinity; // when the next word comes, by this page's own clock
    let place = ''; // on today's leaderboard

    const isOver = () => game.won !== null;
    const isTyping = () => game !== null && !isOver() && !isSending;

    const board = JG.createFiveLettersBoard(find('board'), find('keyboard'), {
        onType(letter) { if (isTyping() && current.length < LENGTH) change(current + letter); },
        onErase() { if (isTyping()) change(current.slice(0, -1)); },
        onSubmit: submit
    });

    function change(letters) {
        current = letters;
        message.textContent = '';
        render();
    }

    function render() {
        board.render({ guesses: game.guesses, current });
        const { played, won, streak } = JG.records.get('five-letters', 'daily');
        find('stats').textContent = played > 0 ? `Won ${won} of ${played} daily words. Streak: ${streak}` : '';
        find('finished').hidden = !isOver();
        find('place').textContent = place;
        find('list-hint').hidden = !isOver() || Boolean(JG.account.read()?.isListed);
    }

    function receive(latest) {
        game = latest;
        endsAt = performance.now() + latest.secondsLeft * 1000;
        if (isOver()) {
            message.textContent = game.won
                ? `You got it in ${game.guesses.length}!` : `The word was ${game.answer.toUpperCase()}.`;
        }
        render();
        tick();
    }

    // Lets the records catch up, and finds the player's place.
    async function finish() {
        const { day } = game;
        const [boards] = await Promise.all([JG.backend.getLeaderboards(), JG.sync.sync()]).catch(() => []);
        if (game?.day !== day) return;
        const mine = boards?.today.mine ?? boards?.today.top.find(row => row.isMine);
        if (mine) place = `You are number ${mine.place} on today's leaderboard.`;
        render();
    }

    async function submit() {
        if (!isTyping()) return;
        if (current.length < LENGTH) {
            message.textContent = 'Type five letters first.';
            return;
        }
        if (game.guesses.some(({ word }) => word === current)) {
            message.textContent = 'You already tried that one.';
            return;
        }
        const number = game.guesses.length;
        const guess = current;
        isSending = true;
        const slow = setTimeout(() => { message.textContent = 'Checking…'; }, 600);
        try {
            const latest = await JG.backend.sendDailyGuess({ day: game.day, number, guess });
            const isUsed = latest.guesses[number]?.word === guess;
            current = isUsed || latest.won !== null ? '' : guess;
            message.textContent = isUsed ? '' : 'You have already made a guess on another device.';
            receive(latest);
            if (isOver()) finish();
        } catch (error) {
            console.error(error);
            if (error.status === 409) {
                await load();
            } else if (error.status === 401) {
                showSignIn();
            } else {
                // Sending it again is safe, even if it did arrive.
                message.textContent = "Couldn't send your guess. Press Enter to try again.";
            }
        }
        clearTimeout(slow);
        isSending = false;
    }

    // ---- The next word ----

    function tick() {
        const seconds = Math.max(0, Math.ceil((endsAt - performance.now()) / 1000));
        const parts = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60];
        find('countdown').textContent = parts.map(part => String(part).padStart(2, '0')).join(':');
        if (seconds > 0 || document.hidden || isSending || !game) return;
        endsAt = Infinity; // only ask once
        load();
    }
    setInterval(() => { if (endsAt !== Infinity) tick(); }, 1000);

    // ---- Opening the page ----

    function showSignIn() {
        game = null;
        endsAt = Infinity;
        message.textContent = '';
        for (const id of ['board', 'keyboard', 'finished']) find(id).hidden = true;
        find('sign-in').hidden = false;
    }

    async function load(news = '') {
        try {
            const latest = await JG.backend.getDaily();
            const isNew = latest.day !== game?.day;
            // A guess was accepted while this was on its way, so it's out of date.
            if (!isNew && latest.guesses.length < game.guesses.length) return;
            if (isNew) current = place = '';
            if (isNew && game) news = NEW_WORD;
            find('board').hidden = find('keyboard').hidden = false;
            message.textContent = news;
            receive(latest);
            if (isOver()) finish();
            else if (!news && latest.guesses.length > 0) message.textContent = `You have ${GUESSES - latest.guesses.length} left.`;
        } catch (error) {
            console.error(error);
            if (error.status === 401) showSignIn();
            else message.textContent = "Can't get today's word right now. Refresh the page to try again.";
        }
    }

    // It may have been played on another device since, or be a new day. The countdown can't be
    // relied on for that, as it stops while a phone is asleep.
    document.addEventListener('visibilitychange', () => {
        if (!document.hidden && game && !isSending) load(isOver() ? '' : message.textContent);
    });
    window.addEventListener('justgames:synced', () => { if (game) render(); });

    const session = JG.account.read();
    if (!JG.backend.isAvailable) {
        message.textContent = 'The daily word needs the live site.';
    } else if (!session || session.isExpired) {
        showSignIn();
    } else {
        message.textContent = "Getting today's word…";
        load();
    }
})();
