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
    let currentPlayer = 0;
    let moveCount = 0;
    let cardsLeft = 0;
    let flipped = []; // up to two { card, element }
    let hideTimer = null; // set while a wrong pair is showing

    document.getElementById('start-button').addEventListener('click', startGame);
    document.getElementById('reset-game').addEventListener('click', resetGame);
    document.getElementById('close-dialog-button').addEventListener('click', () => winDialog.close());
    winDialog.addEventListener('close', resetGame); // also covers the Escape key

    function startGame() {
        players = PLAYER_NAMES.slice(0, Number(playerSelect.value)).map(createPlayer);
        scoreboard.replaceChildren(...players.map(player => player.scoreElement.parentElement));

        const deck = JG.cards.shuffle(JG.cards.createDeck({ jokers: 2 }));
        cardsLeft = deck.length;
        gameContainer.replaceChildren(...deck.map(createCard));

        setMoves(0);
        setCurrentPlayer(0);
        showBoard(true);
    }

    function resetGame() {
        clearTimeout(hideTimer);
        hideTimer = null;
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
        for (const { element } of flipped) {
            element.dataset.player = currentPlayer + 1;
            element.disabled = true;
        }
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
        winDialog.showModal();
    }
})();
