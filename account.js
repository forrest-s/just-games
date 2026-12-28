// The Account page: signing in and out, and deleting an account.
(() => {
    const message = document.getElementById('message');
    const signedOut = document.getElementById('signed-out');
    const signedIn = document.getElementById('signed-in');
    const tryAgain = document.getElementById('try-again');
    const buttons = document.querySelectorAll('.account button');

    // Runs something that needs the server. If it fails, says so instead of doing nothing.
    async function attempt(problem, action) {
        buttons.forEach(button => { button.disabled = true; });
        try {
            await action();
        } catch (error) {
            console.error(error);
            message.textContent = problem;
        }
        buttons.forEach(button => { button.disabled = false; });
    }

    // Shows who is signed in, with some news above it if there is any.
    async function show(news = '') {
        signedOut.hidden = signedIn.hidden = tryAgain.hidden = true;
        message.textContent = 'Loading…';
        let player;
        try {
            player = await JG.backend.currentPlayer();
        } catch (error) {
            tryAgain.hidden = false;
            throw error;
        }
        message.textContent = news;
        document.getElementById('email').textContent = player?.email ?? '';
        signedIn.hidden = player === null;
        signedOut.hidden = player !== null;
    }

    const unreachable = "Can't reach your account right now. You can still play, and everything saves in this browser.";
    const load = news => attempt(unreachable, () => show(news));

    tryAgain.addEventListener('click', () => load());

    document.getElementById('sign-in').addEventListener('click', () => {
        attempt("Couldn't start signing in. Check your connection and try again.", JG.backend.signIn);
    });

    document.getElementById('sign-out').addEventListener('click', async () => {
        // The browser forgets the session even if the server couldn't be told.
        await attempt('', JG.backend.signOut);
        load('You are signed out.');
    });

    document.getElementById('delete').addEventListener('click', () => {
        if (!window.confirm("Delete your account and everything stored with it? This can't be undone.")) return;
        attempt("Your account wasn't deleted. Check your connection and try again.", async () => {
            await JG.backend.deleteAccount();
            await show('Your account is deleted.');
        });
    });

    async function open() {
        if (!JG.backend.isAvailable) {
            message.textContent = "Accounts aren't available here. You can still play, and everything saves in this browser.";
            return;
        }
        let news = '';
        try {
            await JG.backend.finishSignIn();
        } catch (error) {
            console.error(error); // such as pressing Cancel on Google's page
            news = "You weren't signed in. Please try again.";
        }
        load(news);
    }

    open();
})();
