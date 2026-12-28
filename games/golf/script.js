(() => {
    const cardsLeft = document.getElementById('cards-left');

    const table = JG.createCardTable({
        id: 'golf',
        piles: [
            { type: 'stock', label: 'Stock' },
            { type: 'waste', label: 'Played cards' },
            ...Array.from({ length: 7 }, (_, i) => ({ type: 'column', label: `Column ${i + 1}` }))
        ],
        deal,
        pickUp: (pile, card) => (pile.type === 'column' && card === last(pile) ? [card] : null),
        accepts: (to, [card]) => to.type === 'waste' && Math.abs(card.value - last(to).value) === 1,
        isWon: () => countLeft() === 0,
        hasMoves,
        resultValues: () => ({ cardsLeft: countLeft() }),
        onClick: clickPile,
        onRender: showCounts
    });
    const { piles, play, move, canMove, last, say } = table;
    const [stock, waste, ...columns] = piles;

    const countLeft = () => columns.reduce((total, pile) => total + pile.cards.length, 0);

    const isPlayable = pile => pile.cards.length > 0 && canMove(pile, waste, [last(pile)]);

    function hasMoves() {
        return stock.cards.length > 0 || columns.some(isPlayable);
    }

    function deal(cards) {
        columns.forEach((column, i) => { column.cards = cards.slice(i * 5, i * 5 + 5); });
        waste.cards = [cards[35]];
        stock.cards = cards.slice(36);
        for (const card of stock.cards) card.faceUp = false;
    }

    // One click is enough here, as there is only one place a card can go.
    function clickPile(pile) {
        if (pile === stock && stock.cards.length > 0) {
            play(() => {
                const card = stock.cards.pop();
                card.faceUp = true;
                waste.cards.push(card);
            });
        } else if (pile.type === 'column' && pile.cards.length > 0) {
            if (isPlayable(pile)) move(pile, waste, 1);
            else if (hasMoves()) say(`${JG.cards.name(last(pile))} isn't one higher or lower than ${JG.cards.name(last(waste))}.`);
        }
        return true;
    }

    function showCounts() {
        cardsLeft.textContent = countLeft();
        const count = stock.cards.length;
        if (count > 0) last(stock).element.setAttribute('aria-label', `Turn over a card, ${count} left`);
        stock.slot.classList.toggle('spent', count === 0);
    }

    table.start();
})();
