(() => {
    const PLAYER_NAMES = ['Player One', 'Player Two', 'Player Three', 'Player Four'];
    const MISMATCH_DELAY = 1000; // how long a wrong pair stays visible, in ms

    const setup = document.getElementById('setup');
    const status = document.getElementById('status');
    const playerSelect = document.getElementById('num-players');
    const moveCounter = document.getElementById('move-counter');
    const currentPlayerLabel = document.getElementById('current-player-label');
    const scoreboard = document.getElementById('scoreboard');
    const gameContainer = document.getElementById('game-container');
    const winDialog = document.getElementById('win-dialog');

    let players = []; // { name, matches, scoreElement }
    let deck = []; // the cards in the order they lie on the board
    let currentPlayer = 0;
    let moveCount = 0;
    let cardsLeft = 0;
    let flipped = []; // up to two { card, element }
    let isTimed = true; // false for a game saved before there was a clock
    const timer = JG.timer.create(document.getElementById('time'));
    let hideTimer = null; // set while a wrong pair is showing

    document.getElementById('start-button').addEventListener('click', startGame);
    JG.onNewGame(document.getElementById('reset-game'), () => moveCount > 0 && cardsLeft > 0, resetGame);
    document.getElementById('close-dialog-button').addEventListener('click', () => winDialog.close());
    winDialog.addEventListener('close', resetGame); // also covers the Escape key

    function startGame() {
        JG.records.start('memory');
        setUp(Number(playerSelect.value), JG.cards.shuffle(JG.cards.createDeck({ jokers: 2 })));

        setMoves(0);
        setCurrentPlayer(0);
        showBoard(true);
    }

    function setUp(playerCount, cards) {
        players = PLAYER_NAMES.slice(0, playerCount).map(createPlayer);
        scoreboard.replaceChildren(...players.map(player => player.scoreElement.parentElement));
        deck = cards;
        cardsLeft = deck.length;
        gameContainer.replaceChildren(...deck.map(createCard));
        isTimed = true;
        timer.reset();
    }

    function getState() {
        if (players.length === 0 || cardsLeft === 0) return null;
        const elements = [...gameContainer.children];
        return {
            deck,
            owners: elements.map(element => Number(element.dataset.player ?? 0)), // 0 if not found yet
            flipped: flipped.map(({ element }) => elements.indexOf(element)),
            playerCount: players.length,
            currentPlayer,
            moveCount,
            elapsed: isTimed ? timer.elapsed : null
        };
    }

    function openGame(saved) {
        setUp(saved.playerCount, saved.deck);
        const elements = [...gameContainer.children];
        const turnUp = i => JG.cards.setFaceUp(elements[i], deck[i], true);
        saved.owners.forEach((owner, i) => {
            if (owner === 0) return;
            turnUp(i);
            markFound(elements[i], owner - 1);
            cardsLeft--;
        });
        players.forEach((player, i) => {
            player.matches = saved.owners.filter(owner => owner === i + 1).length / 2;
            player.scoreElement.textContent = player.matches;
        });
        flipped = saved.flipped.map(i => {
            turnUp(i);
            return { card: deck[i], element: elements[i] };
        });
        if (flipped.length === 2) hideTimer = setTimeout(hidePair, MISMATCH_DELAY);
        isTimed = typeof saved.elapsed === 'number';
        timer.reset(saved.elapsed ?? 0);
        if (saved.moveCount > 0 || flipped.length > 0) timer.start();
        setMoves(saved.moveCount);
        setCurrentPlayer(saved.currentPlayer);
        showBoard(true);
    }

    function markFound(element, player) {
        element.dataset.player = player + 1;
        element.disabled = true;
    }

    function resetGame() {
        clearTimeout(hideTimer);
        hideTimer = null;
        timer.reset();
        flipped = [];
        players = [];
        scoreboard.replaceChildren();
        gameContainer.replaceChildren();
        playerSelect.value = '1';
        showBoard(false);
    }

    function showBoard(playing) {
        setup.hidden = playing;
        status.hidden = !playing;
        gameContainer.hidden = !playing;
    }

    function createPlayer(name, index) {
        const row = document.createElement('div');
        row.dataset.player = index + 1;
        const scoreElement = document.createElement('span');
        scoreElement.textContent = 0;
        row.append(`${name} total matches: `, scoreElement);
        return { name, matches: 0, scoreElement };
    }

    function createCard(card) {
        const element = JG.cards.createElement(card, { tag: 'button' });
        element.addEventListener('click', () => flipCard(card, element));
        return element;
    }

    function setMoves(count) {
        moveCount = count;
        moveCounter.textContent = count;
    }

    function setCurrentPlayer(index) {
        currentPlayer = index;
        currentPlayerLabel.textContent = players[index].name;
    }

    function flipCard(card, element) {
        if (hideTimer !== null || flipped.some(other => other.element === element)) return;

        timer.start();
        JG.cards.setFaceUp(element, card, true);
        flipped.push({ card, element });
        if (flipped.length < 2) return;

        setMoves(moveCount + 1);
        if (flipped[0].card.rank === flipped[1].card.rank) {
            keepPair();
        } else {
            hideTimer = setTimeout(hidePair, MISMATCH_DELAY);
        }
    }

    function keepPair() {
        for (const { element } of flipped) markFound(element, currentPlayer);
        flipped = [];
        cardsLeft -= 2;

        const player = players[currentPlayer];
        player.matches++;
        player.scoreElement.textContent = player.matches;
        if (cardsLeft === 0) showWinner();
    }

    function hidePair() {
        for (const { card, element } of flipped) JG.cards.setFaceUp(element, card, false);
        flipped = [];
        hideTimer = null;
        setCurrentPlayer((currentPlayer + 1) % players.length);
    }

    function showWinner() {
        const best = Math.max(...players.map(player => player.matches));
        const winners = players.filter(player => player.matches === best);
        document.getElementById('winner-name').textContent = winners.map(player => player.name).join(', ');
        document.getElementById('matches-count').textContent = best;
        document.getElementById('turns-count').textContent = moveCount;
        timer.stop();
        const values = { moves: moveCount, time: isTimed ? timer.elapsed : undefined };
        JG.records.show(winDialog, players.length === 1 ? JG.records.add('memory', { values }) : '');
        winDialog.showModal();
    }

    JG.storage.keepGame('memory.game', { open: openGame, newGame: resetGame, getState });
})();
