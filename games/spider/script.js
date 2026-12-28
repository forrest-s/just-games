(() => {
    // The suits used at each difficulty. There are always eight sets of 13 cards.
    const SUITS = {
        1: ['spades'],
        2: ['spades', 'hearts'],
        4: JG.cards.suits
    };

    const suitSelect = document.getElementById('suit-count');
    let suitCount = JG.storage.get('spider.suits');
    if (!SUITS[suitCount]) suitCount = 1;
    suitSelect.value = suitCount;

    const table = JG.createCardTable({
        id: 'spider',
        piles: [
            { type: 'stock', label: 'Stock' },
            ...Array.from({ length: 8 }, (_, i) => ({ type: 'done', label: `Finished run ${i + 1}` })),
            ...Array.from({ length: 10 }, (_, i) => ({ type: 'column', label: `Column ${i + 1}` }))
        ],
        createDeck,
        deal,
        pickUp,
        accepts,
        clickTargets,
        afterMove: tidy,
        isWon: () => donePiles.every(pile => pile.cards.length > 0),
        hasMoves,
        level: () => suitCount,
        onClick: clickPile,
        onRender: labelStock
    });
    const { piles, play, canMove, last, say } = table;
    const stock = piles[0];
    const donePiles = piles.filter(pile => pile.type === 'done');
    const columns = piles.filter(pile => pile.type === 'column');

    function createDeck() {
        const suits = SUITS[suitCount];
        return Array.from({ length: 8 }, (_, i) => suits[i % suits.length])
            .flatMap(suit => JG.cards.ranks.map(rank => ({ rank, suit })));
    }

    // 54 cards to the columns, so the first four get one extra.
    function deal(cards) {
        cards.forEach((card, i) => {
            (i < 54 ? columns[i % 10] : stock).cards.push(card);
            card.faceUp = i >= 44 && i < 54;
        });
    }

    // ---- Rules ----

    const follows = (card, above) =>
        above.faceUp && card.suit === above.suit && card.value === above.value - 1;

    function pickUp(pile, card) {
        if (pile.type !== 'column' || !card.faceUp) return null;
        const run = pile.cards.slice(pile.cards.indexOf(card));
        return run.every((next, i) => i === 0 || follows(next, run[i - 1])) ? run : null;
    }

    function accepts(to, cards) {
        if (to.type !== 'column') return false;
        return to.cards.length === 0 || cards[0].value === last(to).value - 1;
    }

    // Where a click sends cards: onto the same suit, then another suit, then an empty
    // column. Moving a whole column to an empty one is left out, as it changes nothing.
    function clickTargets(from, cards) {
        const isSameSuit = pile => pile.cards.length > 0 && last(pile).suit === cards[0].suit;
        const isWholeColumn = cards.length === from.cards.length;
        return [
            ...columns.filter(isSameSuit),
            ...columns.filter(pile => pile.cards.length > 0 && !isSameSuit(pile)),
            ...(isWholeColumn ? [] : columns.filter(pile => pile.cards.length === 0))
        ];
    }

    // Takes finished runs off the board and turns over any card left uncovered.
    function tidy() {
        for (const column of columns) {
            const run = column.cards.slice(-13);
            if (run.length === 13 && run[0].value === 13 && pickUp(column, run[0])) {
                donePiles.find(pile => pile.cards.length === 0).cards = column.cards.splice(-13);
            }
            if (column.cards.length > 0) last(column).faceUp = true;
        }
    }

    function hasMoves() {
        if (stock.cards.length > 0) return true;
        return columns.some(from => from.cards.some((card, i) => {
            const cards = pickUp(from, card);
            // Moving a whole column to an empty one achieves nothing.
            return cards && columns.some(to => canMove(from, to, cards)
                && !(i === 0 && to.cards.length === 0));
        }));
    }

    // ---- Stock ----

    function clickPile(pile) {
        if (pile !== stock) return false;
        if (stock.cards.length === 0) return true;
        const inColumns = columns.reduce((total, column) => total + column.cards.length, 0);
        // With under ten cards on the board there is no way to fill every column.
        if (inColumns >= 10 && columns.some(column => column.cards.length === 0)) {
            say('Put a card in every empty column before you deal.');
            return true;
        }
        play(() => {
            for (const column of columns) {
                const card = stock.cards.pop();
                card.faceUp = true;
                column.cards.push(card);
            }
            tidy();
        });
        return true;
    }

    function labelStock() {
        const deals = stock.cards.length / 10;
        if (deals > 0) {
            last(stock).element.setAttribute('aria-label',
                `Deal a card to every column, ${deals} ${deals === 1 ? 'deal' : 'deals'} left`);
        }
        stock.slot.classList.toggle('spent', deals === 0);
    }

    suitSelect.addEventListener('change', () => {
        // A different difficulty needs different cards, so it can't keep this game.
        if (table.moveCount() > 0 && !confirm('Changing the difficulty starts a new game. Continue?')) {
            suitSelect.value = suitCount;
            return;
        }
        suitCount = Number(suitSelect.value);
        JG.storage.set('spider.suits', suitCount);
        table.newGame();
    });

    table.start();
})();
