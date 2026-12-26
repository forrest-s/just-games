(() => {
    const GOAL = 10000;
    const FIRST_BANK = 500; // needed in one turn before a player can bank at all
    const THINK_TIME = 1100; // ms between the computer's steps

    // For 1 to 6 dice: the chance that nothing scores, and the average points when something does.
    const BUST_CHANCE = [null, 0.667, 0.444, 0.278, 0.157, 0.077, 0.023];
    const AVERAGE_GAIN = [null, 75, 90, 120, 170, 245, 420];

    const setup = document.getElementById('setup');
    const game = document.getElementById('game');
    const opponents = document.getElementById('opponents');
    const scoreboard = document.getElementById('scoreboard');
    const message = document.getElementById('message');
    const diceArea = document.getElementById('dice');
    const turnLabel = document.getElementById('turn-points');
    const selectedLabel = document.getElementById('selected-points');
    const rollButton = document.getElementById('roll');
    const bankButton = document.getElementById('bank');
    const winDialog = document.getElementById('win-dialog');

    // state is 'free', 'selected', or 'held' once set aside earlier in the turn
    const dice = Array.from({ length: 6 }, (_, i) => {
        const die = { value: i + 1, state: 'free', element: JG.dice.createElement(i + 1, { tag: 'button' }) };
        die.element.addEventListener('click', () => toggle(die));
        return die;
    });
    diceArea.append(...dice.map(die => die.element));

    let players = []; // { name, isComputer, score }
    let current = 0;
    let phase = 'start'; // 'start' of a turn, 'choose' dice, or 'bust'
    let turnPoints = 0; // from dice already set aside this turn
    let finisher = null; // index of the first player to reach the goal
    let computerTimer = null;

    const format = points => points.toLocaleString('en-US');

    // ---- Scoring ----

    // The points in some dice rolled together, and how many of the dice earn them.
    function tally(values) {
        const counts = [1, 2, 3, 4, 5, 6].map(face => values.filter(value => value === face).length);
        const isStraight = counts.every(count => count === 1);
        const isThreePairs = counts.filter(count => count === 2).length === 3;
        if (isStraight || isThreePairs) return { points: 1500, used: 6 };

        let points = 0;
        let used = 0;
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

    // How many dice the next roll uses. Once all six are set aside, all six come back.
    const diceLeft = () => inState('free').length || 6;

    const canBankPoints = points => players[current].score > 0 || points >= FIRST_BANK;

    // ---- Turns ----

    function startGame() {
        const choice = opponents.value;
        JG.storage.set('ten-thousand.players', choice);
        const names = choice === 'computer'
            ? ['You', 'Computer']
            : ['Player One', 'Player Two', 'Player Three', 'Player Four'].slice(0, Number(choice));
        players = names.map(name => ({ name, isComputer: name === 'Computer', score: 0 }));
        finisher = null;
        setup.hidden = true;
        game.hidden = false;
        startTurn(0, '');
        rollButton.focus();
    }

    function backToSetup() {
        clearTimeout(computerTimer);
        setup.hidden = false;
        game.hidden = true;
    }

    function startTurn(player, news) {
        current = player;
        phase = 'start';
        turnPoints = 0;
        for (const die of dice) die.state = 'free';

        const { name } = players[current];
        const turn = name === 'You' ? 'Your turn.' : `${name}'s turn.`;
        const last = finisher === null ? '' : ` Last chance to beat ${format(bestScore())}!`;
        message.textContent = `${news} ${turn}${last}`.trim();
        render();
        queueComputer();
    }

    function endTurn(news) {
        const next = (current + 1) % players.length;
        if (next === finisher) showResult();
        else startTurn(next, news);
    }

    function roll() {
        turnPoints += selectedPoints();
        for (const die of inState('selected')) die.state = 'held';
        const allScored = inState('held').length === 6;
        if (allScored) for (const die of dice) die.state = 'free';

        const rolled = inState('free');
        for (const die of rolled) {
            die.value = JG.dice.roll();
            JG.dice.setValue(die.element, die.value);
            JG.dice.animate(die.element);
        }

        if (tally(rolled.map(die => die.value)).points === 0) {
            phase = 'bust';
            message.textContent = turnPoints > 0
                ? `Nothing scores! ${format(turnPoints)} points lost.` : 'Nothing scores!';
            turnPoints = 0;
        } else {
            phase = 'choose';
            message.textContent = allScored ? 'All six scored, so all six are back. ' : '';
            if (!players[current].isComputer) message.textContent += 'Pick the dice to score.';
        }
        render();
        queueComputer();
    }

    function bank() {
        const player = players[current];
        const points = turnPoints + selectedPoints();
        player.score += points;
        if (player.score >= GOAL && finisher === null) finisher = current;
        endTurn(`${player.name} banked ${format(points)}.`);
    }

    function toggle(die) {
        die.state = die.state === 'selected' ? 'free' : 'selected';
        message.textContent = hint();
        render();
    }

    // Explains why the player can't roll or bank yet.
    function hint() {
        if (inState('selected').length === 0) return 'Pick the dice to score.';
        const points = selectedPoints();
        if (points === 0) return 'Every die you pick has to score.';
        if (!canBankPoints(turnPoints + points)) return `You need ${FIRST_BANK} in one turn for your first bank.`;
        return '';
    }

    const bestScore = () => Math.max(...players.map(player => player.score));

    function showResult() {
        const winners = players.filter(player => player.score === bestScore()).map(player => player.name);
        let result = `${winners.join(' and ')} won!`;
        if (winners.length > 1) result = `${winners.join(' and ')} tied!`;
        document.getElementById('result').textContent = result;
        document.getElementById('final-scores').textContent =
            players.map(player => `${player.name}: ${format(player.score)}`).join(', ');
        render();
        winDialog.showModal();
    }

    // ---- Computer player ----

    function queueComputer() {
        clearTimeout(computerTimer);
        if (!players[current].isComputer) return;
        computerTimer = setTimeout(() => {
            if (phase === 'start') return roll();
            if (phase === 'bust') return endTurn('Computer scored nothing.');
            const play = choosePlay();
            for (const die of play.dice) die.state = 'selected';
            render();
            computerTimer = setTimeout(play.shouldBank ? bank : roll, THINK_TIME);
        }, THINK_TIME);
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
            const left = free.length - picked.length || 6;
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
        const { score } = players[current];
        // Always worth banking, and the more points the better.
        const finishValue = GOAL * 10 + total;
        // On the last turn, only a winning score is worth banking.
        if (finisher !== null) return score + total > bestScore() ? finishValue : -1;
        return score + total >= GOAL ? finishValue : total;
    }

    // ---- Drawing ----

    function render() {
        scoreboard.replaceChildren(...players.map((player, i) => {
            const item = document.createElement('li');
            if (i === current) item.setAttribute('aria-current', 'true');
            const score = document.createElement('strong');
            score.textContent = format(player.score);
            item.append(player.name, score);
            return item;
        }));

        const isHuman = !players[current].isComputer;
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

    const savedPlayers = JG.storage.get('ten-thousand.players');
    if ([...opponents.options].some(option => option.value === savedPlayers)) opponents.value = savedPlayers;

    document.getElementById('start').addEventListener('click', startGame);
    document.getElementById('new-game').addEventListener('click', backToSetup);
    rollButton.addEventListener('click', () => {
        if (phase !== 'bust') return roll();
        const { name } = players[current];
        endTurn(`${name} scored nothing.`);
    });
    bankButton.addEventListener('click', bank);
    winDialog.addEventListener('close', backToSetup);
})();
