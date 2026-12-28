(() => {
    const drawSelect = document.getElementById('draw-count');
    drawSelect.value = JG.storage.get('solitaire.draw') === 3 ? '3' : '1';
    // Only offered when drawing one card, as drawing three needs all three on show.
    const topOnly = document.getElementById('top-only');
    topOnly.checked = JG.storage.get('solitaire.topOnly') === true;

    const table = JG.createCardTable({
        id: 'solitaire',
        piles: [
            { type: 'stock', label: 'Stock', slotText: '↻' },
            { type: 'waste', label: 'Drawn cards' },
            ...JG.cards.suits.map(suit => ({ type: 'foundation', label: `Suit pile for ${suit}`, suit })),
            ...Array.from({ length: 7 }, (_, i) => ({ type: 'column', label: `Column ${i + 1}` }))
        ],
        deal,
        pickUp,
        accepts,
        afterMove: turnOver,
        onClick: clickPile,
        clickTargets,
        hasMoves,
        canFinish,
        finishStep: drawNextPlayable,
        level: () => drawSelect.value,
        onRender
    });
    const { piles, foundations, play, canMove, fitsOn, last } = table;
    const [stock, waste] = piles;
    const columns = piles.filter(pile => pile.type === 'column');

    const drawCount = () => Number(drawSelect.value);

    function deal(cards) {
        let next = 0;
        columns.forEach((column, i) => {
            column.cards = cards.slice(next, next + i + 1);
            next += i + 1;
            for (const card of column.cards) card.faceUp = card === last(column);
        });
        stock.cards = cards.slice(next);
        for (const card of stock.cards) card.faceUp = false;
    }

    // ---- Rules ----

    function pickUp(pile, card) {
        if (!card.faceUp || pile.type === 'stock') return null;
        // Face-up cards in a column are always in order, so they move together.
        if (pile.type === 'column') return pile.cards.slice(pile.cards.indexOf(card));
        return card === last(pile) ? [card] : null;
    }

    function accepts(to, cards) {
        if (to.type !== 'column') return false;
        if (to.cards.length === 0) return cards[0].value === 13;
        return last(to).faceUp && fitsOn(cards[0], last(to));
    }

    function turnOver(from) {
        if (from.type === 'column' && from.cards.length > 0) last(from).faceUp = true;
    }

    // Where a click sends cards: a suit pile, then a column. Moving a whole column
    // to an empty one is left out, as it changes nothing.
    function clickTargets(from, cards) {
        const isWholeColumn = from.type === 'column' && cards.length === from.cards.length;
        return [
            ...(from.type === 'foundation' ? [] : foundations),
            ...columns.filter(pile => pile.cards.length > 0 || !isWholeColumn)
        ];
    }

    // ---- Stock ----

    function clickPile(pile) {
        if (pile !== stock) return false;
        draw();
        return true;
    }

    function draw() {
        if (stock.cards.length + waste.cards.length > 0) play(() => turnStock(drawCount()));
    }

    // Draws cards, or turns the drawn cards back over once the stock is empty.
    function turnStock(count) {
        if (stock.cards.length > 0) {
            const drawn = stock.cards.splice(-count).reverse();
            for (const card of drawn) card.faceUp = true;
            waste.cards.push(...drawn);
        } else {
            stock.cards = waste.cards.reverse();
            waste.cards = [];
            for (const card of stock.cards) card.faceUp = false;
        }
    }

    // Draws until a card can go to its suit pile, all as one move.
    function drawNextPlayable() {
        const isPlayable = card => foundations.some(pile => canMove(waste, pile, [card]));
        if (![...stock.cards, ...waste.cards].some(isPlayable)) return false;
        play(() => {
            do turnStock(1); while (waste.cards.length === 0 || !isPlayable(last(waste)));
        });
        return true;
    }

    function onRender() {
        const isDrawingOne = drawCount() === 1;
        document.getElementById('top-only-label').hidden = !isDrawingOne;
        waste.element.classList.toggle('top-only', isDrawingOne && topOnly.checked);
        labelStock();
    }

    function labelStock() {
        const count = stock.cards.length;
        if (count > 0) last(stock).element.setAttribute('aria-label', `Draw from the stock, ${count} left`);
        stock.slot.setAttribute('aria-label',
            waste.cards.length > 0 ? 'Stock, empty. Turn the drawn cards over' : 'Stock, empty');
        stock.slot.classList.toggle('spent', waste.cards.length === 0);
    }

    // ---- End of the game ----

    // Counts every card in the stock as playable. When drawing three that can miss
    // a stuck game, but it never calls a game stuck while a move remains.
    function hasMoves() {
        const canGo = (from, cards) => piles.some(to => canMove(from, to, cards)
            // Moving a whole column to an empty one achieves nothing.
            && !(from.type === 'column' && to.type === 'column'
                && to.cards.length === 0 && from.cards[0] === cards[0]));
        return [stock, waste].some(pile => pile.cards.some(card => canGo(pile, [card])))
            || foundations.some(pile => pile.cards.length > 0 && canGo(pile, [last(pile)]))
            || columns.some(pile => pile.cards.some(card => card.faceUp && canGo(pile, pickUp(pile, card))));
    }

    // With every column face up, only drawing three can still block a card.
    function canFinish() {
        const allFaceUp = columns.every(pile => pile.cards.every(card => card.faceUp));
        const stockUsed = stock.cards.length + waste.cards.length === 0;
        return allFaceUp && (stockUsed || drawCount() === 1);
    }

    drawSelect.addEventListener('change', () => {
        JG.storage.set('solitaire.draw', drawCount());
        // A game with any easier drawing in it counts as draw one.
        if (drawCount() === 1 || table.moveCount() === 0) table.setLevel(drawSelect.value);
        table.render();
    });

    topOnly.addEventListener('change', () => {
        JG.storage.set('solitaire.topOnly', topOnly.checked);
        onRender();
    });

    table.start();
})();
