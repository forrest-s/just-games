// The live connection to an online game. Reconnects by itself whenever it's lost.
//   onGame(game)        the whole game, every time anything changes
//   onProblem(text)     why the server turned something down
//   onChange(isOpen)    connected, or trying to be
//   onGone()            the game isn't there any more, so it has stopped trying
// Returns { send(message) }, which returns false if there's no connection to send on.
JG.openOnlineGame = (token, { onGame, onProblem, onChange, onGone }) => {
    const LOOK_EVERY = 25 * 1000; // ms, so that both sides notice a lost connection
    const TIMEOUT = 8 * 1000; // ms to wait for an answer before connecting again
    const LONGEST_WAIT = 30 * 1000; // ms between tries

    let socket = null;
    let isReady = false; // whether the server has answered on this connection
    let isGone = false;
    let tries = 0;
    let retryTimer = null;
    let answerTimer = null;

    function connect() {
        clearTimeout(retryTimer);
        retryTimer = null;
        const latest = new WebSocket(JG.backend.onlineUrl);
        socket = latest;
        // Anything from a connection that was given up on is ignored.
        latest.addEventListener('open', () => { if (latest === socket) transmit({ type: 'hello', token }); });
        latest.addEventListener('message', event => { if (latest === socket) receive(JSON.parse(event.data)); });
        latest.addEventListener('close', event => {
            if (latest !== socket) return;
            if (event.code === 4004) {
                isGone = true;
                drop();
                onGone();
            } else {
                retry();
            }
        });
        waitForAnswer();
    }

    function drop() {
        clearTimeout(answerTimer);
        answerTimer = null;
        const old = socket;
        socket = null;
        isReady = false;
        old?.close();
    }

    function retry() {
        drop();
        onChange(false);
        // A little randomness, so that everyone doesn't come back at once after a restart.
        const wait = Math.min(LONGEST_WAIT, 500 * 2 ** tries++) * (0.75 + Math.random() / 2);
        clearTimeout(retryTimer);
        retryTimer = setTimeout(connect, wait);
    }

    // A dead connection can look open for minutes, so everything sent has to be answered.
    function waitForAnswer() {
        answerTimer ??= setTimeout(retry, TIMEOUT);
    }

    function transmit(message) {
        socket.send(JSON.stringify(message));
        waitForAnswer();
    }

    function receive(answer) {
        clearTimeout(answerTimer);
        answerTimer = null;
        if (answer.type === 'error') return onProblem(answer.message);
        tries = 0;
        if (!isReady) {
            isReady = true;
            onChange(true);
        }
        onGame(answer.game);
    }

    function send(message) {
        if (!isReady) return false;
        transmit(message);
        return true;
    }

    // Coming back to the page or the network is a good time to check.
    function look() {
        if (isGone || send({ type: 'look' }) || socket) return;
        tries = 0;
        connect();
    }
    setInterval(() => send({ type: 'look' }), LOOK_EVERY);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) look(); });
    window.addEventListener('online', look);

    connect();
    return { send };
};
