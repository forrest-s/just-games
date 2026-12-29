// The page for playing a board game against someone on another device: inviting, joining,
// waiting, giving up and rematches. The server decides what happens, and this only shows the
// latest game it has sent. The page's address ends in the game's code.
//
// The page needs an element with the ID `online` for the controls, and one or more with the
// class `online-board` for the game. Options:
//   id       the game's id, as in shared/games.js
//   marker   marker(seat) returns an element showing which pieces are whose, or null
//   render   render(game, { canPlay, nameOf }) draws the game
//   moved    moved(game) runs after one new move has been drawn, to animate it
//   say      say(game, { nameOf, isMine }) returns the message during play, if it's more than
//            whose turn it is
//   setting  for games where both players set something up first: what to ask them to do
// Returns { play(move), setUp(setup) }.
JG.openOnlinePage = ({ id, marker, render: draw, moved = () => {}, say, setting }) => {
    const MOST_SEATS = 10; // games to remember
    const AWAY_AFTER = 3000; // ms before mentioning a lost connection, as most come straight back

    const find = id => document.getElementById(id);
    const { name } = JG.games.find(game => game.id === id);
    createControls();
    const boards = document.querySelectorAll('.online-board');
    const message = find('message');
    const title = document.title;
    const seatsKey = `online.${id}`;

    let connection = null;
    let game = null; // the latest from the server
    let isConnected = false;
    let sending = null; // a move the server hasn't confirmed yet
    let problem = '';
    let news = ''; // about records, once a game ends
    let isAway = false; // whether to say that the other player has lost their connection
    let awayTimer = null;
    let slowTimer = null;

    function createControls() {
        const appearAs = `<p class="online-note">You will appear as <strong class="own-name"></strong>.<span class="name-hint"> To use a name, sign in and choose one on the <a href="${JG.root}account.html">Account page</a>.</span></p>`;
        find('online').innerHTML = `
            <div class="toolbar">
                <button type="button" id="rematch" class="button" hidden>Rematch</button>
                <button type="button" id="give-up" class="button-quiet" hidden>Give Up</button>
                <button type="button" id="new-invite" class="button-quiet" hidden>New Invite</button>
                <a href="index.html" class="button-quiet">Play the Computer</a>
                <a href="${JG.root}leaderboards.html" class="button-quiet">Leaderboards</a>
            </div>
            <p id="message" class="message" role="status"></p>

            <section id="start" class="online-card" hidden>
                <p>Play a friend on another device. You make a game and send them a link. Neither of you needs an account.</p>
                <button type="button" id="create" class="button">Create Game</button>
                ${appearAs}
            </section>

            <section id="join" class="online-card" hidden>
                <p><strong id="host"></strong> invited you to a game.</p>
                <button type="button" id="join-game" class="button">Join Game</button>
                ${appearAs}
            </section>

            <section id="invite" class="online-card" hidden>
                <label for="link">Send this link to your friend</label>
                <input type="text" id="link" class="text-field" readonly>
                <div class="online-buttons">
                    <button type="button" id="copy" class="button">Copy Link</button>
                    <button type="button" id="share" class="button-quiet" hidden>Share</button>
                </div>
                <p class="online-note">The first person to open it and press Join plays you. You can close this page and come back.</p>
            </section>

            <div id="players" class="online-players" hidden></div>`;

        find('players').append(...[1, 2].map(seat => {
            const player = document.createElement('p');
            const label = document.createElement('span');
            label.id = `player-${seat}`;
            player.append(...[marker?.(seat), label].filter(Boolean));
            return player;
        }));
    }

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
    const isSettingUp = () => Boolean(game.ready?.includes(false)) && !isOver();
    const canPlay = () => game.hasJoined && !isOver() && !isSettingUp() && turn() === game.seat && isConnected && sending === null;

    // ---- Showing it ----

    function describe() {
        const friend = nameOf(other(game.seat));
        if (!isConnected) return 'Connection lost. Reconnecting…';
        if (!game.hasJoined) return 'Waiting for your friend to join.';
        const away = isAway ? ` ${friend} isn't connected right now.` : '';
        if (isOver()) {
            let result = "It's a draw.";
            if (game.winner === game.seat) result = game.gaveUp ? `${friend} gave up, so you won!` : 'You won!';
            else if (game.winner !== 0) result = game.gaveUp ? 'You gave up.' : `${friend} won.`;
            let next = '';
            if (game.rematchBy === game.seat) next = ` Waiting for ${friend} to accept a rematch.`;
            else if (game.rematchBy !== null) next = ` ${friend} wants a rematch.`;
            return `${result}${news}${next}${away}`;
        }
        if (isSettingUp()) return `${problem}${game.ready[game.seat - 1] ? `Waiting for ${friend} to be ready.` : setting}${away}`;
        const isMine = turn() === game.seat;
        if (isMine && sending !== null) return `Playing…${away}`;
        const text = say?.(game, { nameOf, isMine }) ?? (isMine ? 'Your turn.' : `${friend}'s turn.`);
        return `${problem}${text}${away}`;
    }

    function render() {
        if (!game) return;
        draw(game, { canPlay: canPlay(), nameOf });
        // Set only when it changes, as screen readers may read it out again.
        const text = describe();
        if (message.textContent !== text) message.textContent = text;

        const isPlaying = game.hasJoined && !isOver();
        document.title = isPlaying && !isSettingUp() && turn() === game.seat ? `Your turn | ${title}` : title;
        for (const seat of [1, 2]) {
            const label = find(`player-${seat}`);
            label.textContent = nameOf(seat);
            label.classList.toggle('is-turn', isPlaying && !isSettingUp() && turn() === seat);
        }
        find('invite').hidden = game.hasJoined;
        find('players').hidden = !game.hasJoined;
        boards.forEach(board => { board.hidden = !game.hasJoined; });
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
        // Only for a new move, not the whole game when the page opens.
        if (before && !isNewRound && game.moves.length === before.moves.length + 1) moved(game);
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
        const { streak } = JG.records.get(id, 'online');
        if (game.winner === game.seat && streak > 1) {
            news = ` ${streak} wins in a row!`;
            render();
        }
    }

    // ---- Playing ----

    function play(move) {
        if (!game || !canPlay()) return;
        const { round, moves } = game;
        const request = { type: 'move', round, number: moves.length, move };
        problem = '';
        sending = { round, number: moves.length, message: request, isSent: connection.send(request) };
        // Normally too quick to be worth showing.
        clearTimeout(slowTimer);
        slowTimer = setTimeout(render, 400);
    }

    // Only the first one the server gets counts, so this can be sent again.
    function setUp(setup) {
        problem = '';
        if (game && isSettingUp()) connection.send({ type: 'setup', round: game.round, setup });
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
        const { code, token } = await JG.backend.createGame(id);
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
        navigator.share({ title: name, text: `Play me at ${name}`, url: find('link').value })
            .catch(() => {}); // closing the share menu counts as an error
    });

    // ---- Opening the page ----

    function showStart(text = '') {
        setCode('');
        find('join').hidden = true;
        for (const part of ['invite', 'players', 'give-up', 'rematch', 'new-invite']) find(part).hidden = true;
        boards.forEach(board => { board.hidden = true; });
        find('start').hidden = false;
        message.textContent = text;
    }

    async function showInvite(code) {
        message.textContent = 'Opening the invite…';
        try {
            const { game: kind, host, isFull } = await JG.backend.findInvite(code);
            if (kind !== id) return location.replace(`../${kind}/online.html${location.hash}`); // the link was changed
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
        return { play, setUp };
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
    return { play, setUp };
};
