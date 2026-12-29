// The Account page: signing in and out, adding guest data, and deleting an account.
(() => {
    const find = id => document.getElementById(id);
    const message = find('message');
    const status = find('sync-status');
    const buttons = document.querySelectorAll('.account button');
    const SLOW = 4000; // ms before saying why it's taking so long
    const newsKey = 'justgames:news'; // shown after the page reloads

    const unreachable = "Can't reach your account right now. You can still play, and everything saves in this browser.";

    let isEditingName = false; // so that a sync finishing doesn't undo what is being typed

    // Runs something that needs the server. If it fails, says so instead of doing nothing.
    async function attempt(problem, action) {
        buttons.forEach(button => { button.disabled = true; });
        message.textContent = '';
        const timer = setTimeout(() => {
            message.textContent = 'This is taking longer than usual…';
        }, SLOW);
        try {
            await action();
            clearTimeout(timer);
        } catch (error) {
            clearTimeout(timer);
            console.error(error);
            message.textContent = problem;
        }
        buttons.forEach(button => { button.disabled = false; });
    }

    // Everything on the site is saved by account, so changing it starts the page afresh.
    function reload(news = '') {
        JG.storage.isFrozen = true;
        sessionStorage.setItem(newsKey, news);
        location.reload();
    }

    // ---- Showing the account ----

    function show() {
        const session = JG.account.read();
        find('signed-out').hidden = session !== null;
        find('signed-in').hidden = session === null;
        if (!session) return;
        find('email').textContent = session.email;
        find('sign-in-again').hidden = !session.isExpired;
        find('delete').hidden = find('name-form').hidden = find('listed-row').hidden = Boolean(session.isExpired);
        find('listed').checked = Boolean(session.isListed);
        if (!isEditingName) find('name').value = session.name ?? '';
    }

    function describeSync(isDone) {
        if (JG.account.read()?.isExpired) {
            status.textContent = 'You need to sign in again before your games and records can sync.';
        } else if (isDone) {
            status.textContent = 'Your records, games and settings are up to date.';
        } else {
            status.textContent = `${unreachable} It will sync when it can.`;
        }
    }

    async function sync() {
        status.textContent = 'Syncing…';
        const slow = setTimeout(() => {
            status.textContent = 'Syncing… This is taking longer than usual.';
        }, SLOW);
        const isDone = await JG.sync.sync();
        clearTimeout(slow);
        show();
        describeSync(isDone);
        return isDone;
    }

    // Offers to add what was saved before signing in. The account's own games have to be here
    // first, so that they aren't replaced.
    function offerGuestData() {
        JG.sync.copyAppearance();
        const { records, games } = JG.sync.guestData();
        const parts = [];
        if (Object.keys(records).length > 0) parts.push('records');
        if (games.length > 0) parts.push(games.length === 1 ? 'a game' : `${games.length} games`);
        find('guest-summary').textContent = parts.join(' and ');
        find('guest-data').hidden = parts.length === 0 || !JG.sync.shouldAsk;
    }

    // ---- Buttons ----

    for (const id of ['sign-in', 'sign-in-again']) {
        find(id).addEventListener('click', () => {
            attempt("Couldn't start signing in. Please try again.", JG.backend.signIn);
        });
    }

    find('add-guest').addEventListener('click', async () => {
        find('guest-data').hidden = true;
        await JG.sync.addGuestData();
        JG.sync.noteAsked();
        sync();
    });

    find('keep-guest').addEventListener('click', () => {
        find('guest-data').hidden = true;
        JG.sync.noteAsked();
    });

    find('name').addEventListener('input', () => { isEditingName = true; });
    window.addEventListener('justgames:account', show);

    find('name-form').addEventListener('submit', event => {
        event.preventDefault();
        attempt("Your name wasn't saved. Check your connection and try again.", async () => {
            try {
                const player = await JG.backend.rename(find('name').value);
                isEditingName = false;
                JG.account.update(player);
                message.textContent = `Your name is now ${player.name}.`;
            } catch (error) {
                if (error.status === 422) message.textContent = "That name isn't allowed. Please try another.";
                else if (error.status === 409) message.textContent = 'Someone already has that name. Please try another.';
                else if (error.status === 400) message.textContent = 'Use 2 to 20 letters and numbers. You can put a single space, dot, dash or underscore between them.';
                else throw error;
            }
        });
    });

    find('listed').addEventListener('change', async () => {
        const box = find('listed');
        const isListed = box.checked;
        box.disabled = true;
        await attempt("That wasn't saved. Check your connection and try again.", async () => {
            try {
                JG.account.update(await JG.backend.setListed(isListed));
                message.textContent = isListed ? 'You will appear on the leaderboards.' : 'You are off the leaderboards.';
            } catch (error) {
                if (error.status === 400) message.textContent = 'Save a player name first.';
                else if (error.status === 422) message.textContent = "Your player name isn't allowed on the leaderboards. Please choose another first.";
                else throw error;
            }
        });
        box.disabled = false;
        show(); // puts the tick back if it wasn't saved
    });

    find('sign-out').addEventListener('click', async () => {
        if (JG.sync.isWaiting()) {
            await sync();
            if (JG.sync.isWaiting() && !window.confirm(
                "Some of your latest games haven't reached your account. Sign out anyway and lose them?")) return;
        }
        await attempt('', async () => {
            try {
                await JG.backend.signOut();
            } finally {
                // This browser forgets the account even if the server couldn't be told.
                JG.sync.forgetAccount();
                reload('You are signed out.');
            }
        });
    });

    find('delete').addEventListener('click', () => {
        if (!window.confirm("Delete your account and everything stored with it? This can't be undone.")) return;
        attempt("Your account wasn't deleted. Check your connection and try again.", async () => {
            await JG.backend.deleteAccount();
            JG.sync.forgetAccount();
            reload('Your account is deleted.');
        });
    });

    // ---- Opening the page ----

    async function open() {
        if (!JG.backend.isAvailable) {
            message.textContent = "Accounts aren't available here. You can still play, and everything saves in this browser.";
            return;
        }
        let session = null;
        await attempt("You weren't signed in. Please try again.", async () => {
            session = await JG.backend.finishSignIn();
        });
        if (session) {
            localStorage.setItem(JG.account.sessionKey, JSON.stringify(session));
            return reload();
        }
        const news = sessionStorage.getItem(newsKey);
        sessionStorage.removeItem(newsKey);
        if (news) message.textContent = news;
        show();
        if (JG.account.read() && await sync()) offerGuestData();
    }

    open();
})();
