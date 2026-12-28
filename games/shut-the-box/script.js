(() => {
    const TILE_COUNT = 9;
    const ONE_DIE_ABOVE = 6; // once every tile above this is shut, one die may be rolled

    const tileArea = document.getElementById('tiles');
    const totalLabel = document.getElementById('total');
    const leftLabel = document.getElementById('left');
    const rollButton = document.getElementById('roll');
    const rollOneButton = document.getElementById('roll-one');

    const dice = JG.dice.createSet(2);
    const diceArea = document.getElementById('dice');
    diceArea.append(...dice.map(die => die.element));

    // state is 'open', 'selected' or 'shut'
    const tiles = Array.from({ length: TILE_COUNT }, (_, i) => {
        const element = document.createElement('button');
        element.type = 'button';
        element.className = 'tile';
        element.textContent = i + 1;
        const tile = { number: i + 1, state: 'open', element };
        element.addEventListener('click', () => toggle(tile));
        return tile;
    });
    tileArea.append(...tiles.map(tile => tile.element));

    let phase = 'roll'; // 'roll', 'choose' tiles, or 'over' when the turn can't go on
    let total = 0; // of the dice

    const game = JG.createDiceGame({
        id: 'shut-the-box',
        newPlayer: () => ({ score: null }), // until their turn is over
        onTurn,
        scoreText: player => player.score ?? '–',
        lowestWins: true,
        soloResult: ({ score }) => (score === 0 ? 'You shut the box!' : `You finished with ${score}.`),
        computerStep,
        render,
        getState: () => ({
            phase,
            total,
            tiles: tiles.map(tile => tile.state),
            dice: JG.dice.getState(dice),
            isOneDie: dice[1].element.hidden
        }),
        setState(state) {
            ({ phase, total } = state);
            tiles.forEach((tile, i) => {
                tile.state = state.tiles[i];
                // The computer picks its tiles again.
                if (!game.isHuman && tile.state === 'selected') tile.state = 'open';
            });
            JG.dice.setState(dice, state.dice);
            dice[1].element.hidden = state.isOneDie;
        }
    });

    // ---- Tiles ----

    const sum = numbers => numbers.reduce((result, number) => result + number, 0);
    const inState = state => tiles.filter(tile => tile.state === state).map(tile => tile.number);
    const leftOpen = () => sum(tiles.filter(tile => tile.state !== 'shut').map(tile => tile.number));

    // Every set of the given numbers that adds up to the target.
    function waysToMake(target, numbers) {
        if (target === 0) return [[]];
        if (target < 0 || numbers.length === 0) return [];
        const [first, ...rest] = numbers;
        return [
            ...waysToMake(target - first, rest).map(way => [first, ...way]),
            ...waysToMake(target, rest)
        ];
    }

    // Whether the tiles picked so far can still reach the total with this one added.
    function canPick(tile) {
        const others = inState('open').filter(number => number !== tile.number);
        return waysToMake(total - sum(inState('selected')) - tile.number, others).length > 0;
    }

    const canRollOne = () => tiles.every(tile => tile.number <= ONE_DIE_ABOVE || tile.state === 'shut');

    // ---- Turns ----

    function onTurn() {
        phase = 'roll';
        total = 0;
        for (const tile of tiles) tile.state = 'open';
        dice[1].element.hidden = false;
    }

    function roll(count) {
        const rolled = dice.slice(0, count);
        dice[1].element.hidden = count === 1;
        JG.dice.throwDice(rolled);
        total = sum(rolled.map(die => die.value));
        if (waysToMake(total, inState('open')).length > 0) {
            phase = 'choose';
            game.say(game.isHuman ? `Shut tiles that add up to ${total}.` : `Rolled ${total}.`);
        } else {
            phase = 'over';
            game.say(`Nothing left adds up to ${total}. ${leftOpen()} left open.`);
        }
        game.update();
    }

    function toggle(tile) {
        tile.state = tile.state === 'selected' ? 'open' : 'selected';
        if (sum(inState('selected')) === total) shutSelected();
        else game.render();
    }

    function shutSelected() {
        for (const tile of tiles) if (tile.state === 'selected') tile.state = 'shut';
        const isBoxShut = leftOpen() === 0;
        phase = isBoxShut ? 'over' : 'roll';
        game.say(isBoxShut ? 'The box is shut!' : '');
        game.update();
    }

    function endTurn() {
        const { player } = game;
        player.score = leftOpen();
        if (game.nextIndex() === 0) game.showResult();
        else game.startTurn(game.nextIndex(), `${player.name} finished with ${player.score}.`);
    }

    // ---- Computer player ----
    // Sets of open tiles are written as bits, so tiles 1 and 3 are 0b101.

    const toBits = numbers => sum(numbers.map(number => 1 << (number - 1)));
    const toNumbers = bits => tiles.map(tile => tile.number).filter(number => bits & (1 << (number - 1)));

    // For every set of open tiles, the average that will be left open with the best play.
    let averageLeft = null;

    function workOutAverages() {
        averageLeft = [0];
        for (let open = 1; open < 1 << TILE_COUNT; open++) {
            const averages = open < 1 << ONE_DIE_ABOVE ? [average(open, 1), average(open, 2)] : [average(open, 2)];
            averageLeft[open] = Math.min(...averages);
        }
    }

    function average(open, diceCount) {
        const numbers = toNumbers(open);
        const after = Array.from({ length: 6 * diceCount + 1 }, (_, roll) => {
            const left = waysToMake(roll, numbers).map(way => averageLeft[open - toBits(way)]);
            return left.length > 0 ? Math.min(...left) : sum(numbers);
        });
        let result = 0;
        for (let first = 1; first <= 6; first++) {
            if (diceCount === 1) result += after[first] / 6;
            else for (let second = 1; second <= 6; second++) result += after[first + second] / 36;
        }
        return result;
    }

    function computerStep() {
        if (phase === 'over') return endTurn();
        if (!averageLeft) workOutAverages();
        const open = toBits(inState('open'));
        if (phase === 'roll') return roll(canRollOne() && average(open, 1) < average(open, 2) ? 1 : 2);

        const leftAfter = way => averageLeft[open - toBits(way)];
        const best = waysToMake(total, inState('open')).reduce((a, b) => (leftAfter(b) < leftAfter(a) ? b : a));
        for (const tile of tiles) if (best.includes(tile.number)) tile.state = 'selected';
        game.render();
        game.think(shutSelected);
    }

    // ---- Drawing ----

    function render() {
        const { isHuman } = game;
        for (const tile of tiles) {
            const { element, state } = tile;
            element.classList.toggle('shut', state === 'shut');
            element.setAttribute('aria-pressed', state === 'selected');
            element.setAttribute('aria-label', `${tile.number}${state === 'shut' ? ', shut' : ''}`);
            element.disabled = !isHuman || phase !== 'choose' || state === 'shut'
                || (state === 'open' && !canPick(tile));
        }
        diceArea.classList.toggle('waiting', phase === 'roll');
        tileArea.classList.toggle('choosing', isHuman && phase === 'choose');
        totalLabel.textContent = total || '–';
        leftLabel.textContent = leftOpen();

        rollButton.textContent = phase === 'over' ? 'End Turn' : 'Roll 2 Dice';
        rollButton.disabled = !isHuman || phase === 'choose';
        rollOneButton.hidden = phase === 'over' || !canRollOne();
        rollOneButton.disabled = rollButton.disabled;
    }

    rollButton.addEventListener('click', () => (phase === 'over' ? endTurn() : roll(2)));
    rollOneButton.addEventListener('click', () => roll(1));

    game.resume();
})();
