(() => {
    const GOAL = 100;

    const turnLabel = document.getElementById('turn-points');
    const rollButton = document.getElementById('roll');
    const bankButton = document.getElementById('bank');

    const dice = JG.dice.createSet(1);
    const [die] = dice;
    const diceArea = document.getElementById('dice');
    diceArea.append(die.element);

    let phase = 'start'; // 'start' of a turn, 'rolled', or 'bust'
    let turnPoints = 0;

    const game = JG.createDiceGame({
        id: 'pig',
        onTurn,
        computerStep,
        render,
        getState: () => ({ phase, turnPoints, dice: JG.dice.getState(dice) }),
        setState(state) {
            ({ phase, turnPoints } = state);
            JG.dice.setState(dice, state.dice);
        }
    });

    function onTurn() {
        phase = 'start';
        turnPoints = 0;
    }

    function roll() {
        JG.dice.throwDice(dice);
        if (die.value === 1) {
            phase = 'bust';
            game.say(turnPoints > 0 ? `Rolled a 1! ${turnPoints} points lost.` : 'Rolled a 1!');
            turnPoints = 0;
        } else {
            phase = 'rolled';
            turnPoints += die.value;
            game.say(`Rolled a ${die.value}.`);
        }
        game.update();
    }

    function bank() {
        const { player } = game;
        player.score += turnPoints;
        if (player.score >= GOAL) game.showResult();
        else game.startTurn(game.nextIndex(), `${player.name} banked ${turnPoints}.`);
    }

    const endTurn = () => game.startTurn(game.nextIndex(), `${game.player.name} scored nothing.`);

    function computerStep() {
        if (phase === 'bust') return endTurn();
        if (phase === 'rolled' && turnPoints >= computerTarget()) return bank();
        roll();
    }

    // How many points the computer wants before banking. It takes more risks when behind,
    // and goes for the win once either side is close.
    function computerTarget() {
        const { score } = game.player;
        const rival = Math.max(...game.players.filter(player => player !== game.player).map(player => player.score));
        const toWin = GOAL - score;
        if (Math.max(score, rival) >= 71) return toWin;
        return Math.min(toWin, 21 + Math.round((rival - score) / 8));
    }

    function render() {
        const { isHuman } = game;
        diceArea.classList.toggle('waiting', phase === 'start');
        turnLabel.textContent = turnPoints;
        rollButton.textContent = phase === 'bust' ? 'End Turn' : 'Roll';
        rollButton.disabled = !isHuman;
        bankButton.textContent = turnPoints > 0 ? `Bank ${turnPoints}` : 'Bank';
        bankButton.disabled = !isHuman || turnPoints === 0;
    }

    rollButton.addEventListener('click', () => (phase === 'bust' ? endTurn() : roll()));
    bankButton.addEventListener('click', bank);

    game.resume();
})();
