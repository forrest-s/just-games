(() => {
    const DICE_COUNT = 5;
    const GOAL = 10000;
    const FIRST_BANK = 500; // needed in one turn before a player can bank at all

    // Four or five in a row, best first.
    const STRAIGHTS = [
        { faces: [1, 2, 3, 4, 5], points: 1500 },
        { faces: [2, 3, 4, 5, 6], points: 1500 },
        { faces: [1, 2, 3, 4], points: 750 },
        { faces: [2, 3, 4, 5], points: 750 },
        { faces: [3, 4, 5, 6], points: 750 }
    ];

    // For 1 to 5 dice: the chance that nothing scores, and the average points when something does.
    const BUST_CHANCE = [null, 0.667, 0.444, 0.278, 0.157, 0.077];
    const AVERAGE_GAIN = [null, 75, 90, 120, 215, 383];

    const diceArea = document.getElementById('dice');
    const turnLabel = document.getElementById('turn-points');
    const selectedLabel = document.getElementById('selected-points');
    const rollButton = document.getElementById('roll');
    const bankButton = document.getElementById('bank');

    // state is 'free', 'selected', or 'held' once set aside earlier in the turn
    const dice = JG.dice.createSet(DICE_COUNT, toggle);
    diceArea.append(...dice.map(die => die.element));

    let phase = 'start'; // 'start' of a turn, 'choose' dice, or 'bust'
    let turnPoints = 0; // from dice already set aside this turn
    let finisher = null; // index of the first player to reach the goal

    const game = JG.createDiceGame({
        id: 'ten-thousand',
        onStart: () => { finisher = null; },
        onTurn,
        turnNote: () => (finisher === null ? '' : `Last chance to beat ${format(bestScore())}!`),
        computerStep,
        render,
        getState: () => ({ phase, turnPoints, finisher, dice: JG.dice.getState(dice) }),
        setState(state) {
            ({ phase, turnPoints, finisher } = state);
            JG.dice.setState(dice, state.dice);
            // The computer picks its dice again.
            if (!game.isHuman) for (const die of inState('selected')) die.state = 'free';
        }
    });
    const { say, format } = game;

    // ---- Scoring ----

    // The points in some dice rolled together, and how many of the dice earn them.
    function tally(values) {
        const counts = [1, 2, 3, 4, 5, 6].map(face => values.filter(value => value === face).length);
        let points = 0;
        let used = 0;

        const straight = STRAIGHTS.find(({ faces }) => faces.every(face => counts[face - 1] > 0));
        if (straight) {
            points = straight.points;
            used = straight.faces.length;
            for (const face of straight.faces) counts[face - 1]--; // a die left over can still score
        }

        counts.forEach((count, i) => {
            const face = i + 1;
            const single = { 1: 100, 5: 50 }[face];
            if (count >= 3) points += (face === 1 ? 1000 : face * 100) * 2 ** (count - 3);
            else if (single) points += single * count;
            else return;
            used += count;
        });
        return { points, used };
    }

    // The points for setting these dice aside, or 0 if any of them doesn't score.
    function scoreOf(values) {
        const { points, used } = tally(values);
        return used === values.length ? points : 0;
    }

    const inState = state => dice.filter(die => die.state === state);
    const selectedPoints = () => scoreOf(inState('selected').map(die => die.value));

    // How many dice the next roll uses. Once every die is set aside, they all come back.
    const diceLeft = () => inState('free').length || DICE_COUNT;

    const canBankPoints = points => game.player.score > 0 || points >= FIRST_BANK;

    // ---- Turns ----

    function onTurn() {
        phase = 'start';
        turnPoints = 0;
        for (const die of dice) die.state = 'free';
    }

    function endTurn(news) {
        if (game.nextIndex() === finisher) game.showResult();
        else game.startTurn(game.nextIndex(), news);
    }

    function roll() {
        turnPoints += selectedPoints();
        for (const die of inState('selected')) die.state = 'held';
        const allScored = inState('held').length === DICE_COUNT;
        if (allScored) for (const die of dice) die.state = 'free';

        const rolled = inState('free');
        JG.dice.throwDice(rolled);

        if (tally(rolled.map(die => die.value)).points === 0) {
            phase = 'bust';
            say(turnPoints > 0 ? `Nothing scores! ${format(turnPoints)} points lost.` : 'Nothing scores!');
            turnPoints = 0;
        } else {
            phase = 'choose';
            say((allScored ? 'All five scored, so all five are back. ' : '')
                + (game.isHuman ? 'Pick the dice to score.' : ''));
        }
        game.update();
    }

    function bank() {
        const { player } = game;
        const points = turnPoints + selectedPoints();
        player.score += points;
        if (player.score >= GOAL && finisher === null) finisher = game.current;
        endTurn(`${player.name} banked ${format(points)}.`);
    }

    function toggle(die) {
        die.state = die.state === 'selected' ? 'free' : 'selected';
        say(hint());
        game.render();
    }

    // Explains why the player can't roll or bank yet.
    function hint() {
        if (inState('selected').length === 0) return 'Pick the dice to score.';
        const points = selectedPoints();
        if (points === 0) return 'Every die you pick has to score.';
        if (!canBankPoints(turnPoints + points)) return `You need ${FIRST_BANK} in one turn for your first bank.`;
        return '';
    }

    const bestScore = () => Math.max(...game.players.map(player => player.score));

    // ---- Computer player ----

    function computerStep() {
        if (phase === 'start') return roll();
        if (phase === 'bust') return endTurn('Computer scored nothing.');
        const play = choosePlay();
        for (const die of play.dice) die.state = 'selected';
        game.render();
        game.think(play.shouldBank ? bank : roll);
    }

    // Tries every set of dice that scores, and compares banking with rolling once more.
    function choosePlay() {
        const free = inState('free');
        let best = null;
        for (let choice = 1; choice < 2 ** free.length; choice++) {
            const picked = free.filter((_, i) => choice & (1 << i));
            const points = scoreOf(picked.map(die => die.value));
            if (points === 0) continue;

            const total = turnPoints + points;
            const left = free.length - picked.length || DICE_COUNT;
            const rollValue = (1 - BUST_CHANCE[left]) * (total + AVERAGE_GAIN[left]);
            const bankValue = computerBankValue(total);
            const value = Math.max(rollValue, bankValue);
            if (best === null || value > best.value) {
                best = { value, dice: picked, shouldBank: bankValue >= rollValue };
            }
        }
        return best;
    }

    function computerBankValue(total) {
        if (!canBankPoints(total)) return -1;
        const { score } = game.player;
        // Always worth banking, and the more points the better.
        const finishValue = GOAL * 10 + total;
        // On the last turn, only a winning score is worth banking.
        if (finisher !== null) return score + total > bestScore() ? finishValue : -1;
        return score + total >= GOAL ? finishValue : total;
    }

    // ---- Drawing ----

    function render() {
        const { isHuman } = game;
        const points = selectedPoints();
        const total = turnPoints + points;

        diceArea.classList.toggle('waiting', phase === 'start');
        for (const { element, state } of dice) {
            element.classList.toggle('held', state === 'held');
            element.setAttribute('aria-pressed', state === 'selected');
            element.disabled = !isHuman || phase !== 'choose' || state === 'held';
        }

        turnLabel.textContent = format(turnPoints);
        selectedLabel.textContent = format(points);

        const left = diceLeft();
        if (phase === 'bust') rollButton.textContent = 'End Turn';
        else if (phase === 'choose' && points > 0) rollButton.textContent = `Roll ${left} ${left === 1 ? 'Die' : 'Dice'}`;
        else rollButton.textContent = 'Roll';
        rollButton.disabled = !isHuman || (phase === 'choose' && points === 0);

        const canBank = phase === 'choose' && points > 0 && canBankPoints(total);
        bankButton.textContent = canBank ? `Bank ${format(total)}` : 'Bank';
        bankButton.disabled = !isHuman || !canBank;
    }

    // ---- Buttons ----

    rollButton.addEventListener('click', () => {
        if (phase !== 'bust') return roll();
        endTurn(`${game.player.name} scored nothing.`);
    });
    bankButton.addEventListener('click', bank);

    game.resume();
})();
