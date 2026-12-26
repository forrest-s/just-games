// The parts every turn-based dice game shares: choosing who plays, the scoreboard,
// whose turn it is, the computer's pauses and the result.
// A game supplies its rules and buttons; see games/pig/script.js for a short one.
//
// The page needs elements with these ids: setup, opponents (a select whose values are
// 'computer' or a number of players), start, game, message, roll, new-game, win-dialog,
// result and final-scores, plus scoreboard if the game doesn't show scores itself.
//
// options:
//   id              the game's id, used to remember the choice of players
//   onTurn()        gets ready for the current player's turn
//   render()        draws the game's own dice and buttons
//   computerStep()  the computer's next action, run after a pause whenever the game is
//                   drawn with update() on its turn
// optional:
//   onStart()       gets ready for a new game
//   newPlayer()     extra properties for each player
//   turnNote()      a message to add at the start of a turn
//   scoreText(player), scoreNote(player)  what the scoreboard shows, if not just the score
//   lowestWins      true if the lowest score wins
//   soloResult(player)  the result when playing alone
JG.createDiceGame = options => {
    const THINK_TIME = 1100; // ms between the computer's steps

    const setup = document.getElementById('setup');
    const board = document.getElementById('game');
    const opponents = document.getElementById('opponents');
    const scoreboard = document.getElementById('scoreboard');
    const message = document.getElementById('message');
    const rollButton = document.getElementById('roll');
    const winDialog = document.getElementById('win-dialog');

    let players = []; // { name, isComputer, score }
    let current = 0;
    let computerTimer = null;

    const format = points => points.toLocaleString('en-US');
    const scoreText = player => options.scoreText?.(player) ?? format(player.score);
    const say = text => { message.textContent = text; };

    function namesFor(choice) {
        if (choice === 'computer') return ['You', 'Computer'];
        if (choice === '1') return ['You'];
        return ['Player One', 'Player Two', 'Player Three', 'Player Four'].slice(0, Number(choice));
    }

    // ---- Turns ----

    function start() {
        JG.storage.set(`${options.id}.players`, opponents.value);
        players = namesFor(opponents.value).map(name =>
            ({ name, isComputer: name === 'Computer', score: 0, ...options.newPlayer?.() }));
        setup.hidden = true;
        board.hidden = false;
        options.onStart?.();
        startTurn(0);
        rollButton.focus();
    }

    function backToSetup() {
        clearTimeout(computerTimer);
        setup.hidden = false;
        board.hidden = true;
    }

    // Starts a player's turn. `news` says what happened just before it.
    function startTurn(index, news = '') {
        current = index;
        options.onTurn();
        const { name } = players[current];
        let turn = name === 'You' ? 'Your turn.' : `${name}'s turn.`;
        if (players.length === 1) turn = '';
        say([news, turn, options.turnNote?.()].filter(Boolean).join(' '));
        update();
    }

    const nextIndex = () => (current + 1) % players.length;

    // Draws everything and, on the computer's turn, lines up its next step.
    function update() {
        render();
        think(options.computerStep);
    }

    // Runs one of the computer's actions after a pause. Does nothing on a person's turn.
    function think(action) {
        clearTimeout(computerTimer);
        if (players[current].isComputer) computerTimer = setTimeout(action, THINK_TIME);
    }

    function showResult() {
        clearTimeout(computerTimer);
        const scores = players.map(player => player.score);
        const best = options.lowestWins ? Math.min(...scores) : Math.max(...scores);
        const winners = players.filter(player => player.score === best).map(player => player.name).join(' and ');
        let result = `${winners} ${scores.filter(score => score === best).length > 1 ? 'tied' : 'won'}!`;
        if (players.length === 1) result = options.soloResult(players[0]);
        document.getElementById('result').textContent = result;
        document.getElementById('final-scores').textContent = players.length === 1
            ? '' : players.map(player => `${player.name}: ${scoreText(player)}`).join(', ');
        render();
        winDialog.showModal();
    }

    // ---- Drawing ----

    function render() {
        scoreboard?.replaceChildren(...players.map((player, i) => {
            const item = document.createElement('li');
            if (i === current) item.setAttribute('aria-current', 'true');
            const score = document.createElement('strong');
            score.textContent = scoreText(player);
            item.append(player.name, score);
            if (options.scoreNote) {
                const note = document.createElement('small');
                note.textContent = options.scoreNote(player);
                item.append(note);
            }
            return item;
        }));
        options.render();
    }

    // ---- Buttons ----

    const savedPlayers = JG.storage.get(`${options.id}.players`);
    if ([...opponents.options].some(option => option.value === savedPlayers)) opponents.value = savedPlayers;

    document.getElementById('start').addEventListener('click', start);
    document.getElementById('new-game').addEventListener('click', backToSetup);
    winDialog.addEventListener('close', backToSetup);

    return {
        get players() { return players; },
        get player() { return players[current]; },
        get current() { return current; },
        get isHuman() { return !players[current].isComputer; },
        startTurn, nextIndex, render, update, think, showResult, say, format
    };
};
