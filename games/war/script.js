(() => {
    const AUTO_STEP = 350; // ms between flips on auto play
    const WAR_CARDS = 3; // face-down cards each side adds to a war

    const message = document.getElementById('message');
    const flipButton = document.getElementById('flip');
    const autoButton = document.getElementById('auto');
    const roundCounter = document.getElementById('round-counter');
    const winDialog = document.getElementById('win-dialog');

    const computer = createSide('computer');
    const player = createSide('player');
    const sides = [computer, player];

    let rounds = 0;
    let atWar = false; // the last cards matched, so the next flip adds to them
    let autoTimer = null;

    function createSide(id) {
        const element = document.getElementById(id);
        return {
            count: element.querySelector('.count'),
            pile: element.querySelector('.pile'),
            playedArea: element.querySelector('.played'),
            deck: [], // the next card is at the end
            played: [] // { card, element } on the table this round
        };
    }

    function newGame() {
        stopAuto();
        const cards = JG.cards.shuffle(JG.cards.createDeck()).map(card => ({
            ...card,
            value: card.rank === 'A' ? 14 : JG.cards.ranks.indexOf(card.rank) + 1
        }));
        computer.deck = cards.slice(0, 26);
        player.deck = cards.slice(26);
        clearTable();
        rounds = 0;
        atWar = false;
        message.textContent = 'Flip to start.';
        render();
    }

    function getState() {
        if (isOver()) return null;
        return {
            rounds,
            atWar,
            message: message.textContent,
            sides: sides.map(side => ({
                deck: side.deck,
                played: side.played.map(({ card, element }) => ({
                    card,
                    faceUp: element.classList.contains('face-up'),
                    isWinner: element.classList.contains('winner')
                }))
            }))
        };
    }

    function openGame(saved) {
        ({ rounds, atWar } = saved);
        clearTable();
        sides.forEach((side, i) => {
            side.deck = saved.sides[i].deck;
            for (const { card, faceUp, isWinner } of saved.sides[i].played) {
                placeCard(side, card, faceUp).classList.toggle('winner', isWinner);
            }
        });
        message.textContent = saved.message;
        render();
    }

    function clearTable() {
        for (const side of sides) {
            side.played = [];
            side.playedArea.replaceChildren();
        }
    }

    const playCard = (side, faceUp) => placeCard(side, side.deck.pop(), faceUp);

    function placeCard(side, card, faceUp) {
        const element = JG.cards.createElement(card, { faceUp });
        element.style.setProperty('--index', side.played.length);
        side.played.push({ card, element });
        side.playedArea.style.setProperty('--count', side.played.length);
        side.playedArea.append(element);
        return element;
    }

    function flip() {
        if (isOver()) return;
        if (!atWar) {
            clearTable();
            rounds++;
        }
        for (const side of sides) {
            // Always keep one card back to turn face up.
            const faceDown = atWar ? Math.min(WAR_CARDS, side.deck.length - 1) : 0;
            for (let i = 0; i < faceDown; i++) playCard(side, false);
            playCard(side, true);
        }
        compare();
        render();
        if (isOver()) showResult();
    }

    function compare() {
        const [theirs, yours] = sides.map(side => side.played[side.played.length - 1]);
        atWar = theirs.card.value === yours.card.value;
        if (!atWar) {
            const youWin = yours.card.value > theirs.card.value;
            (youWin ? yours : theirs).element.classList.add('winner');
            const total = collect(youWin ? player : computer);
            message.textContent = `${youWin ? 'You take' : 'The computer takes'} ${total} cards.`;
            return;
        }

        // It's a war, unless someone has no cards left to fight it with.
        const able = sides.filter(side => side.deck.length > 0);
        message.textContent = 'War!';
        if (able.length === 2) return;
        atWar = false;
        if (able.length === 1) collect(able[0]);
    }

    // Gives every card on the table to one side. They stay on show until the next flip.
    function collect(winner) {
        // Shuffled first, as a fixed order can make a game go round in circles forever.
        const won = JG.cards.shuffle(sides.flatMap(side => side.played.map(({ card }) => card)));
        winner.deck.unshift(...won);
        return won.length;
    }

    const isOver = () => !atWar && sides.some(side => side.deck.length === 0);

    function showResult() {
        stopAuto();
        let result = "It's a draw!";
        if (player.deck.length > 0) result = 'You won!';
        else if (computer.deck.length > 0) result = 'The computer won';
        document.getElementById('result').textContent = result;
        document.getElementById('win-rounds').textContent = rounds;
        winDialog.showModal();
    }

    function render() {
        for (const side of sides) {
            side.count.textContent = side.deck.length;
            const isEmpty = side.deck.length === 0;
            if (isEmpty) side.pile.replaceChildren();
            else if (!side.pile.firstChild) side.pile.append(createDeckCard());
        }
        roundCounter.textContent = rounds;
        flipButton.textContent = atWar ? 'Go to War' : 'Flip';
    }

    // The top of a deck. Its face is never shown, so any card will do.
    function createDeckCard() {
        const element = JG.cards.createElement({ rank: '', suit: null });
        element.setAttribute('aria-hidden', 'true'); // the Flip button does the same
        return element;
    }

    function toggleAuto() {
        if (autoTimer !== null) return stopAuto();
        autoTimer = setInterval(flip, AUTO_STEP);
        autoButton.textContent = 'Stop';
        autoButton.setAttribute('aria-pressed', 'true');
        flipButton.disabled = true;
        flip();
    }

    function stopAuto() {
        clearInterval(autoTimer);
        autoTimer = null;
        autoButton.textContent = 'Auto Play';
        autoButton.setAttribute('aria-pressed', 'false');
        flipButton.disabled = false;
    }

    flipButton.addEventListener('click', flip);
    player.pile.addEventListener('click', () => {
        if (autoTimer === null) flip();
    });
    autoButton.addEventListener('click', toggleAuto);
    JG.onNewGame(document.getElementById('new-game'), () => rounds > 0 && !isOver(), newGame);
    winDialog.addEventListener('close', newGame);

    JG.storage.keepGame('war.game', { open: openGame, newGame, getState });
})();
