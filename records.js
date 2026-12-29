// Builds the Records page from what shared/records.js has saved.
(() => {
    const list = document.getElementById('records');
    const empty = document.getElementById('empty');
    const clearButton = document.getElementById('clear');

    // The records worth showing for one level of a game, as [label, value].
    function describe(rules, record) {
        const facts = (rules.best ?? []).filter(name => record.best[name] !== undefined).map(name => {
            const { label, format = value => value.toLocaleString('en-US') } = JG.records.fields[name];
            return [label, format(record.best[name])];
        });
        if (rules.counts && record.played > 0) {
            facts.push(['Won', rules.counts === 'all' ? `${record.won} of ${record.played}` : record.won]);
        }
        if (rules.streak && record.played > 0) {
            facts.push(['Win streak', record.streak], ['Longest streak', record.longestStreak]);
        }
        const counted = record.won - (record.unknownGuesses ?? 0);
        if (rules.averageGuesses && counted > 0) {
            facts.push(['Average guesses', (record.guesses / counted).toFixed(1)]);
        }
        return facts;
    }

    function createCard(game) {
        const rules = JG.records.games[game.id];
        if (!rules) return null;
        const card = document.createElement('section');
        card.className = 'record-card';
        const heading = document.createElement('h2');
        const link = document.createElement('a');
        link.href = JG.gameUrl(game);
        link.textContent = game.name;
        heading.append(link);
        card.append(heading);

        for (const [level, name] of Object.entries(rules.levels ?? { all: '' })) {
            const facts = describe(rules, JG.records.get(game.id, level));
            if (facts.length === 0) continue;
            if (name) {
                const title = document.createElement('h3');
                title.textContent = name;
                card.append(title);
            }
            const details = document.createElement('dl');
            for (const [label, value] of facts) {
                const row = document.createElement('div');
                const term = document.createElement('dt');
                term.textContent = label;
                const description = document.createElement('dd');
                description.textContent = value;
                row.append(term, description);
                details.append(row);
            }
            card.append(details);
        }
        return card.children.length > 1 ? card : null;
    }

    function render() {
        const cards = JG.games.map(createCard).filter(Boolean);
        list.replaceChildren(...cards);
        empty.hidden = cards.length > 0;
        clearButton.hidden = cards.length === 0;
    }

    clearButton.addEventListener('click', async () => {
        const place = JG.account.read() ? ' This clears them on all your devices, and takes your results off the leaderboards.' : '';
        if (!window.confirm(`Clear every record for every game?${place} This can't be undone.`)) return;
        clearButton.disabled = true;
        try {
            await JG.sync.clearRecords();
        } catch (error) {
            console.error(error);
            window.alert("Your records weren't cleared, because your account can't be reached. Please try again.");
        }
        clearButton.disabled = false;
        render();
    });
    window.addEventListener('justgames:synced', render);
    document.getElementById('to-leaderboards').hidden = !JG.backend.isAvailable;
    if (JG.account.read()) document.getElementById('place').textContent = 'Records are saved to your account.';

    // Coming back with the Back button can show an old copy of the page.
    window.addEventListener('pageshow', render);

    render();
})();
