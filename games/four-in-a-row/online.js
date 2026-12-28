// Four in a Row against someone on another device. The server decides what happens, and this
// only shows the latest game it has sent. The page's address ends in the game's code.
(() => {
    const { COLUMNS, ROWS, landing, winningLine } = JG.fourInARow;
    const MOST_SEATS = 10; // games to remember
    const AWAY_AFTER = 3000; // ms before mentioning a lost connection, as most come straight back

    const find = id => document.getElementById(id);
    const message = find('message');
    const title = document.title;
    const seatsKey = 'online.four-in-a-row';

    let connection = null;
    let game = null; // the latest from the server
    let isConnected = false;
    let sending = null; // a move the server hasn't confirmed yet
    let problem = '';
    let news = ''; // about records, once a game ends
    let isAway = false; // whether to say that the other player has lost their connection
    let awayTimer = null;
    let slowTimer = null;

    const board = JG.createFourInARowBoard(find('board'), play);

    // ---- Seats ----

    // This browser's secret for each game it's in, as { [code]: token }, newest last.
    const ownSeats = () => JG.storage.get(seatsKey, {});

    // Someone may start as a guest and sign in halfway through, so those games still work.
    const guestKey = JG.storage.prefixFor(null) + seatsKey;
    const guestSeats = () => JSON.parse(localStorage.getItem(guestKey)) ?? {};
    const seats = () => ({ ...guestSeats(), ...ownSeats() });

    function rememberSeat(code, token) {
        const others = Object.entries(ownSeats()).filter(([other]) => other !== code);
        const latest = [...others, [code, token]].slice(-MOST_SEATS);
        JG.storage.set(seatsKey, Object.fromEntries(latest), { isPlayed: false });
    }

    function forgetSeat(code) {
        const { [code]: _own, ...own } = ownSeats();
        JG.storage.set(seatsKey, own, { isPlayed: false });
        const { [code]: _guest, ...guest } = guestSeats();
        if (_guest) localStorage.setItem(guestKey, JSON.stringify(guest));
    }

    const codeInAddress = () => new URLSearchParams(location.hash.slice(1)).get('game');
    const setCode = code => history.replaceState(null, '', code ? `#game=${code}` : location.pathname);

    // ---- Working out the game ----

    const other = seat => 3 - seat;
    const nameOf = seat => (seat === game.seat ? 'You' : game.names[seat - 1] ?? 'Guest');
    const turn = () => (game.moves.length % 2 === 0 ? game.firstSeat : other(game.firstSeat));
    const isOver = () => game.winner !== null;
    const canPlay = () => game.hasJoined && !isOver() && turn() === game.seat && isConnected && sending === null;

    // The cells after every move, the last one played, and the winning line if there is one.
    function readMoves() {
        const cells = Array(COLUMNS * ROWS).fill(0);
        let last = null;
        game.moves.forEach((column, i) => {
            last = landing(cells, column);
            cells[last] = i % 2 === 0 ? game.firstSeat : other(game.firstSeat);
        });
        return { cells, last, winLine: (last !== null && winningLine(cells, last)) || null };
    }

    // ---- Showing it ----

    function describe(winLine) {
        const friend = nameOf(other(game.seat));
        if (!isConnected) return 'Connection lost. Reconnecting…';
        if (!game.hasJoined) return 'Waiting for your friend to join.';
        const away = isAway ? ` ${friend} isn't connected right now.` : '';
        if (isOver()) {
            let result = "It's a draw.";
            if (game.winner === game.seat) result = winLine ? 'You won!' : `${friend} gave up, so you won!`;
            else if (game.winner !== 0) result = winLine ? `${friend} won.` : 'You gave up.';
            let next = '';
            if (game.rematchBy === game.seat) next = ` Waiting for ${friend} to accept a rematch.`;
            else if (game.rematchBy !== null) next = ` ${friend} wants a rematch.`;
            return `${result}${news}${next}${away}`;
        }
        if (turn() === game.seat) return `${problem || (sending === null ? 'Your turn.' : 'Playing…')}${away}`;
        return `${friend}'s turn.${away}`;
    }

    function render() {
        if (!game) return;
        const { cells, winLine } = readMoves();
        board.render({ cells, winLine, player: canPlay() ? game.seat : 0, nameOf });
        // Set only when it changes, as screen readers may read it out again.
        const text = describe(winLine);
        if (message.textContent !== text) message.textContent = text;

        const isPlaying = game.hasJoined && !isOver();
        document.title = isPlaying && turn() === game.seat ? `Your turn | ${title}` : title;
        for (const seat of [1, 2]) {
            const label = find(`player-${seat}`);
            label.textContent = nameOf(seat);
            label.classList.toggle('is-turn', isPlaying && turn() === seat);
        }
        find('invite').hidden = game.hasJoined;
        find('players').hidden = find('board').hidden = !game.hasJoined;
        find('give-up').hidden = !isPlaying;
        find('give-up').disabled = !isConnected;
        find('rematch').hidden = !isOver();
        find('rematch').disabled = game.rematchBy === game.seat || !isConnected;
        find('rematch').textContent = game.rematchBy === other(game.seat) ? 'Accept Rematch' : 'Rematch';
        find('new-invite').hidden = false;
    }

    function receive(latest) {
        const before = game;
        game = latest;
        const isNewRound = before?.round !== game.round;
        // The connection was lost before the move arrived, so send it again.
        if (sending && game.round === sending.round && game.moves.length === sending.number) {
            if (!sending.isSent) sending.isSent = connection.send(sending.message);
        } else {
            sending = null;
        }
        if (isNewRound) news = '';
        if (isNewRound || before.moves.length !== game.moves.length) problem = '';
        watchFriend();
        render();
        // Only a new disc falls, not the whole board when the page opens.
        if (before && !isNewRound && game.moves.length === before.moves.length + 1) board.drop(readMoves().last);
        if (before && before.winner === null && isOver() && !isNewRound) showRecords();
    }

    function watchFriend() {
        const isHere = !game.hasJoined || game.isHere[other(game.seat) - 1];
        if (isHere) {
            clearTimeout(awayTimer);
            awayTimer = null;
            isAway = false;
        } else {
            awayTimer ??= setTimeout(() => {
                isAway = true;
                render();
            }, AWAY_AFTER);
        }
    }

    // The server has added this game to the account's records, so fetch them.
    async function showRecords() {
        const { round } = game;
        if (!JG.account.read() || !await JG.sync.sync() || game.round !== round) return;
        const { streak } = JG.records.get('four-in-a-row', 'online');
        if (game.winner === game.seat && streak > 1) {
            news = ` ${streak} wins in a row!`;
            render();
        }
    }

    // ---- Playing ----

    function play(column) {
        if (!canPlay()) return;
        if (readMoves().cells[column] !== 0) return; // full
        const { round, moves } = game;
        const request = { type: 'move', round, number: moves.length, column };
        problem = '';
        sending = { round, number: moves.length, message: request, isSent: connection.send(request) };
        // Normally too quick to be worth showing.
        clearTimeout(slowTimer);
        slowTimer = setTimeout(render, 400);
    }

    function connect(token) {
        message.textContent = 'Connecting…';
        connection = JG.openOnlineGame(token, {
            onGame: receive,
            onProblem(text) {
                problem = `${text}. `;
                sending = null;
                render();
            },
            onChange(isOpen) {
                isConnected = isOpen;
                if (sending && !isOpen) sending.isSent = false;
                if (game) render();
                else if (!isOpen) message.textContent = "Can't reach the server. Trying again…";
            },
            onGone() {
                game = null;
                forgetSeat(codeInAddress());
                showStart("That game isn't there any more. Games are deleted a week after the last move.");
            }
        });
    }

    // ---- Buttons ----

    // Runs something that needs the server, and says so if it can't be reached.
    async function attempt(button, action) {
        button.disabled = true;
        message.textContent = '';
        try {
            await action();
        } catch (error) {
            console.error(error);
            message.textContent = error.status === 429
                ? "You've done that a lot in a short time. Please try again later."
                : "Can't reach the server right now. Please try again.";
        }
        button.disabled = false;
    }

    find('create').addEventListener('click', () => attempt(find('create'), async () => {
        const { code, token } = await JG.backend.createGame();
        rememberSeat(code, token);
        setCode(code);
        open();
    }));

    find('join-game').addEventListener('click', () => attempt(find('join-game'), async () => {
        const code = codeInAddress();
        try {
            const { token } = await JG.backend.joinGame(code);
            rememberSeat(code, token);
            open();
        } catch (error) {
            if (error.status === 409) showStart('Someone else has already joined that game.');
            else if (error.status === 410) showStart("That game isn't there any more.");
            else throw error;
        }
    }));

    find('give-up').addEventListener('click', () => {
        if (!window.confirm('Give up? This counts as a loss.')) return;
        connection.send({ type: 'give-up', round: game.round });
    });
    find('rematch').addEventListener('click', () => connection.send({ type: 'rematch', round: game.round }));

    // The old game stays there, and its own link still works.
    find('new-invite').addEventListener('click', () => {
        if (game.hasJoined && !isOver() && !window.confirm('Leave this game and invite someone else?')) return;
        setCode('');
        sessionStorage.setItem('justgames:new-invite', '1');
        location.reload();
    });

    find('link').addEventListener('focus', event => event.target.select());
    find('copy').addEventListener('click', async () => {
        const button = find('copy');
        try {
            await navigator.clipboard.writeText(find('link').value);
            button.textContent = 'Copied';
            setTimeout(() => { button.textContent = 'Copy Link'; }, 2000);
        } catch {
            find('link').focus(); // selects it, ready to copy by hand
        }
    });
    find('share').hidden = !navigator.share;
    find('share').addEventListener('click', () => {
        navigator.share({ title: 'Four in a Row', text: 'Play me at Four in a Row', url: find('link').value })
            .catch(() => {}); // closing the share menu counts as an error
    });

    // ---- Opening the page ----

    function showStart(text = '') {
        setCode('');
        find('join').hidden = true;
        for (const id of ['invite', 'players', 'board', 'give-up', 'rematch', 'new-invite']) find(id).hidden = true;
        find('start').hidden = false;
        message.textContent = text;
    }

    async function showInvite(code) {
        message.textContent = 'Opening the invite…';
        try {
            const { host, isFull } = await JG.backend.findInvite(code);
            if (isFull) return showStart('That game already has two players. If you were one of them, open it in the browser you played in.');
            find('host').textContent = host ?? 'A friend';
            find('join').hidden = false;
            message.textContent = '';
        } catch (error) {
            console.error(error);
            if (error.status === 410 || error.status === 400) showStart("That game isn't there any more.");
            else message.textContent = "Can't reach the server right now. Refresh the page to try again.";
        }
    }

    function showOwnName() {
        const session = JG.account.read();
        const name = session?.isExpired ? null : session?.name;
        document.querySelectorAll('.own-name').forEach(element => { element.textContent = name ?? 'Guest'; });
        document.querySelectorAll('.name-hint').forEach(element => { element.hidden = Boolean(name); });
    }

    function open() {
        const code = codeInAddress();
        find('start').hidden = find('join').hidden = true;
        const token = seats()[code];
        if (token) {
            find('link').value = location.href;
            connect(token);
        } else if (code) {
            showInvite(code);
        } else {
            showStart();
        }
    }

    if (!JG.backend.isAvailable) {
        message.textContent = 'Online games need the live site.';
        return;
    }
    // Without a link, go back to the latest game, unless a new one was asked for.
    const wantsNew = sessionStorage.getItem('justgames:new-invite');
    sessionStorage.removeItem('justgames:new-invite');
    const [latest] = Object.keys(seats()).slice(-1);
    if (!codeInAddress() && latest && !wantsNew) setCode(latest);
    showOwnName();
    window.addEventListener('justgames:account', showOwnName);
    window.addEventListener('hashchange', () => location.reload()); // another invite, opened in this tab
    open();
})();
