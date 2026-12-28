(() => {
    const START_CHIPS = 1000;
    const BETS = [10, 20, 50, 100, 200, 500];
    const DECKS = 6;
    const SHUFFLE_BELOW = 78; // cards left when a fresh set of decks comes out
    const DEALER_STANDS = 17;
    const MAX_HANDS = 4; // after splitting
    const DEALER_TIME = 700; // ms between the dealer's cards

    const message = document.getElementById('message');
    const dealerArea = document.getElementById('dealer');
    const dealerTotal = document.getElementById('dealer-total');
    const playerArea = document.getElementById('player');
    const chipsLabel = document.getElementById('chips');
    const betSelect = document.getElementById('bet');
    const buttons = Object.fromEntries(['deal', 'hit', 'stand', 'double', 'split', 'restart']
        .map(id => [id, document.getElementById(id)]));

    let shoe = [];
    let chips = JG.storage.get('blackjack.chips', START_CHIPS);
    let dealer = []; // cards: { rank, suit, element }
    let hands = []; // { cards, bet, isDone, isSplit, result }
    let active = 0; // the hand being played
    let phase = 'bet'; // 'bet' before and between rounds, 'play', or 'dealer'

    betSelect.append(...BETS.map(bet => new Option(bet, bet)));
    const savedBet = JG.storage.get('blackjack.bet');
    if (BETS.includes(savedBet)) betSelect.value = savedBet;

    // ---- Cards and totals ----

    const cardValue = ({ rank }) => (rank === 'A' ? 11 : Number(rank) || 10);

    // An ace counts as 11 unless that would take the hand over 21.
    function totalOf(cards) {
        let total = cards.reduce((sum, card) => sum + cardValue(card), 0);
        let highAces = cards.filter(card => card.rank === 'A').length;
        while (total > 21 && highAces > 0) {
            total -= 10;
            highAces--;
        }
        return { total, isSoft: highAces > 0 };
    }

    const isBlackjack = cards => cards.length === 2 && totalOf(cards).total === 21;

    function draw(faceUp = true) {
        const card = shoe.pop();
        return { ...card, element: JG.cards.createElement(card, { faceUp }) };
    }

    function setChips(amount) {
        chips = amount;
        JG.storage.set('blackjack.chips', chips);
    }

    // A run lasts until the chips are gone. Its ID goes with the chips to other devices.
    function startRun() {
        JG.records.start('blackjack');
        JG.storage.set('blackjack.run', JG.records.runs.blackjack);
    }

    // ---- Saving ----

    // Chips are saved as they change, so only a hand being played is kept here.
    function getState() {
        if (phase === 'bet') return null;
        const plain = cards => cards.map(({ rank, suit }) => ({ rank, suit }));
        return {
            phase,
            active,
            shoe,
            dealer: plain(dealer),
            hands: hands.map(hand => ({ ...hand, cards: plain(hand.cards) }))
        };
    }

    function openGame(saved) {
        const withElement = card => ({ ...card, element: JG.cards.createElement(card, { faceUp: true }) });
        ({ phase, active, shoe } = saved);
        dealer = saved.dealer.map(withElement);
        hands = saved.hands.map(hand => ({ ...hand, cards: hand.cards.map(withElement) }));
        if (phase === 'dealer') startDealer();
        else JG.cards.setFaceUp(dealer[1].element, dealer[1], false);
        render();
    }

    function showStart() {
        phase = 'bet';
        dealer = [];
        hands = [];
        message.textContent = 'Choose your bet and deal.';
        render();
    }

    // ---- The round ----

    function deal() {
        if (shoe.length < SHUFFLE_BELOW) {
            shoe = JG.cards.shuffle(Array.from({ length: DECKS }, () => JG.cards.createDeck()).flat());
        }
        const bet = Number(betSelect.value);
        JG.records.add('blackjack', { values: { chips } });
        setChips(chips - bet);
        const cards = [draw()];
        dealer = [draw()];
        cards.push(draw());
        dealer.push(draw(false));
        hands = [{ cards, bet, isDone: false, isSplit: false, result: '' }];
        active = 0;
        phase = 'play';
        message.textContent = '';
        // Either side having blackjack ends the round before it starts.
        if (isBlackjack(cards) || isBlackjack(dealer)) settle();
        render();
    }

    function hit() {
        const hand = hands[active];
        hand.cards.push(draw());
        if (totalOf(hand.cards).total >= 21) hand.isDone = true;
        nextHand();
    }

    function stand() {
        hands[active].isDone = true;
        nextHand();
    }

    function double() {
        const hand = hands[active];
        setChips(chips - hand.bet);
        hand.bet *= 2;
        hand.cards.push(draw());
        hand.isDone = true;
        nextHand();
    }

    function split() {
        const hand = hands[active];
        setChips(chips - hand.bet);
        const isAces = hand.cards[0].rank === 'A';
        const pair = hand.cards.map(card => {
            const cards = [card, draw()];
            // Split aces get one card each.
            return { cards, bet: hand.bet, isDone: isAces || totalOf(cards).total === 21, isSplit: true, result: '' };
        });
        hands.splice(active, 1, ...pair);
        nextHand();
    }

    const canDouble = () => hands[active].cards.length === 2 && chips >= hands[active].bet;

    function canSplit() {
        const { cards, bet } = hands[active];
        return cards.length === 2 && cardValue(cards[0]) === cardValue(cards[1])
            && hands.length < MAX_HANDS && chips >= bet;
    }

    function nextHand() {
        active = hands.findIndex(hand => !hand.isDone);
        if (active < 0) startDealer();
        render();
    }

    function startDealer() {
        phase = 'dealer';
        showHoleCard();
        const isAllBust = hands.every(hand => totalOf(hand.cards).total > 21);
        setTimeout(isAllBust ? finish : dealerStep, DEALER_TIME);
    }

    function dealerStep() {
        if (totalOf(dealer).total >= DEALER_STANDS) return finish();
        dealer.push(draw());
        render();
        setTimeout(dealerStep, DEALER_TIME);
    }

    function finish() {
        settle();
        render();
    }

    const showHoleCard = () => JG.cards.setFaceUp(dealer[1].element, dealer[1], true);

    // How a hand did, and how many times its bet comes back.
    function judge({ cards, isSplit }) {
        const { total } = totalOf(cards);
        const against = totalOf(dealer).total;
        const hasBlackjack = isBlackjack(cards) && !isSplit;
        if (total > 21) return ['Bust', 0];
        if (hasBlackjack && isBlackjack(dealer)) return ['Push', 1];
        if (hasBlackjack) return ['Blackjack', 2.5];
        if (isBlackjack(dealer)) return ['Lose', 0];
        if (against > 21 || total > against) return ['Win', 2];
        return total === against ? ['Push', 1] : ['Lose', 0];
    }

    function settle() {
        showHoleCard();
        let change = 0;
        let paid = 0;
        for (const hand of hands) {
            const [result, returned] = judge(hand);
            hand.result = result;
            paid += hand.bet * returned;
            change += hand.bet * (returned - 1);
        }
        setChips(chips + paid);
        JG.records.add('blackjack', { values: { chips } });
        phase = 'bet';

        let news = '';
        if (hands.length === 1 && hands[0].result === 'Blackjack') news = 'Blackjack! ';
        else if (isBlackjack(dealer)) news = 'The dealer has blackjack. ';
        else if (totalOf(dealer).total > 21) news = 'The dealer went bust. ';
        else if (hands.length === 1 && hands[0].result === 'Bust') news = 'Bust! ';
        if (change > 0) news += `You win ${format(change)}.`;
        else if (change < 0) news += `You lose ${format(-change)}.`;
        else news += 'You break even.';
        if (isBroke()) news += ' That was your last chip!';
        message.textContent = news;
    }

    // ---- Drawing ----

    const format = amount => amount.toLocaleString('en-US');
    const isBroke = () => chips < BETS[0];

    function describe(cards) {
        const { total, isSoft } = totalOf(cards);
        return isSoft && total < 21 ? `${total - 10} or ${total}` : `${total}`;
    }

    function render() {
        const isPlaying = phase === 'play';
        dealerArea.replaceChildren(...dealer.map(card => card.element));
        // The second card stays secret until the player is done.
        if (dealer.length > 0) dealerTotal.textContent = isPlaying ? cardValue(dealer[0]) : totalOf(dealer).total;

        playerArea.replaceChildren(...hands.map((hand, i) => {
            const element = document.createElement('div');
            element.className = 'hand';
            element.classList.toggle('active', isPlaying && i === active && hands.length > 1);
            const cards = document.createElement('div');
            cards.className = 'cards';
            cards.append(...hand.cards.map(card => card.element));
            const label = document.createElement('p');
            label.textContent = `${hand.result ? `${hand.result}: ` : ''}${describe(hand.cards)} · Bet ${format(hand.bet)}`;
            element.append(cards, label);
            return element;
        }));

        if (phase === 'bet') {
            for (const option of betSelect.options) option.disabled = Number(option.value) > chips;
            // Drop to the biggest bet the player can still afford.
            if (Number(betSelect.value) > chips && !isBroke()) {
                betSelect.value = BETS.filter(bet => bet <= chips).at(-1);
            }
        }
        chipsLabel.textContent = format(chips);
        betSelect.disabled = phase !== 'bet' || isBroke();

        const focused = document.activeElement;
        buttons.deal.hidden = phase !== 'bet' || isBroke();
        buttons.restart.hidden = phase !== 'bet' || !isBroke();
        for (const id of ['hit', 'stand', 'double', 'split']) {
            buttons[id].hidden = phase === 'bet';
            buttons[id].disabled = !isPlaying;
        }
        if (isPlaying) {
            buttons.double.disabled = !canDouble();
            buttons.split.disabled = !canSplit();
        }
        // When the button just used goes away, keep keyboard players in the same place.
        if (Object.values(buttons).includes(focused) && (focused.hidden || focused.disabled)) {
            Object.values(buttons).find(button => !button.hidden && !button.disabled)?.focus();
        }
    }

    // ---- Buttons ----

    buttons.deal.addEventListener('click', deal);
    buttons.hit.addEventListener('click', hit);
    buttons.stand.addEventListener('click', stand);
    buttons.double.addEventListener('click', double);
    buttons.split.addEventListener('click', split);
    buttons.restart.addEventListener('click', () => {
        startRun();
        setChips(START_CHIPS);
        message.textContent = 'Here are some more chips. Good luck!';
        render();
    });
    betSelect.addEventListener('change', () => JG.storage.set('blackjack.bet', Number(betSelect.value)));

    if (JG.storage.get('blackjack.run') === null) startRun();
    JG.storage.keepGame('blackjack.game', { open: openGame, newGame: showStart, getState });
})();
