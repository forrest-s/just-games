// Draws the two seas for Sea Battle. Used for games against the computer and online.
//   onFire(cell)     the player picked somewhere to fire
//   onReady(fleet)   the player has placed their ships
// Returns { render(state), place(fleet), describe(state, names) }, where the state has the
// `moves` and `first` player, `seat` for which player this is, `canFire`, and everything from
// view() in rules.js.
JG.createSeaBattle = ({ onFire, onReady }) => {
    const { SIZE, SHIPS, cellsOf, isValidFleet, randomFleet } = JG.seaBattle;
    const find = id => document.getElementById(id);

    let fleet = null; // the player's ships while they are placing them, or null

    const theirs = createSea(find('their-sea'), cell => onFire(cell));
    const mine = createSea(find('my-sea'), turnShip);

    function createSea(element, onPick) {
        let current = 0; // the cell the keyboard is on
        const cells = Array.from({ length: SIZE * SIZE }, (_, cell) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'water';
            button.style.gridArea = `${Math.floor(cell / SIZE) + 1} / ${cell % SIZE + 1}`;
            button.addEventListener('click', () => {
                if (button.getAttribute('aria-disabled') === 'false') onPick(cell);
            });
            return button;
        });
        element.append(...cells);

        element.addEventListener('keydown', event => {
            const from = cells.indexOf(document.activeElement);
            if (from < 0) return;
            const to = JG.puzzle.arrowTarget(event.key, from, SIZE, SIZE);
            if (to === null) return;
            event.preventDefault();
            if (event.shiftKey && element.id === 'my-sea' && fleet) {
                const ship = shipAt(from);
                if (ship >= 0 && to !== from && moveShip(ship, fleet[ship][0] + to - from)) focus(to);
            } else {
                focus(to);
            }
        });

        function focus(cell) {
            cells[current].tabIndex = -1;
            cells[cell].tabIndex = 0;
            current = cell;
            cells[cell].focus();
        }

        return {
            element,
            cells,
            // `ships` are { ship, place, isSunk } and `shots` are { cell, isHit }. `isOpen` says
            // which cells can be picked, and `newest` is the last shot.
            draw({ ships, shots, isOpen, newest }) {
                element.querySelectorAll('.ship').forEach(ship => ship.remove());
                element.append(...ships.map(({ ship, place: [cell, isDown], isSunk }) => {
                    const shape = document.createElement('span');
                    const { length } = SHIPS[ship];
                    shape.className = `ship${isSunk ? ' sunk' : ''}`;
                    shape.style.gridRow = `${Math.floor(cell / SIZE) + 1} / span ${isDown ? length : 1}`;
                    shape.style.gridColumn = `${cell % SIZE + 1} / span ${isDown ? 1 : length}`;
                    return shape;
                }));
                const fired = new Map(shots.map(({ cell, isHit }) => [cell, isHit]));
                const shipOn = new Map(ships.flatMap(({ ship, place }) => cellsOf(ship, place).map(cell => [cell, SHIPS[ship].name])));
                cells.forEach((button, cell) => {
                    const shot = fired.get(cell);
                    button.dataset.shot = shot === undefined ? '' : shot ? 'hit' : 'miss';
                    button.classList.toggle('newest', cell === newest);
                    button.setAttribute('aria-disabled', !isOpen(cell));
                    button.tabIndex = cell === current ? 0 : -1;
                    const notes = [shipOn.get(cell), shot === undefined ? '' : shot ? 'hit' : 'miss'].filter(Boolean).join(', ');
                    button.setAttribute('aria-label', `Row ${Math.floor(cell / SIZE) + 1}, column ${cell % SIZE + 1}${notes && `: ${notes}`}`);
                });
            }
        };
    }

    // ---- Placing ships ----

    const shipAt = cell => fleet.findIndex((place, ship) => cellsOf(ship, place).includes(cell));

    function tryPlace(ship, place) {
        const changed = fleet.map((old, i) => (i === ship ? place : old));
        if (!isValidFleet(changed)) return false;
        fleet = changed;
        drawPlacing();
        return true;
    }

    // Moves by its top or left end, if that keeps it in the same row or column of the sea.
    const moveShip = (ship, cell) => tryPlace(ship, [cell, fleet[ship][1]]);

    // Turns a ship around the end nearest the corner. If there isn't room, moves it as little
    // as it can.
    function turnShip(cell) {
        const ship = fleet ? shipAt(cell) : -1;
        if (ship < 0) return;
        const [start, isDown] = fleet[ship];
        const distance = other => Math.abs(Math.floor(other / SIZE) - Math.floor(start / SIZE)) + Math.abs(other % SIZE - start % SIZE);
        const nearest = Array.from({ length: SIZE * SIZE }, (_, i) => i).sort((a, b) => distance(a) - distance(b));
        nearest.some(other => tryPlace(ship, [other, !isDown]));
    }

    function drawPlacing() {
        mine.draw({
            ships: fleet.map((place, ship) => ({ ship, place })), shots: [], isOpen: cell => shipAt(cell) >= 0
        });
    }

    let drag = null; // { ship, row, column, hasMoved }, with which part of the ship was picked up
    let wasDragged = false;

    function placeOf(event) {
        const box = mine.element.getBoundingClientRect();
        const at = (position, start, length) => Math.floor((position - start) / length * SIZE);
        return { row: at(event.clientY, box.top, box.height), column: at(event.clientX, box.left, box.width) };
    }

    mine.element.addEventListener('pointerdown', event => {
        wasDragged = false;
        if (!fleet || event.button !== 0 || !event.isPrimary) return;
        const { row, column } = placeOf(event);
        const ship = shipAt(row * SIZE + column);
        if (ship < 0) return;
        const [cell] = fleet[ship];
        drag = { ship, row: row - Math.floor(cell / SIZE), column: column - cell % SIZE };
    });
    // On the whole page, so the ship follows a pointer that leaves the sea.
    window.addEventListener('pointermove', event => {
        if (!drag || !fleet) return;
        const { row, column } = placeOf(event);
        const [cell, isDown] = fleet[drag.ship];
        const longest = SIZE - SHIPS[drag.ship].length;
        const clamp = (value, most) => Math.min(most, Math.max(0, value));
        const to = clamp(row - drag.row, isDown ? longest : SIZE - 1) * SIZE + clamp(column - drag.column, isDown ? SIZE - 1 : longest);
        if (to === cell) return;
        wasDragged = true;
        moveShip(drag.ship, to);
    });
    for (const type of ['pointerup', 'pointercancel']) window.addEventListener(type, () => { drag = null; });
    // Letting go after a drag also counts as a click, which would turn the ship.
    mine.element.addEventListener('click', event => {
        if (wasDragged) event.stopPropagation();
        wasDragged = false;
    }, { capture: true });

    find('shuffle').addEventListener('click', () => {
        fleet = randomFleet();
        drawPlacing();
    });
    find('ready').addEventListener('click', () => onReady(fleet));

    // ---- Playing ----

    function listShips(element, sunk) {
        element.replaceChildren(...SHIPS.map(({ name, length }, ship) => {
            const item = document.createElement('li');
            const isSunk = sunk.some(other => other.ship === ship);
            const text = document.createElement(isSunk ? 's' : 'span');
            text.textContent = `${name} ${length}`;
            item.append(text);
            if (isSunk) item.setAttribute('aria-label', `${name}, sunk`);
            return item;
        }));
    }

    const playerOf = ({ first }, i) => (i % 2 === 0 ? first : 3 - first);

    function render(state) {
        const { seat, moves, ready, fleets, hits, sunk, canFire, isOver } = state;
        const other = 3 - seat;
        const hasStarted = !ready.includes(false);
        const isPlacing = !ready[seat - 1] && !isOver;
        find('their-side').hidden = !hasStarted;
        find('placing').hidden = !isPlacing;
        find('my-ships').hidden = !hasStarted;
        if (isPlacing) {
            fleet ??= randomFleet();
            drawPlacing();
            return;
        }
        fleet = null;

        const shotsBy = player => moves.map((cell, i) => ({ cell, isHit: hits[i], player: playerOf(state, i) }))
            .filter(shot => shot.player === player);
        const shipsOf = player => {
            const down = sunk[player - 1];
            const known = fleets[player - 1]?.map((place, ship) => ({ ship, place })) ?? down;
            return known.map(({ ship, place }) => ({ ship, place, isSunk: down.some(other => other.ship === ship) }));
        };
        const myShots = shotsBy(seat);
        const tried = new Set(myShots.map(({ cell }) => cell));
        theirs.draw({
            ships: shipsOf(other), shots: myShots, isOpen: cell => canFire && !tried.has(cell), newest: myShots.at(-1)?.cell
        });
        const theirShots = shotsBy(other);
        mine.draw({ ships: shipsOf(seat), shots: theirShots, isOpen: () => false, newest: theirShots.at(-1)?.cell });
        theirs.element.classList.toggle('active', canFire);
        listShips(find('their-ships'), sunk[other - 1]);
        listShips(find('my-ships'), sunk[seat - 1]);
    }

    // What the last move did, such as "You sank their Cruiser!"
    function describe(state, friend) {
        const { moves, hits, sunk, seat } = state;
        if (moves.length === 0) return '';
        const isMine = playerOf(state, moves.length - 1) === seat;
        const cell = moves.at(-1);
        const down = sunk[(isMine ? 3 - seat : seat) - 1].find(({ ship, place }) => cellsOf(ship, place).includes(cell));
        const who = isMine ? 'You' : friend;
        if (down) return `${who} sank ${isMine ? 'their' : 'your'} ${SHIPS[down.ship].name}! `;
        return `${who} ${hits.at(-1) ? 'hit!' : 'missed.'} `;
    }

    return { render, describe, place(ships) { fleet = ships; } };
};
