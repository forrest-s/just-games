// The Leaderboards page. The server works out the places, and this only shows them.
(() => {
    const find = id => document.getElementById(id);
    const message = find('message');
    const toggle = find('toggle');

    // What each board shows, as [heading, field].
    const COLUMNS = {
        today: [['Guesses', 'guesses']],
        daily: [['Points', 'points'], ['Solved', 'solved']],
        online: [['Wins', 'wins'], ['Losses', 'losses']]
    };
    const EMPTY = { today: 'Nobody yet today. Be the first!', daily: 'Nobody yet this month.', online: 'Nobody yet this month.' };

    function createRow(type, values) {
        const row = document.createElement('tr');
        row.append(...values.map((value, i) => {
            const cell = document.createElement(type);
            if (type === 'th') cell.scope = 'col';
            if (i === 1) cell.className = 'name';
            cell.textContent = value;
            return cell;
        }));
        return row;
    }

    function createBoard(id, { top, mine }) {
        if (top.length === 0) {
            const empty = document.createElement('p');
            empty.textContent = EMPTY[id];
            return empty;
        }
        const table = document.createElement('table');
        table.createTHead().append(createRow('th', ['Place', 'Name', ...COLUMNS[id].map(([heading]) => heading)]));
        const body = table.createTBody();
        for (const entry of mine ? [...top, mine] : top) {
            const name = entry.isMine ? `${entry.name} (you)` : entry.name;
            const row = createRow('td', [entry.place, name, ...COLUMNS[id].map(([, field]) => entry[field])]);
            row.classList.toggle('mine', entry.isMine);
            row.classList.toggle('further-down', entry === mine);
            body.append(row);
        }
        return table;
    }

    // Offers what the player can do next: sign in, choose a name, or be shown or hidden.
    function showListing() {
        const session = JG.account.read();
        const isSignedIn = Boolean(session) && !session.isExpired;
        const canToggle = isSignedIn && Boolean(session.name);
        find('listing').hidden = false;
        find('to-account').hidden = canToggle;
        toggle.hidden = !canToggle;
        if (canToggle) {
            find('listing-text').textContent = session.isListed
                ? `You appear here as ${session.name}.` : `You aren't shown here. If you turn it on, everyone can see your player name, ${session.name}, with your results.`;
            toggle.textContent = session.isListed ? 'Hide Me' : 'Show Me on Leaderboards';
            toggle.className = session.isListed ? 'button-quiet' : 'button';
        } else {
            find('listing-text').textContent = isSignedIn
                ? 'To appear here, choose a player name first.' : 'To appear here, sign in and choose a player name.';
            find('to-account').textContent = isSignedIn ? 'Choose a Name' : 'Go to Sign In';
        }
    }

    // One board for each game that can be played online.
    let onlineBoards = {};
    const gameSelect = find('game');

    function showOnline() {
        const ids = Object.keys(onlineBoards);
        if (gameSelect.options.length === 0) {
            gameSelect.append(...ids.map(id => new Option(JG.games.find(game => game.id === id).name, id)));
            const saved = JG.storage.get('leaderboards.game');
            if (ids.includes(saved)) gameSelect.value = saved;
        }
        find('online').replaceChildren(createBoard('online', onlineBoards[gameSelect.value]));
        find('invite').href = `games/${gameSelect.value}/online.html`;
    }
    gameSelect.addEventListener('change', () => {
        JG.storage.set('leaderboards.game', gameSelect.value, { isPlayed: false });
        showOnline();
    });

    async function load() {
        try {
            const boards = await JG.backend.getLeaderboards();
            const [year, month] = boards.month.split('-');
            const monthName = new Date(year, month - 1).toLocaleDateString('en-US', { month: 'long' });
            document.querySelectorAll('.month').forEach(element => { element.textContent = monthName; });
            for (const id of ['today', 'daily']) find(id).replaceChildren(createBoard(id, boards[id]));
            onlineBoards = boards.games;
            showOnline();
            find('boards').hidden = false;
            if (message.textContent === 'Loading…') message.textContent = '';
        } catch (error) {
            console.error(error);
            message.textContent = "Can't get the leaderboards right now. Refresh the page to try again.";
        }
    }

    toggle.addEventListener('click', async () => {
        toggle.disabled = true;
        message.textContent = '';
        try {
            JG.account.update(await JG.backend.setListed(!JG.account.read().isListed));
            await load();
        } catch (error) {
            console.error(error);
            message.textContent = error.status === 422
                ? "Your player name isn't allowed on the leaderboards. Please choose another on the Account page."
                : "That wasn't saved. Check your connection and try again.";
        }
        toggle.disabled = false;
        showListing();
    });

    if (!JG.backend.isAvailable) {
        message.textContent = 'Leaderboards need the live site.';
        return;
    }
    message.textContent = 'Loading…';
    showListing();
    window.addEventListener('justgames:account', showListing);
    load();
})();
