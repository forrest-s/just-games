(() => {
    const table = JG.createCardTable({
        piles: [
            ...Array.from({ length: 4 }, (_, i) => ({ type: 'cell', label: `Free cell ${i + 1}` })),
            ...JG.cards.suits.map(suit => ({ type: 'foundation', label: `Suit pile for ${suit}`, suit })),
            ...Array.from({ length: 8 }, (_, i) => ({ type: 'column', label: `Column ${i + 1}` }))
        ],
        deal: cards => cards.forEach((card, i) => columns[i % 8].cards.push(card)),
        pickUp,
        accepts,
        limit,
        hasMoves,
        canFinish
    });
    const { piles, canMove, fitsOn, last } = table;
    const cells = piles.filter(pile => pile.type === 'cell');
    const columns = piles.filter(pile => pile.type === 'column');

    // A card moves together with the cards on it, if they are in order.
    function pickUp(pile, card) {
        if (pile.type === 'foundation') return null;
        const run = pile.cards.slice(pile.cards.indexOf(card));
        return run.every((next, i) => i === 0 || fitsOn(next, run[i - 1])) ? run : null;
    }

    function accepts(to, cards) {
        if (to.type === 'cell') return cards.length === 1 && to.cards.length === 0;
        return to.cards.length === 0 || fitsOn(cards[0], last(to));
    }

    // Runs really move one card at a time, through free cells and empty columns.
    function limit(to) {
        const freeCells = cells.filter(pile => pile.cards.length === 0).length;
        const emptyColumns = columns.filter(pile => pile !== to && pile.cards.length === 0).length;
        return (freeCells + 1) * 2 ** emptyColumns;
    }

    function hasMoves() {
        return [...cells, ...columns].some(from => from.cards.length > 0
            && piles.some(to => canMove(from, to, [last(from)])));
    }

    // True once no column has a card sitting on a lower one: the rest is automatic.
    function canFinish() {
        return columns.every(pile =>
            pile.cards.every((card, i) => i === 0 || card.value <= pile.cards[i - 1].value));
    }

    table.newGame();
})();
