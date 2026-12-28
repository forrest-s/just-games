// Loaded first on every page. Everything shared lives on the single global `JG`.
// These are plain scripts, not modules, so pages also work when opened as files.
window.JG = {
    // Absolute URL of the site root, so links work from any folder depth.
    root: new URL('../', document.currentScript.src).href,

    // All saved data goes through here. When accounts arrive, this is the
    // one place that needs to change.
    storage: {
        prefix: 'justgames:',
        get(key, fallback = null) {
            try {
                const value = localStorage.getItem(this.prefix + key);
                return value === null ? fallback : JSON.parse(value);
            } catch {
                return fallback;
            }
        },
        set(key, value) {
            try {
                localStorage.setItem(this.prefix + key, JSON.stringify(value));
            } catch {
                // Storage can be blocked or full; the site still works without it.
            }
        },

        // Opens the game saved under `key` with open(state), or calls newGame() if there is
        // none. From then on, saves whatever getState() returns when the player leaves the
        // page. getState() returns null when there is nothing worth keeping.
        keepGame(key, { open, newGame, getState }) {
            const state = this.get(key);
            try {
                if (state === null) newGame?.();
                else open(state);
            } catch {
                newGame?.(); // the save is damaged, or from an older version of the game
            }

            let saved = JSON.stringify(state);
            const save = () => {
                const latest = getState();
                const text = JSON.stringify(latest);
                // An idle tab must not write over a newer save from another one.
                if (text === saved) return;
                saved = text;
                this.set(key, latest);
            };
            window.addEventListener('pagehide', save);
            // Phones may close a page they have hidden without any other warning.
            document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
        }
    },

    // Makes a button start a new game, asking first if isPlaying() says one would be lost.
    onNewGame(button, isPlaying, newGame) {
        button.addEventListener('click', () => {
            if (!isPlaying() || window.confirm('Start a new game? You will lose the one you are playing.')) newGame();
        });
    }
};
