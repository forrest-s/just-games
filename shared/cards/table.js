// The table for solitaire-style games: piles of cards you move by dragging,
// clicking or keyboard, with undo, restart, automatic finishing and winning.
// A game supplies its piles and rules, then calls start(); see games/freecell/script.js.
//
// The page needs elements with these ids: board, message, move-counter, new-game,
// restart, undo, win-dialog and win-moves, plus finish if the game can finish itself, and
// time to show a clock.
//
// options:
//   id              the game's id, used to save it
//   piles           [{ type, label, suit, slotText }] in board order. Types are up to the
//                   game, except 'foundation' (needs `suit`), which is handled here.
//   deal(cards)     puts the shuffled cards into piles; set card.faceUp = false to hide one
//   pickUp(pile, card)  the cards that move when `card` is picked up, or null
//   accepts(to, cards)  whether a pile that isn't a foundation takes these cards
//   hasMoves()      false when the player is stuck
// optional:
//   createDeck()    the cards to play with, if not one standard deck
//   isWon()         if winning isn't filling every foundation
//   canFinish()     true when the rest of the game can be played automatically
//   limit(to)       the most cards that can move to a pile at once
//   afterMove(from) runs after cards leave `from`, e.g. to turn over the next one
//   onClick(pile)   return true if the game handled a click on this pile itself
//   clickTargets(from, cards)  makes one click move cards, instead of picking them up for
//                   a second click: returns the piles to try, best first. Cards that
//                   would move are highlighted on hover.
//   doubleClickTarget(from, cards, to)  with one-click moves, the pile a double click sends
//                   cards to instead of `to`, where the first click put them, if any
//   finishStep()    when no card can go to a foundation, plays a move that helps,
//                   or returns false if there is none
//   onRender()      runs after the table is drawn
//   level()         the level to keep records under, if the game has them
//   resultValues()  more results for the records, besides the time and moves of a win
JG.createCardTable = options => {
    const DRAG_DISTANCE = 6; // px the pointer must travel before a click becomes a drag
    const DOUBLE_CLICK = 400; // ms within which a second click in the same place is a double
    const FINISH_STEP = 70; // ms between cards when finishing automatically

    const board = document.getElementById('board');
    const message = document.getElementById('message');
    const moveCounter = document.getElementById('move-counter');
    const undoButton = document.getElementById('undo');
    const restartButton = document.getElementById('restart');
    const finishButton = document.getElementById('finish');
    const winDialog = document.getElementById('win-dialog');

    const piles = options.piles.map(createPile);
    const foundations = piles.filter(pile => pile.type === 'foundation');
    board.append(...piles.map(pile => pile.element));
    board.classList.toggle('one-click', Boolean(options.clickTargets));

    let deck = []; // the shuffled deck, kept so the game can be restarted
    let history = []; // the state of every pile before each move
    let selected = null; // { pile, cards } picked up by clicking
    let pointer = null; // { x, y } over the board, for highlighting with one-click moves
    let highlighted = []; // the cards a click would move
    let lastSend = null; // { from, cards, to, time, x, y } the last one-click move
    let drag = null; // { pile, cards, startX, startY, active }
    let ignoreClick = false; // set when a drag ends, as the browser may also send a click
    let finishTimer = null;
    let level; // the records this game counts towards
    let isTimed = true; // false for a game saved before there were clocks
    const timer = JG.timer.create(document.getElementById('time'));

    // ---- Setup ----

    function createPile({ type, label, suit = null, slotText = '' }) {
        const element = document.createElement('div');
        element.className = `pile ${type}`;
        const slot = document.createElement('button');
        slot.type = 'button';
        slot.className = 'slot';
        slot.setAttribute('aria-label', `${label}, empty`);
        slot.textContent = suit ? JG.cards.symbols[suit] : slotText;
        element.append(slot);
        return { type, suit, element, slot, cards: [] };
    }

    function createCard({ rank, suit }) {
        return {
            rank,
            suit,
            value: JG.cards.ranks.indexOf(rank) + 1,
            isRed: suit === 'hearts' || suit === 'diamonds',
            faceUp: true,
            element: JG.cards.createElement({ rank, suit }, { tag: 'button', faceUp: true })
        };
    }

    function newGame() {
        const note = history.length > 0 && !isWon() ? addRecord(false) : '';
        deck = JG.cards.shuffle(options.createDeck?.() ?? JG.cards.createDeck()).map(createCard);
        restart();
        // Giving up can still set a record, such as fewest cards left.
        if (note.includes('New record')) message.textContent = note;
    }

    function addRecord(won) {
        const values = { ...options.resultValues?.() };
        if (won) {
            values.moves = history.length;
            if (isTimed) values.time = timer.elapsed;
        }
        return JG.records.add(options.id, { level, won, values });
    }

    function restart() {
        stopFinishing();
        history = [];
        selected = null;
        lastSend = null;
        drag = null;
        level = options.level?.();
        isTimed = true;
        JG.records.start(options.id);
        timer.reset();
        for (const pile of piles) pile.cards = [];
        for (const card of deck) card.faceUp = true;
        options.deal(deck);
        render();
    }

    // ---- Saving ----

    // Carries on with the saved game, or deals a new one.
    function start() {
        JG.storage.keepGame(`${options.id}.game`, { open, newGame, getState });
    }

    // What every pile holds, to go back to later.
    const snapshot = () => piles.map(pile => pile.cards.map(card => ({ card, faceUp: card.faceUp })));

    function goBackTo(state) {
        state.forEach((cards, i) => {
            piles[i].cards = cards.map(({ card, faceUp }) => {
                card.faceUp = faceUp;
                return card;
            });
        });
    }

    // Undo needs every earlier state, so cards are saved as their place in the deck,
    // made negative when face down. Places start from 1, as 0 can't be negative.
    function getState() {
        if (isWon()) return null;
        const places = new Map(deck.map((card, i) => [card, i + 1]));
        const pack = state => state.map(cards =>
            cards.map(({ card, faceUp }) => (faceUp ? places.get(card) : -places.get(card))));
        return {
            deck: deck.map(({ rank, suit }) => ({ rank, suit })),
            piles: pack(snapshot()),
            history: history.map(pack),
            level,
            elapsed: isTimed ? timer.elapsed : null
        };
    }

    function open(saved) {
        deck = saved.deck.map(createCard);
        const unpack = state => state.map(cards => cards.map(place => {
            const card = deck[Math.abs(place) - 1];
            if (!card) throw new Error('Unknown card');
            return { card, faceUp: place > 0 };
        }));
        history = saved.history.map(unpack);
        goBackTo(unpack(saved.piles));
        level = saved.level ?? options.level?.();
        isTimed = typeof saved.elapsed === 'number';
        timer.reset(saved.elapsed ?? 0);
        if (history.length > 0) timer.start();
        render();
    }

    // ---- Rules shared by every game ----

    const last = pile => pile.cards[pile.cards.length - 1];

    // Column order: one rank lower, on the other colour.
    const fitsOn = (card, target) => card.isRed !== target.isRed && card.value === target.value - 1;

    const foundationFor = card => foundations.find(pile => pile.suit === card.suit);

    const limit = to => options.limit?.(to) ?? Infinity;

    // Whether the cards may be placed there, ignoring how many can move at once.
    function accepts(to, cards) {
        if (to.type !== 'foundation') return options.accepts(to, cards);
        const [card] = cards;
        return cards.length === 1 && to.suit === card.suit && card.value === to.cards.length + 1;
    }

    const canMove = (from, to, cards) =>
        from !== to && accepts(to, cards) && cards.length <= limit(to);

    const isWon = () => options.isWon?.() ?? foundations.every(pile => pile.cards.length === 13);

    // ---- Moves ----

    // Runs any change to the piles as one move that can be undone.
    function play(change) {
        history.push(snapshot());
        timer.start();
        change();
        selected = null;
        render();
        if (isWon()) {
            stopFinishing();
            timer.stop();
            document.getElementById('win-moves').textContent = history.length;
            JG.records.show(winDialog, addRecord(true));
            winDialog.showModal();
        }
    }

    function move(from, to, count) {
        play(() => {
            to.cards.push(...from.cards.splice(-count));
            options.afterMove?.(from);
        });
    }

    // Tries a move the player asked for, and explains a run that is too long.
    function tryMove(from, to, cards) {
        // Any suit pile will do as a target: the card goes to its own.
        if (to.type === 'foundation') to = foundationFor(cards[0]);
        if (canMove(from, to, cards)) {
            move(from, to, cards.length);
            return true;
        }
        if (from !== to && accepts(to, cards)) {
            const most = limit(to);
            message.textContent = `You can only move ${most} ${most === 1 ? 'card' : 'cards'} there right now. `
                + 'Empty a free cell or column to move more.';
        }
        return false;
    }

    function undo() {
        if (history.length === 0 || finishTimer !== null) return;
        lastSend = null;
        goBackTo(history.pop());
        selected = null;
        render();
    }

    function finish() {
        if (finishTimer !== null) return;
        finishTimer = setInterval(() => {
            const from = piles.find(pile => pile.type !== 'foundation' && pile.cards.length > 0
                && last(pile).faceUp && accepts(foundationFor(last(pile)), [last(pile)]));
            if (from) move(from, foundationFor(last(from)), 1);
            else if (!options.finishStep?.()) stopFinishing();
        }, FINISH_STEP);
        render();
    }

    function stopFinishing() {
        clearInterval(finishTimer);
        finishTimer = null;
    }

    // ---- Drawing ----

    function render() {
        const focused = document.activeElement;
        for (const pile of piles) {
            const hidden = pile.cards.filter(card => !card.faceUp).length;
            pile.element.style.setProperty('--pile-down', hidden);
            pile.element.style.setProperty('--pile-up', pile.cards.length - hidden);
            // With one-click moves, the only empty space worth clicking is the stock.
            const isUseful = !options.clickTargets || pile.type === 'stock';
            pile.slot.tabIndex = pile.cards.length === 0 && isUseful ? 0 : -1;

            // Each card's place depends on how many of each kind lie beneath it.
            let down = 0;
            let up = 0;
            for (const card of pile.cards) {
                const movable = options.pickUp(pile, card) !== null;
                JG.cards.setFaceUp(card.element, card, card.faceUp);
                card.element.style.setProperty('--down', down);
                card.element.style.setProperty('--up', up);
                card.element.classList.toggle('movable', movable);
                card.element.tabIndex = movable || card === last(pile) ? 0 : -1;
                if (card.faceUp) up++;
                else down++;
            }
            pile.element.replaceChildren(pile.slot, ...pile.cards.map(card => card.element));
        }
        // Moving an element in the page drops its focus, so give it back.
        if (board.contains(focused)) focused.focus({ preventScroll: true });

        moveCounter.textContent = history.length;
        undoButton.disabled = restartButton.disabled = history.length === 0;
        if (finishButton) finishButton.hidden = finishTimer !== null || isWon() || !options.canFinish();
        resetMessage();
        renderSelection();
        updateHighlight();
        options.onRender?.();
    }

    // Clears any message, except that being stuck stays on show.
    function resetMessage() {
        message.textContent = isWon() || options.hasMoves()
            ? '' : 'No moves left. Undo, restart or start a new game.';
    }

    function renderSelection() {
        if (options.clickTargets) return;
        for (const card of deck) {
            const isSelected = selected !== null && selected.cards.includes(card);
            card.element.classList.toggle('selected', isSelected);
            card.element.setAttribute('aria-pressed', isSelected);
        }
    }

    // ---- Highlighting, for games with one-click moves ----

    function updateHighlight() {
        if (!options.clickTargets || drag?.active) return;
        const focused = document.activeElement;
        const target = pointer ? document.elementFromPoint(pointer.x, pointer.y)
            : board.contains(focused) && focused.matches(':focus-visible') ? focused : null;
        const { pile, card } = find(target);
        const cards = (finishTimer === null && card && options.pickUp(pile, card)) || [];
        for (const { element } of highlighted) element.classList.remove('selected');
        for (const { element } of cards) element.classList.add('selected');
        highlighted = cards;
    }

    board.addEventListener('pointermove', event => {
        pointer = { x: event.clientX, y: event.clientY };
        updateHighlight();
    });
    board.addEventListener('pointerleave', () => {
        pointer = null;
        updateHighlight();
    });
    // Keyboard players see the same highlight on the focused card.
    board.addEventListener('focusin', event => {
        if (event.target.matches(':focus-visible')) pointer = null;
        updateHighlight();
    });
    board.addEventListener('focusout', updateHighlight);

    // ---- Clicking (also covers keyboard and tapping) ----

    function find(target) {
        const pile = piles.find(candidate => candidate.element.contains(target));
        const card = pile?.cards.find(candidate => candidate.element.contains(target));
        return { pile, card };
    }

    board.addEventListener('click', event => {
        // Keyboard clicks have a detail of 0 and never follow a drag.
        if (ignoreClick && event.detail !== 0) {
            ignoreClick = false;
            return;
        }
        if (finishTimer !== null) return;
        resetMessage();
        const { pile, card } = find(event.target);
        const previous = selected;
        selected = null;

        const hadFocus = pile?.element.contains(document.activeElement);
        if (pile && options.onClick?.(pile)) {
            // Keep focus on the pile, so a keyboard player can click it again.
            if (hadFocus) (last(pile)?.element ?? pile.slot).focus({ preventScroll: true });
            return renderSelection();
        }

        if (options.clickTargets) {
            if (isDoubleClick(event)) return redirect();
            const cards = card && options.pickUp(pile, card);
            const to = cards && send(pile, cards);
            lastSend = to
                ? { from: pile, cards, to, time: event.timeStamp, x: event.clientX, y: event.clientY }
                : null;
            return;
        }

        if (previous && pile) {
            const clickedAgain = card === previous.cards[0];
            const target = clickedAgain ? foundationFor(card) : pile;
            const before = message.textContent;
            if (target && tryMove(previous.pile, target, previous.cards)) return;
            // Put the cards down after a second click that can't send them up,
            // or once the player has been told why they can't move there.
            if (clickedAgain || message.textContent !== before) return renderSelection();
        }

        const cards = card && options.pickUp(pile, card);
        if (cards) selected = { pile, cards };
        renderSelection();
    });

    // Moves cards to the best place that takes them and returns it, or says why they can't move.
    function send(from, cards) {
        const targets = options.clickTargets(from, cards);
        const to = targets.find(pile => canMove(from, pile, cards))
            ?? targets.find(pile => from !== pile && accepts(pile, cards));
        if (to) return tryMove(from, to, cards) ? to : null;
        if (options.hasMoves()) message.textContent = `${JG.cards.name(cards[0])} has nowhere to go right now.`;
        return null;
    }

    // The first click has already moved the cards, so this goes by place, not by card.
    function isDoubleClick(event) {
        return lastSend !== null && event.detail !== 0
            && event.timeStamp - lastSend.time < DOUBLE_CLICK
            && Math.hypot(event.clientX - lastSend.x, event.clientY - lastSend.y) < DRAG_DISTANCE;
    }

    // Swaps the first click's move for the double click's, as a single move. If the game
    // has none, the second click does nothing, so it can't move the card underneath.
    function redirect() {
        const { from, cards, to } = lastSend;
        lastSend = null;
        const target = options.doubleClickTarget?.(from, cards, to);
        if (!target) return;
        undo();
        move(from, target, cards.length);
    }

    // ---- Dragging ----

    board.addEventListener('pointerdown', event => {
        ignoreClick = false;
        if (!event.isPrimary || event.button !== 0 || finishTimer !== null) return;
        const { pile, card } = find(event.target);
        const cards = card && options.pickUp(pile, card);
        if (cards) drag = { pile, cards, startX: event.clientX, startY: event.clientY, active: false };
    });

    window.addEventListener('pointermove', event => {
        if (!drag || !event.isPrimary) return;
        const x = event.clientX - drag.startX;
        const y = event.clientY - drag.startY;
        if (!drag.active) {
            if (Math.hypot(x, y) < DRAG_DISTANCE) return;
            drag.active = true;
            drag.cards[0].element.setPointerCapture(event.pointerId);
            selected = null;
            resetMessage();
            renderSelection();
            for (const card of drag.cards) card.element.classList.add('dragging');
        }
        for (const card of drag.cards) card.element.style.transform = `translate(${x}px, ${y}px)`;
    });

    window.addEventListener('pointerup', event => {
        if (event.isPrimary) endDrag(true);
    });
    window.addEventListener('pointercancel', event => {
        if (event.isPrimary) endDrag(false);
    });

    function endDrag(drop) {
        const ended = drag;
        drag = null;
        if (!ended?.active) return;
        ignoreClick = true;
        const targets = drop ? pilesUnder(ended.cards[0].element) : [];
        for (const { element } of ended.cards) {
            element.classList.remove('dragging');
            element.style.transform = '';
        }
        // Dropped mostly over where it came from: put it back.
        for (const to of targets) {
            if (to === ended.pile || tryMove(ended.pile, to, ended.cards)) break;
        }
    }

    // Piles the dragged card overlaps, most overlapped first, so drops needn't be exact.
    function pilesUnder(element) {
        const card = element.getBoundingClientRect();
        return piles
            .map(pile => {
                const rect = pile.element.getBoundingClientRect();
                const width = Math.min(card.right, rect.right) - Math.max(card.left, rect.left);
                const height = Math.min(card.bottom, rect.bottom) - Math.max(card.top, rect.top);
                return { pile, area: Math.max(0, width) * Math.max(0, height) };
            })
            .filter(({ area }) => area > 0)
            .sort((a, b) => b.area - a.area)
            .map(({ pile }) => pile);
    }

    // ---- Buttons and shortcuts ----

    // A stuck game can go without asking.
    JG.onNewGame(document.getElementById('new-game'), () => history.length > 0 && !isWon() && options.hasMoves(), newGame);
    restartButton.addEventListener('click', restart);
    undoButton.addEventListener('click', undo);
    finishButton?.addEventListener('click', finish);
    winDialog.addEventListener('close', newGame);

    document.addEventListener('keydown', event => {
        if (winDialog.open || drag?.active) return;
        if (event.key === 'Escape' && selected) {
            selected = null;
            renderSelection();
        } else if ((event.ctrlKey || event.metaKey) && !event.shiftKey && event.key.toLowerCase() === 'z') {
            event.preventDefault();
            undo();
        }
    });

    return {
        piles, foundations, start, newGame, render, play, move, canMove, fitsOn, last,
        moveCount: () => history.length,
        setLevel: to => { level = to; },
        say: text => { message.textContent = text; }
    };
};
