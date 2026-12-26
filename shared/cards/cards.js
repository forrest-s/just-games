// Card data and card elements, shared by every card game.
JG.cards = {
    suits: ['hearts', 'spades', 'diamonds', 'clubs'],
    ranks: ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'],
    // \uFE0E stops phones from drawing the suits as emoji.
    symbols: { hearts: '♥\uFE0E', spades: '♠\uFE0E', diamonds: '♦\uFE0E', clubs: '♣\uFE0E' },
    rankNames: { A: 'Ace', J: 'Jack', Q: 'Queen', K: 'King' },

    // Returns a new, unshuffled deck of { rank, suit }. Jokers have no suit.
    createDeck({ jokers = 0 } = {}) {
        const deck = this.suits.flatMap(suit => this.ranks.map(rank => ({ rank, suit })));
        for (let i = 0; i < jokers; i++) deck.push({ rank: 'Joker', suit: null });
        return deck;
    },

    shuffle(array) {
        for (let i = array.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [array[i], array[j]] = [array[j], array[i]];
        }
        return array;
    },

    name({ rank, suit }) {
        const rankName = this.rankNames[rank] ?? rank;
        return suit ? `${rankName} of ${suit}` : rankName;
    },

    // Builds a card element. Its look comes from cards.css and the chosen deck,
    // so switching decks never needs a re-render.
    createElement(card, { tag = 'div', faceUp = false } = {}) {
        const element = document.createElement(tag);
        element.className = 'card';
        if (tag === 'button') element.type = 'button';

        const back = document.createElement('span');
        back.className = 'card-back';

        const face = document.createElement('span');
        face.className = 'card-face';
        if (card.suit) face.dataset.suit = card.suit;
        const rank = document.createElement('span');
        rank.className = 'card-rank';
        rank.textContent = card.suit ? card.rank : 'Joker';
        const symbol = document.createElement('span');
        symbol.className = 'card-symbol';
        symbol.textContent = card.suit ? this.symbols[card.suit] : '★';
        const cornerSuit = document.createElement('span');
        cornerSuit.className = 'card-corner-suit';
        cornerSuit.textContent = symbol.textContent;
        face.append(rank, cornerSuit, symbol);

        element.append(back, face);
        this.setFaceUp(element, card, faceUp);
        return element;
    },

    setFaceUp(element, card, faceUp) {
        element.classList.toggle('face-up', faceUp);
        element.setAttribute('aria-label', faceUp ? this.name(card) : 'Face-down card');
    }
};
