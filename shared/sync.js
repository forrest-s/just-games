// Keeps a signed-in player's records, games and settings the same on all their devices.
//
// Games never wait for this. They save in the browser, and changes are sent from there when the
// server can be reached:
//   results   finished games wait in a list until the server confirms them. The server works
//             out the records, which then replace the ones here.
//   saves     everything a game has saved travels together, as does the player's appearance.
//             The copy played most recently wins, except that a game being played asks first.
JG.sync = (() => {
    const EVERY = 30 * 1000; // ms between checks for something to send
    const RETRY = 2 * 60 * 1000; // ms to wait after the server couldn't be reached
    const MOST_RESULTS = 500; // that the server takes at once
    const UNSYNCED = ['records', 'sync', 'online', 'leaderboards']; // these stay in this browser

    const { storage } = JG;
    const session = JG.account.read();
    const openedAt = Date.now();
    let running = null; // the sync under way
    let failedAt = -Infinity;

    const isOn = () => session !== null && JG.backend.isAvailable && storage.canSave() && !JG.account.read()?.isExpired;

    // ---- What this browser has saved ----

    // Bookkeeping, which never counts as playing.
    const get = (key, fallback) => storage.get(`sync.${key}`, fallback);
    const set = (key, value) => storage.set(`sync.${key}`, value, { isPlayed: false });

    // Every key saved under a prefix, without it. An account's keys look like
    // 'justgames:<account id>:freecell.game', and a guest's are the same without the ID.
    function keysUnder(prefix) {
        return Object.keys(localStorage).filter(key => key.startsWith(prefix)).map(key => key.slice(prefix.length))
            .filter(key => !key.includes(':') && key.includes('.'));
    }

    const groupOf = key => key.split('.')[0]; // 'freecell' for 'freecell.game'

    // Everything one game has saved, as { [key]: value }.
    function read(group, prefix = storage.prefix) {
        return Object.fromEntries(keysUnder(prefix).filter(key => groupOf(key) === group)
            .map(key => [key, JSON.parse(localStorage.getItem(prefix + key))]));
    }

    function write(group, data) {
        for (const key of Object.keys(read(group))) if (!(key in data)) localStorage.removeItem(storage.prefix + key);
        for (const [key, value] of Object.entries(data)) {
            if (groupOf(key) === group) storage.set(key, value, { isPlayed: false });
        }
    }

    // When each game was last played here, for those the server hasn't had yet.
    const changes = () => get('changes', {});

    function noteChange(key) {
        const group = groupOf(key);
        if (session && !UNSYNCED.includes(group)) set('changes', { ...changes(), [group]: Date.now() });
    }

    // Forgets a change once it's dealt with, unless there has been another one since.
    function forgetChange(group, at) {
        const { [group]: latest, ...others } = changes();
        if (latest === at) set('changes', others);
    }

    const isWaiting = () => get('results', []).length > 0 || get('import') !== null || Object.keys(changes()).length > 0;

    // Shows what is saved, without first saving what's on screen.
    function reload() {
        storage.isFrozen = true;
        location.reload();
    }

    // ---- Records ----

    function addResult(result) {
        if (!session) return;
        // 2048 and Blackjack send their best as they are played. Undoing a move can lower the
        // score again, so keep the higher of each number.
        const waiting = get('results', []);
        const stats = { ...result.stats };
        for (const [name, value] of Object.entries(waiting.find(({ id }) => id === result.id)?.stats ?? {})) {
            stats[name] = Math.max(value, stats[name] ?? value);
        }
        set('results', [...waiting.filter(({ id }) => id !== result.id), { ...result, stats }]);
        if (result.isCounted) setTimeout(sync, 1000); // time for the game to save itself too
    }

    // Sends something. Returns false if the server won't take it, when trying again wouldn't
    // help. Throws if it couldn't be reached.
    async function isAccepted(sending) {
        try {
            await sending;
            return true;
        } catch (error) {
            if (error.status !== 400 && error.status !== 413) throw error;
            console.error(error);
            return false;
        }
    }

    async function syncRecords() {
        for (;;) {
            const batch = get('results', []).slice(0, MOST_RESULTS);
            if (batch.length === 0) break;
            // If one is refused they all are, so send them one by one and only lose that one.
            if (!await isAccepted(JG.backend.sendResults(batch))) {
                for (const result of batch) await isAccepted(JG.backend.sendResults([result]));
            }
            // Keeps any that were added or improved while that was being sent.
            const sent = new Set(batch.map(result => JSON.stringify(result)));
            set('results', get('results', []).filter(result => !sent.has(JSON.stringify(result))));
        }
        const batch = get('import');
        // Kept if it's refused, since it's the only copy.
        if (batch && await isAccepted(JG.backend.importRecords(batch))) set('import', null);

        const records = await JG.backend.getRecords();
        for (const id of Object.keys(JG.records.games)) storage.set(`records.${id}`, records[id] ?? null);
        for (const result of get('results', [])) JG.records.apply(result);
    }

    // ---- Saved games and settings ----

    // Whether to keep this browser's copy instead of a newer one from the server.
    function shouldKeep(save, changedAt) {
        if (changedAt === undefined) return false;
        const isBeingPlayed = save.key === storage.openGame && changedAt >= openedAt;
        if (!isBeingPlayed) return changedAt >= Date.parse(save.playedAt);
        const [name] = document.title.split(' | ');
        return !window.confirm(`There is a newer game of ${name} from another device. `
            + 'Switch to it? You will lose the moves you just made here.');
    }

    async function syncSaves() {
        const newer = await JG.backend.getSaves(get('revisions', {}));
        storage.saveGame(); // the player may have moved while that was on its way
        let shouldReload = false;

        for (const save of newer) {
            const { key: group, revision, changeId, data } = save;
            const changedAt = changes()[group];
            // A question can't be asked while the page is hidden, so leave this one for later.
            if (document.hidden && group === storage.openGame && changedAt !== undefined) continue;

            // Our own change, whose answer never arrived.
            const isOurs = changeId === get('sent', {})[group];
            const isKept = isOurs || shouldKeep(save, changedAt);
            if (!isKept) {
                write(group, data);
                forgetChange(group, changedAt);
                // Tells other tabs with this game open, and pages the Back button returns to.
                set('arrived', { ...get('arrived', {}), [group]: revision });
                if (group === storage.openGame) shouldReload = true;
                if (group === 'appearance') JG.appearance.applyAll();
            }
            set('revisions', { ...get('revisions', {}), [group]: revision });
        }
        if (shouldReload) return reload();

        const seen = get('revisions', {});
        const isUnseen = group => newer.some(save => save.key === group && save.revision !== seen[group]);
        for (const [group, at] of Object.entries(changes())) {
            if (isUnseen(group)) continue;
            const changeId = JG.createId();
            set('sent', { ...get('sent', {}), [group]: changeId });
            const data = read(group);
            const sending = JG.backend.sendSave(group, {
                data, changeId, revision: seen[group] ?? 0, playedAt: new Date(at).toISOString()
            });
            try {
                if (await isAccepted(sending)) {
                    set('revisions', { ...get('revisions', {}), [group]: (await sending).revision });
                }
            } catch (error) {
                if (error.status === 409) continue; // another device got in first, so look again next time
                throw error;
            }
            forgetChange(group, at);
        }
    }

    // ---- When to sync ----

    // Only one tab at a time.
    const alone = action => (navigator.locks ? navigator.locks.request('justgames-sync', action) : action());

    // Sends and fetches everything. Returns whether it worked.
    function sync() {
        if (!isOn()) return Promise.resolve(false);
        running ??= alone(async () => {
            try {
                if (!isOn()) return false;
                storage.saveGame();
                await syncRecords();
                await syncSaves();
                failedAt = -Infinity;
                return true;
            } catch (error) {
                console.warn('Not synced:', error);
                failedAt = Date.now();
                return false;
            } finally {
                window.dispatchEvent(new Event('justgames:synced'));
            }
        }).finally(() => { running = null; });
        return running;
    }

    function syncChanges() {
        if (!isOn() || Date.now() - failedAt < RETRY) return;
        storage.saveGame();
        if (isWaiting()) sync();
    }

    // ---- Signing in and out ----

    const guestPrefix = storage.prefixFor(null);
    const guestGroups = () => [...new Set(keysUnder(guestPrefix).map(groupOf))].filter(group => !UNSYNCED.includes(group));
    const hasGame = data => Object.entries(data).some(([key, value]) => /\.(game|chips)$/.test(key) && value !== null);

    // What this browser holds from before the player signed in: { records, games }.
    function guestData() {
        const all = Object.entries(read('records', guestPrefix)).filter(([, levels]) => levels !== null);
        return {
            records: Object.fromEntries(all.map(([key, levels]) => [key.slice('records.'.length), levels])),
            games: guestGroups().filter(group => group !== 'appearance' && hasGame(read(group, guestPrefix)))
        };
    }

    // The account's own copy always wins, so call this only after a sync has fetched them.
    function copyFromGuest(group) {
        const own = read(group);
        if (hasGame(own) || (group === 'appearance' && Object.keys(own).length > 0)) return false;
        write(group, read(group, guestPrefix));
        noteChange(`${group}.`);
        return true;
    }

    const removeKeys = (prefix, keys) => keys.forEach(key => localStorage.removeItem(prefix + key));

    return {
        noteChange, addResult, sync, isWaiting, guestData,

        // Uses this device's appearance for an account that doesn't have one yet.
        copyAppearance() {
            if (Object.keys(read('appearance', guestPrefix)).length > 0 && copyFromGuest('appearance')) JG.appearance.applyAll();
        },

        // Moves the records and games saved before signing in to the account.
        addGuestData() {
            return alone(() => {
                const { records, games } = guestData();
                if (Object.keys(records).length > 0) {
                    // Kept until the server has it, so that trying again sends the same batch.
                    set('import', { id: JG.createId(), records, takenAt: new Date().toISOString() });
                    removeKeys(guestPrefix, Object.keys(read('records', guestPrefix)));
                }
                for (const group of games) {
                    if (copyFromGuest(group)) removeKeys(guestPrefix, Object.keys(read(group, guestPrefix)));
                }
            });
        },

        // Whether to ask about guest data. The answer lasts until the player signs out.
        get shouldAsk() { return !get('asked', false); },
        noteAsked: () => set('asked', true),

        // Clears the account's records on every device. Throws if the server can't be reached.
        clearRecords: () => alone(async () => {
            if (session) await JG.backend.clearRecords();
            set('results', []);
            set('import', null);
            JG.records.clear();
        }),

        // Removes everything this browser has for the account, and signs it out.
        forgetAccount() {
            const { prefix } = storage;
            storage.isFrozen = true;
            localStorage.removeItem(JG.account.sessionKey);
            removeKeys(prefix, keysUnder(prefix));
        },

        // Call this once the page has opened its game.
        begin() {
            if (!session) return;
            sync();
            // The name may have been changed on another device.
            if (isOn()) JG.backend.getPlayer().then(player => JG.account.update(player), () => {});
            setInterval(() => { if (!document.hidden) syncChanges(); }, EVERY);
            document.addEventListener('visibilitychange', () => (document.hidden ? syncChanges() : sync()));

            const arrivedAtStart = get('arrived', {})[storage.openGame];
            const isOutOfDate = () => storage.openGame !== null && get('arrived', {})[storage.openGame] !== arrivedAtStart;
            window.addEventListener('storage', event => {
                if (!storage.isFrozen && event.key === `${storage.prefix}sync.arrived` && isOutOfDate()) reload();
            });
            // The Back button can bring back a page as it was, with an old game on it.
            window.addEventListener('pageshow', event => { if (event.persisted && isOutOfDate()) reload(); });
        }
    };
})();

// Signing in or out in one tab changes them all.
(() => {
    const check = () => {
        if (JG.storage.isFrozen || JG.storage.canSave()) return;
        JG.storage.isFrozen = true;
        location.reload();
    };
    window.addEventListener('storage', event => { if (event.key === JG.account.sessionKey) check(); });
    window.addEventListener('pageshow', event => { if (event.persisted) check(); });
    // By now every script on the page has run, so its game is open.
    document.addEventListener('DOMContentLoaded', () => JG.sync.begin());
})();
