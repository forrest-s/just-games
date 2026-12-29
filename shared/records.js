// High scores, best times and wins. The Records page is built from this.
// To keep records for a game, add it to `games`, call start() when a game starts and add() when
// it ends.
//   levels  names for separate sets of records, such as difficulties, by id
//   best    which of `fields` to keep the best of
//   counts  'wins' to count games won, or 'all' to count the games lost as well
//   streak  true to count wins in a row
// The database has its own copy of `fields`, in my_records() in server/migrations, so a new
// field needs adding there too.
JG.records = {
    fields: {
        time: { label: 'Best time', better: Math.min, format: ms => JG.timer.format(ms) },
        moves: { label: 'Fewest moves', better: Math.min },
        cardsLeft: { label: 'Fewest cards left', better: Math.min },
        lowScore: { label: 'Lowest score', better: Math.min },
        score: { label: 'Best score', better: Math.max },
        tile: { label: 'Highest tile', better: Math.max },
        chips: { label: 'Most chips', better: Math.max }
    },

    games: {
        memory: { best: ['time', 'moves'] },
        solitaire: { levels: { 1: 'Draw one', 3: 'Draw three' }, best: ['time', 'moves'], counts: 'all', streak: true },
        freecell: { best: ['time', 'moves'], counts: 'all', streak: true },
        spider: {
            levels: { 1: '1 suit', 2: '2 suits', 4: '4 suits' }, best: ['time', 'moves'], counts: 'all', streak: true
        },
        golf: { best: ['cardsLeft'], counts: 'all' },
        blackjack: { best: ['chips'] },
        'ten-thousand': { counts: 'all', streak: true },
        yacht: { best: ['score'] },
        pig: { counts: 'all', streak: true },
        'shut-the-box': { best: ['lowScore'] },
        'ship-captain-crew': { counts: 'all', streak: true },
        'four-in-a-row': { levels: { easy: 'Easy', medium: 'Medium', hard: 'Hard', online: 'Online' }, counts: 'all', streak: true },
        checkers: { levels: { easy: 'Easy', medium: 'Medium', hard: 'Hard', online: 'Online' }, counts: 'all', streak: true },
        'sea-battle': { levels: { easy: 'Easy', medium: 'Medium', hard: 'Hard', online: 'Online' }, counts: 'all', streak: true },
        sudoku: { levels: { easy: 'Easy', medium: 'Medium', hard: 'Hard' }, best: ['time'], counts: 'wins' },
        minesweeper: {
            levels: { beginner: 'Beginner', intermediate: 'Intermediate', expert: 'Expert' },
            best: ['time'],
            counts: 'all'
        },
        2048: { best: ['score', 'tile'] },
        'five-letters': { levels: { all: 'Random words', daily: 'Daily word' }, counts: 'all', streak: true, averageGuesses: true },
        'word-search': { levels: { easy: 'Easy', medium: 'Medium', hard: 'Hard' }, best: ['time'], counts: 'wins' },
        mahjong: {
            levels: { easy: 'Easy', medium: 'Medium', hard: 'Hard', turtle: 'Turtle' }, best: ['time'], counts: 'wins'
        }
    },

    // The game being played, by game id: { id, isCounted }. Its own ID goes with it to other
    // devices, so that finishing it twice only counts once.
    runs: {},

    // Call this whenever a different game starts, after add() if the last one was given up.
    start(id) {
        this.runs[id] = { id: JG.createId(), isCounted: false };
    },

    // One set of records: { played, won, streak, longestStreak, guesses, best: { [field]: value } }
    get(id, level = 'all') {
        const blank = { played: 0, won: 0, streak: 0, longestStreak: 0, guesses: 0, best: {} };
        return { ...blank, ...JG.storage.get(`records.${id}`)?.[level] };
    },

    // Adds a finished game and returns a note about it for the player.
    //   won      true, false, or null for a draw. Leave it out to only compare `values`.
    //   values   results by field. Ones this game doesn't keep are ignored.
    //   guesses  how many guesses a win took
    add(id, { level = 'all', won, values = {}, guesses = 0 } = {}) {
        const game = this.games[id];
        const run = this.runs[id] ?? { id: JG.createId() };
        const isCounted = Boolean(game.counts) && won !== undefined;
        if (isCounted) {
            if (run.isCounted) return ''; // won again after an undo
            run.isCounted = true;
        }
        const stats = Object.fromEntries((game.best ?? []).filter(name => values[name] !== undefined)
            .map(name => [name, values[name]]));
        if (guesses > 0) stats.guesses = guesses;
        const result = {
            id: run.id, game: id, level: String(level), won: won ?? null, isCounted, stats, finishedAt: new Date().toISOString()
        };
        const note = this.apply(result);
        if (isCounted || Object.keys(stats).length > 0) JG.sync?.addResult(result);
        return note;
    },

    // Adds a result to the records kept in this browser, and returns the note about it.
    apply({ game: id, level, won, isCounted, stats }) {
        const game = this.games[id];
        const record = this.get(id, level);
        const notes = [];

        for (const name of game.best ?? []) {
            const value = stats[name];
            if (value === undefined) continue;
            const { label, better, format = String } = this.fields[name];
            const old = record.best[name];
            if (old === undefined || (value !== old && better(value, old) === value)) {
                record.best[name] = value;
                notes.push(`New record! ${label}: ${format(value)}.`);
            } else {
                notes.push(`${label}: ${format(old)}.`);
            }
        }

        if (isCounted) {
            record.played++;
            if (won) {
                record.won++;
                record.streak++;
                record.guesses += stats.guesses ?? 0;
                record.longestStreak = Math.max(record.longestStreak, record.streak);
                if (game.streak && record.streak > 1) notes.push(`${record.streak} wins in a row!`);
            } else if (won === false) {
                record.streak = 0;
            }
        }

        JG.storage.set(`records.${id}`, { ...JG.storage.get(`records.${id}`), [level]: record });
        return notes.join(' ');
    },

    // Shows the note from add() in a win dialog, above its button.
    show(dialog, note) {
        let element = dialog.querySelector('.record-note');
        if (!element) {
            element = document.createElement('p');
            element.className = 'record-note';
            dialog.querySelector('form, .button').before(element);
        }
        element.textContent = note;
        element.hidden = note === '';
    },

    clear() {
        for (const id of Object.keys(this.games)) JG.storage.set(`records.${id}`, null);
    }
};

// Brings over scores saved before there were records.
(() => {
    const best = JG.storage.get('2048.best');
    if (best) {
        JG.records.add('2048', { values: { score: best } });
        JG.storage.set('2048.best', null);
    }

    const stats = JG.storage.get('five-letters.stats');
    if (stats) {
        // How many guesses those games took wasn't saved, so they are left out of the average.
        const all = { ...stats, longestStreak: stats.streak, guesses: 0, unknownGuesses: stats.won, best: {} };
        JG.storage.set('records.five-letters', { all });
        JG.storage.set('five-letters.stats', null);
    }
})();
