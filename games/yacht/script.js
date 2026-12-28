(() => {
    const ROLLS = 3;
    const BONUS_GOAL = 63; // points in the number boxes that earn the bonus
    const BONUS = 35;

    const sum = values => values.reduce((total, value) => total + value, 0);
    const countOf = (values, face) => values.filter(value => value === face).length;
    const mostAlike = values => Math.max(...values.map(value => countOf(values, value)));
    const hasRun = (values, length) => [1, 2, 3, 4, 5, 6].some(start =>
        Array.from({ length }, (_, i) => start + i).every(face => values.includes(face)));
    const isFullHouse = values => new Set(values).size === 2 && mostAlike(values) === 3;

    // `average` is roughly what each box earns in a well played game. The computer uses it
    // to avoid wasting a good box on a poor roll.
    const BOXES = [
        ...['Ones', 'Twos', 'Threes', 'Fours', 'Fives', 'Sixes'].map((name, i) => ({
            name,
            isNumber: true,
            score: values => countOf(values, i + 1) * (i + 1),
            average: [2.1, 5.3, 8.6, 12.2, 15.7, 19.2][i]
        })),
        { name: 'Three of a kind', score: values => (mostAlike(values) >= 3 ? sum(values) : 0), average: 21.7 },
        { name: 'Four of a kind', score: values => (mostAlike(values) >= 4 ? sum(values) : 0), average: 13.1 },
        { name: 'Full house', score: values => (isFullHouse(values) ? 25 : 0), average: 22.6 },
        { name: 'Small straight', score: values => (hasRun(values, 4) ? 30 : 0), average: 29.5 },
        { name: 'Large straight', score: values => (hasRun(values, 5) ? 40 : 0), average: 32.7 },
        { name: 'Yacht', score: values => (mostAlike(values) === 5 ? 50 : 0), average: 16.9 },
        { name: 'Chance', score: sum, average: 22 }
    ];
    const NUMBER_BOXES = BOXES.filter(box => box.isNumber);

    const diceArea = document.getElementById('dice');
    const scorecard = document.getElementById('scorecard');
    const rollsLabel = document.getElementById('rolls-left');
    const rollButton = document.getElementById('roll');

    // state is 'free', or 'kept' to leave it out of the next roll
    const dice = JG.dice.createSet(5, toggle);
    diceArea.append(...dice.map(die => die.element));

    let rollsLeft = ROLLS;

    const game = JG.createDiceGame({
        id: 'yacht',
        newPlayer: () => ({ boxes: new Map() }), // points by box, once filled in
        onTurn,
        soloResult: ({ score }) => `You scored ${score}!`,
        computerStep,
        render,
        getState: () => ({
            rollsLeft,
            dice: JG.dice.getState(dice),
            // Each player's points in the order of BOXES, with null for an empty box
            boxes: game.players.map(player => BOXES.map(box => player.boxes.get(box) ?? null))
        }),
        setState(state) {
            ({ rollsLeft } = state);
            JG.dice.setState(dice, state.dice);
            game.players.forEach((player, i) => {
                const filled = BOXES.map((box, j) => [box, state.boxes[i][j]]);
                player.boxes = new Map(filled.filter(([, points]) => points !== null));
            });
        }
    });

    const values = () => dice.map(die => die.value);
    const hasRolled = () => rollsLeft < ROLLS;
    const numberPoints = player => sum(NUMBER_BOXES.map(box => player.boxes.get(box) ?? 0));
    const bonus = player => (numberPoints(player) >= BONUS_GOAL ? BONUS : 0);

    // ---- Turns ----

    function onTurn() {
        rollsLeft = ROLLS;
        for (const die of dice) die.state = 'free';
    }

    function roll() {
        JG.dice.throwDice(dice.filter(die => die.state === 'free'));
        rollsLeft--;
        if (!game.isHuman) game.say('');
        else game.say(rollsLeft > 0 ? 'Click dice to keep and roll the rest, or pick a box to score.' : 'Pick a box to score.');
        game.update();
    }

    function toggle(die) {
        die.state = die.state === 'kept' ? 'free' : 'kept';
        game.render();
    }

    function fill(box) {
        const { player } = game;
        const points = box.score(values());
        player.boxes.set(box, points);
        player.score = sum([...player.boxes.values()]) + bonus(player);
        if (game.players.every(({ boxes }) => boxes.size === BOXES.length)) game.showResult();
        else game.startTurn(game.nextIndex(), `${player.name} scored ${points} in ${box.name}.`);
    }

    // ---- Computer player ----
    // Works out the best dice to keep by going through every way the remaining rolls
    // could turn out. Dice are sorted, so the same hand is only worked out once.

    function computerStep() {
        if (!hasRolled()) return roll();
        const { keep, box } = plan();
        if (box) return fill(box);
        const wanted = [...keep];
        for (const die of dice) {
            const i = wanted.indexOf(die.value);
            die.state = i >= 0 ? 'kept' : 'free';
            if (i >= 0) wanted.splice(i, 1);
        }
        game.render();
        game.think(roll);
    }

    // What filling a box is worth, compared with what it would earn on average.
    function worth(box, hand) {
        const gain = box.score(hand) - box.average;
        // Points in number boxes also count towards the bonus.
        return box.isNumber ? gain * (1 + BONUS / BONUS_GOAL) : gain;
    }

    // Returns { box } to fill one in now, or { keep } with the values to keep.
    function plan() {
        const open = BOXES.filter(box => !game.player.boxes.has(box));
        const known = new Map();
        const remember = (key, work) => {
            if (!known.has(key)) known.set(key, work());
            return known.get(key);
        };

        const fillValue = hand => Math.max(...open.map(box => worth(box, hand)));

        // The value of rolling enough dice to complete a hand, with `rolls` left after that.
        const rollValue = (kept, rolls) => remember(`${rolls}:${kept.join('')}`, () => {
            if (kept.length === dice.length) return handValue(kept, rolls);
            return sum([1, 2, 3, 4, 5, 6].map(face => rollValue([...kept, face].sort(), rolls))) / 6;
        });

        const handValue = (hand, rolls) => (rolls === 0 ? fillValue(hand)
            : Math.max(fillValue(hand), ...waysToKeep(hand).map(kept => rollValue(kept, rolls - 1))));

        const hand = values().sort();
        const best = open.reduce((a, b) => (worth(b, hand) > worth(a, hand) ? b : a));
        if (rollsLeft === 0) return { box: best };
        const options = waysToKeep(hand).map(keep => ({ keep, value: rollValue(keep, rollsLeft - 1) }));
        const keep = options.reduce((a, b) => (b.value > a.value ? b : a));
        return keep.value > worth(best, hand) ? keep : { box: best };
    }

    // Every choice of dice to keep, leaving out keeping them all.
    function waysToKeep(hand) {
        const ways = new Map();
        for (let choice = 0; choice < 2 ** hand.length - 1; choice++) {
            const kept = hand.filter((_, i) => choice & (1 << i));
            ways.set(kept.join(''), kept);
        }
        return [...ways.values()];
    }

    // ---- Drawing ----

    function render() {
        const { isHuman } = game;
        const canChoose = isHuman && hasRolled();
        diceArea.classList.toggle('waiting', !hasRolled());
        for (const { element, state } of dice) {
            element.setAttribute('aria-pressed', state === 'kept');
            element.disabled = !canChoose || rollsLeft === 0;
        }
        rollsLabel.textContent = rollsLeft;

        const left = dice.filter(die => die.state === 'free').length;
        rollButton.textContent = `Roll ${left} ${left === 1 ? 'Die' : 'Dice'}`;
        rollButton.disabled = !isHuman || rollsLeft === 0 || left === 0;
        renderScorecard(canChoose);
    }

    function renderScorecard(canChoose) {
        const head = createRow('', player => player.name);
        const rows = BOXES.map(box => createRow(box.name, player => {
            if (player.boxes.has(box)) return player.boxes.get(box);
            return canChoose && player === game.player ? createBoxButton(box) : '';
        }));
        const bonusRow = createRow(`Bonus (${BONUS_GOAL}+)`, player =>
            bonus(player) || `${numberPoints(player)}/${BONUS_GOAL}`);
        const totalRow = createRow('Total', player => player.score);
        bonusRow.className = totalRow.className = 'sum';
        rows.splice(NUMBER_BOXES.length, 0, bonusRow);
        scorecard.replaceChildren(head, ...rows, totalRow);
    }

    // A row of the scorecard, with a cell for each player.
    function createRow(name, contentFor) {
        const row = document.createElement('tr');
        const heading = document.createElement('th');
        heading.scope = 'row';
        heading.textContent = name;
        row.append(heading, ...game.players.map(player => {
            const cell = document.createElement(name ? 'td' : 'th');
            cell.classList.toggle('current', player === game.player);
            cell.append(contentFor(player));
            return cell;
        }));
        return row;
    }

    function createBoxButton(box) {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = box.score(values());
        button.setAttribute('aria-label', `Score ${button.textContent} in ${box.name}`);
        button.addEventListener('click', () => fill(box));
        return button;
    }

    rollButton.addEventListener('click', roll);

    game.resume();
})();
