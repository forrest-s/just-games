// Dice elements, shared by every dice game.
JG.dice = {
    // Which cells of a 3 by 3 grid have a pip, counting from the top left.
    pips: {
        1: [5],
        2: [1, 9],
        3: [1, 5, 9],
        4: [1, 3, 7, 9],
        5: [1, 3, 5, 7, 9],
        6: [1, 3, 4, 6, 7, 9]
    },

    roll: () => Math.floor(Math.random() * 6) + 1,

    // Builds a die. Its look comes from dice.css and the chosen dice style.
    createElement(value, { tag = 'div' } = {}) {
        const element = document.createElement(tag);
        element.className = 'die';
        if (tag === 'button') element.type = 'button';
        for (let cell = 1; cell <= 9; cell++) element.append(document.createElement('i'));
        this.setValue(element, value);
        return element;
    },

    setValue(element, value) {
        [...element.children].forEach((cell, i) => {
            cell.classList.toggle('pip', this.pips[value].includes(i + 1));
        });
        element.setAttribute('aria-label', `Die showing ${value}`);
    },

    // Builds the dice for a game, as buttons if they can be clicked. Games change `state`.
    createSet(count, onClick) {
        return Array.from({ length: count }, (_, i) => {
            const element = this.createElement(i + 1, { tag: onClick ? 'button' : 'div' });
            const die = { value: i + 1, state: 'free', element };
            if (onClick) element.addEventListener('click', () => onClick(die));
            else element.setAttribute('role', 'img');
            return die;
        });
    },

    // Gives each die a new random value.
    throwDice(dice) {
        for (const die of dice) {
            die.value = this.roll();
            this.setValue(die.element, die.value);
            this.animate(die.element);
        }
    },

    // What to save for a set of dice, and how to put it back.
    getState: dice => dice.map(({ value, state }) => ({ value, state })),

    setState(dice, saved) {
        dice.forEach((die, i) => {
            ({ value: die.value, state: die.state } = saved[i]);
            this.setValue(die.element, die.value);
        });
    },

    // Plays the rolling animation, restarting it if it is already running.
    animate(element) {
        element.classList.remove('rolling');
        void element.offsetWidth; // makes the browser notice the class was removed
        element.classList.add('rolling');
    }
};
