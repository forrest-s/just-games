// Loaded first on every page. Everything shared lives on the single global `JG`.
// These are plain scripts, not modules, so pages also work when opened as files.
window.JG = {
    // Absolute URL of the site root, so links work from any folder depth.
    root: new URL('../', document.currentScript.src).href,

    // Who is signed in to this browser. Signing in or out reloads the page, so the account
    // doesn't change while a page is open.
    account: {
        sessionKey: 'justgames:session',

        // The session, as { token, id, email, name, isExpired }, or null.
        read() {
            try {
                return JSON.parse(localStorage.getItem(this.sessionKey));
            } catch {
                return null;
            }
        },

        // The server no longer accepts this session. Its data stays, ready for signing in again.
        expire(token) {
            const session = this.read();
            if (session?.token !== token) return;
            localStorage.setItem(this.sessionKey, JSON.stringify({ ...session, isExpired: true }));
        },

        // Remembers the latest details from the server, such as a new name.
        update(player) {
            const session = this.read();
            if (session?.id !== player.id) return;
            localStorage.setItem(this.sessionKey, JSON.stringify({ ...session, ...player }));
            window.dispatchEvent(new Event('justgames:account'));
        }
    },

    // All saved data goes through here. Each account's data has its own prefix, so it stays
    // apart from what was saved without signing in.
    storage: {
        prefix: 'justgames:',
        isFrozen: false, // set before a reload that must not save what is on screen
        saveGame: () => {}, // saves the game on this page now, if there is one
        openGame: null, // the id of the game on this page

        get(key, fallback = null) {
            try {
                const value = localStorage.getItem(this.prefix + key);
                return value === null ? fallback : JSON.parse(value);
            } catch {
                return fallback;
            }
        },

        // Pass isPlayed: false for a change the player didn't make, such as a clock running.
        set(key, value, { isPlayed = JG.isInUse } = {}) {
            try {
                if (!this.canSave()) return;
                const text = JSON.stringify(value);
                if (localStorage.getItem(this.prefix + key) === text) return;
                localStorage.setItem(this.prefix + key, text);
                if (isPlayed) JG.sync?.noteChange(key);
            } catch {
                // Storage can be blocked or full; the site still works without it.
            }
        },

        // False once the player has signed in or out in another tab.
        canSave() {
            return !this.isFrozen && this.prefix === this.prefixFor(JG.account.read());
        },

        prefixFor: session => (session ? `justgames:${session.id}:` : 'justgames:'),

        // Opens the game saved under `key` with open(state), or calls newGame() if there is
        // none. From then on, saves whatever getState() returns when the player leaves the
        // page. getState() returns null when there is nothing worth keeping.
        // Returns a function that saves straight away.
        keepGame(key, { open, newGame, getState }) {
            const [id] = key.split('.');
            const runs = JG.records?.runs ?? {};
            const run = this.get(`${id}.run`);
            if (run) runs[id] = run;
            else JG.records?.start(id); // a save from before games had IDs

            const state = this.get(key);
            try {
                if (state === null) newGame?.();
                else open(state);
            } catch {
                newGame?.(); // the save is damaged, or from an older version of the game
            }

            // The clock is left out, since time passing isn't a move.
            const movesIn = latest => JSON.stringify(latest && { ...latest, elapsed: 0 });
            const first = getState();
            let saved = JSON.stringify(first);
            let moves = movesIn(first);

            const save = () => {
                const latest = getState();
                const text = JSON.stringify(latest);
                // An idle tab must not write over a newer save from another one.
                if (text === saved) return;
                const isPlayed = JG.isInUse && movesIn(latest) !== moves;
                saved = text;
                moves = movesIn(latest);
                if (runs[id]) this.set(`${id}.run`, runs[id], { isPlayed });
                this.set(key, latest, { isPlayed });
            };
            this.openGame = id;
            this.saveGame = save;
            window.addEventListener('pagehide', save);
            // Phones may close a page they have hidden without any other warning.
            document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
            return save;
        }
    },

    // Whether the player has clicked or typed since the page opened. Until then, nothing that
    // happens counts as playing.
    isInUse: false,

    // A random ID. crypto.randomUUID() is missing on addresses without https.
    createId() {
        const bytes = crypto.getRandomValues(new Uint8Array(16));
        bytes[6] = (bytes[6] & 0x0f) | 0x40;
        bytes[8] = (bytes[8] & 0x3f) | 0x80;
        const text = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
        return text.replace(/(.{8})(.{4})(.{4})(.{4})(.{12})/, '$1-$2-$3-$4-$5');
    },

    // Makes a button start a new game, asking first if isPlaying() says one would be lost.
    onNewGame(button, isPlaying, newGame) {
        button.addEventListener('click', () => {
            if (!isPlaying() || window.confirm('Start a new game? You will lose the one you are playing.')) newGame();
        });
    }
};

JG.storage.prefix = JG.storage.prefixFor(JG.account.read());
for (const type of ['pointerdown', 'keydown']) {
    window.addEventListener(type, () => { JG.isInUse = true; }, { capture: true });
}

// Keeps a copy of the site for playing offline, and lets it be installed as an app. Only on the
// live site, so that it never gets in the way of trying out changes. See sw.js.
if (location.protocol === 'https:' && navigator.serviceWorker) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register(`${JG.root}sw.js`).catch(() => {}); // the site works without it
    });
}
