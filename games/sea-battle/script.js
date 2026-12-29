(() => {
    const { randomFleet, isValidFleet, isBeaten, view } = JG.seaBattle;
    const THINK_TIME = 900; // ms before the computer fires

    const message = document.getElementById('message');
    const opponents = document.getElementById('opponents');

    let moves = []; // the cells fired at, with the players taking turns
    let fleets = [null, null]; // the player's ships once placed, and the computer's
    let starter = 1;
    let opponent = ''; // 'easy', 'medium' or 'hard'
    let computerTimer = null;
    let recordNote = '';

    const isKnown = value => [...opponents.options].some(option => option.value === value);
    const saved = JG.storage.get('sea-battle.opponent');
    if (isKnown(saved)) opponents.value = saved;

    const seas = JG.createSeaBattle({
        onFire(cell) { if (canFire()) fire(cell); },
        onReady(fleet) {
            fleets = [fleet, fleets[1]];
            next();
        }
    });

    const turnAt = i => (i % 2 === 0 ? starter : 3 - starter);
    const shotsBy = player => moves.filter((_, i) => turnAt(i) === player);
    const winner = () => [1, 2].find(player => fleets[0] && isBeaten(shotsBy(player), fleets[2 - player])) ?? null;
    const isOver = () => winner() !== null;
    const canFire = () => fleets[0] !== null && !isOver() && turnAt(moves.length) === 1;

    // ---- Playing ----

    // One shot doesn't count as playing, and may only be the computer's.
    const isPlaying = () => moves.length > 1 && !isOver();

    function newGame() {
        if (isPlaying()) JG.records.add('sea-battle', { level: opponent, won: false }); // giving up
        JG.records.start('sea-battle');
        opponent = opponents.value;
        moves = [];
        fleets = [null, randomFleet()];
        recordNote = '';
        next();
    }

    const getState = () => (isOver() ? null : { opponent, starter, moves, fleets });

    function openGame(saved) {
        const [own, other] = saved.fleets;
        if (!isKnown(saved.opponent) || !isValidFleet(other) || (own && !isValidFleet(own))) throw new Error('Not a saved game');
        ({ opponent, starter, moves, fleets } = saved);
        opponents.value = opponent;
        next();
    }

    function fire(cell) {
        moves.push(cell);
        const won = winner();
        if (won !== null) recordNote = JG.records.add('sea-battle', { level: opponent, won: won === 1 });
        next();
    }

    // Draws both seas and gets the next turn going.
    function next() {
        clearTimeout(computerTimer);
        const state = { ...view({ moves, first: starter, fleets }, 1, isOver()), moves, first: starter, seat: 1, canFire: canFire(), isOver: isOver() };
        seas.render(state);
        const news = seas.describe(state, 'Computer');
        if (isOver()) message.textContent = `${news}${winner() === 1 ? 'You' : 'Computer'} won! ${recordNote}`;
        else if (!fleets[0]) message.textContent = 'Place your ships, then press Ready.';
        else message.textContent = `${news}${canFire() ? 'Your turn to fire.' : "Computer's turn."}`;
        if (!isOver() && fleets[0] && !canFire()) computerTimer = setTimeout(fireBack, THINK_TIME);
    }

    // The computer is only told what a person in its place would know.
    function fireBack() {
        const shots = shotsBy(2);
        const { hits, sunk } = JG.seaBattle.report(shots, fleets[0]);
        fire(JG.chooseShot({ shots, hits, sunk: sunk.map(ship => ({ ship, place: fleets[0][ship] })) }, opponent));
    }

    // ---- Controls ----

    // The players take turns at going first.
    JG.onNewGame(document.getElementById('new-game'), isPlaying, () => {
        if (moves.length > 0) starter = 3 - starter;
        newGame();
    });

    // Online games have a page of their own. The one here stays saved.
    if (JG.backend.isAvailable) opponents.append(new Option('Online: invite a friend', 'online'));

    opponents.addEventListener('change', () => {
        if (opponents.value === 'online') {
            opponents.value = opponent;
            location.assign('online.html');
            return;
        }
        if (isPlaying() && !window.confirm('Changing your opponent starts a new game. Leave this one?')) {
            opponents.value = opponent;
            return;
        }
        JG.storage.set('sea-battle.opponent', opponents.value);
        starter = 1;
        newGame();
    });

    JG.storage.keepGame('sea-battle.game', { open: openGame, newGame, getState });
})();
