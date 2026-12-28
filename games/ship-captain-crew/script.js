(() => {
    const CREW = [6, 5, 4]; // the ship, captain and crew, which must be found in this order
    const ROLLS = 3;
    const ROUNDS_TO_WIN = 3;

    const diceArea = document.getElementById('dice');
    const crewLabels = ['ship', 'captain', 'crew'].map(id => document.getElementById(id));
    const cargoLabel = document.getElementById('cargo');
    const rollsLabel = document.getElementById('rolls-left');
    const rollButton = document.getElementById('roll');
    const bankButton = document.getElementById('bank');

    // state is 'free', or 'kept' for the ship, captain and crew
    const dice = JG.dice.createSet(5);
    diceArea.append(...dice.map(die => die.element));

    let rollsLeft = ROLLS;
    let starter = 0; // who went first this round
    let turnsTaken = 0; // this round

    const game = JG.createDiceGame({
        id: 'ship-captain-crew',
        newPlayer: () => ({ cargo: null }), // this round's cargo, once their turn is over
        onStart: () => { starter = turnsTaken = 0; },
        onTurn,
        scoreNote: player => (player.cargo === null ? 'Cargo: –' : `Cargo: ${player.cargo}`),
        computerStep,
        render,
        getState: () => ({ rollsLeft, starter, turnsTaken, dice: JG.dice.getState(dice) }),
        setState(state) {
            ({ rollsLeft, starter, turnsTaken } = state);
            JG.dice.setState(dice, state.dice);
        }
    });

    const freeDice = () => dice.filter(die => die.state === 'free');
    const found = () => dice.length - freeDice().length;
    const hasCrew = () => found() === CREW.length;
    const cargo = () => (hasCrew() ? freeDice().reduce((total, die) => total + die.value, 0) : 0);

    function onTurn() {
        rollsLeft = ROLLS;
        for (const die of dice) die.state = 'free';
    }

    function roll() {
        const before = found();
        JG.dice.throwDice(freeDice());
        rollsLeft--;
        // Keep whichever of the 6, 5 and 4 are next, in order.
        while (!hasCrew()) {
            const next = freeDice().find(die => die.value === CREW[found()]);
            if (!next) break;
            next.state = 'kept';
        }

        if (hasCrew()) {
            game.say(`${before < CREW.length ? 'Full crew! ' : ''}Cargo of ${cargo()}.`);
        } else {
            const missing = CREW.slice(found());
            game.say(rollsLeft > 0 ? `Still needs a ${missing.join(', then a ')}.` : 'No full crew, so no cargo.');
        }
        game.update();
    }

    function endTurn() {
        const { player } = game;
        player.cargo = cargo();
        turnsTaken++;
        const news = player.cargo > 0
            ? `${player.name} brought home ${player.cargo}.` : `${player.name} brought home nothing.`;
        if (turnsTaken < game.players.length) game.startTurn(game.nextIndex(), news);
        else endRound(news);
    }

    function endRound(news) {
        const best = Math.max(...game.players.map(player => player.cargo));
        const winners = game.players.filter(player => player.cargo === best);
        let result = `Tied on ${best}, so nobody wins the round.`;
        if (best === 0) result = 'Nobody wins the round.';
        else if (winners.length === 1) {
            winners[0].score++;
            result = `${winners[0].name} won the round with ${best}!`;
            if (winners[0].score === ROUNDS_TO_WIN) return game.showResult();
        }

        // Going last is an advantage, so it moves round the table.
        starter = (starter + 1) % game.players.length;
        turnsTaken = 0;
        for (const player of game.players) player.cargo = null;
        game.startTurn(starter, `${news} ${result}`);
    }

    function computerStep() {
        if (rollsLeft === 0 || (hasCrew() && !shouldRollCargo())) endTurn();
        else roll();
    }

    // Two dice average 7, so the computer keeps 8 or more unless it is already beaten.
    function shouldRollCargo() {
        const toBeat = Math.max(0, ...game.players.map(player => player.cargo ?? 0));
        const isLast = turnsTaken === game.players.length - 1;
        if (cargo() < toBeat) return true;
        if (cargo() > toBeat && isLast) return false;
        return cargo() < 8;
    }

    function render() {
        const { isHuman } = game;
        const count = found();
        diceArea.classList.toggle('waiting', rollsLeft === ROLLS);
        for (const { element, state } of dice) element.classList.toggle('kept', state === 'kept');
        crewLabels.forEach((label, i) => { label.textContent = i < count ? '✓' : '–'; });
        cargoLabel.textContent = hasCrew() ? cargo() : '–';
        rollsLabel.textContent = rollsLeft;

        const left = dice.length - count;
        const isOver = rollsLeft === 0;
        rollButton.textContent = isOver ? 'End Turn' : `Roll ${left} Dice`;
        rollButton.disabled = !isHuman;
        bankButton.hidden = isOver || !hasCrew();
        bankButton.textContent = `Keep ${cargo()}`;
        bankButton.disabled = !isHuman;
    }

    rollButton.addEventListener('click', () => (rollsLeft === 0 ? endTurn() : roll()));
    bankButton.addEventListener('click', endTurn);

    game.resume();
})();
