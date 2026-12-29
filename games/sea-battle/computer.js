// The computer player for Sea Battle. It only knows what a person would: which of its shots
// hit, and the ships it has sunk.
//   easy    fires at random
//   medium  after a hit, tries the cells next to it
//   hard    works out where the ships left could be, and fires at the likeliest cell
JG.chooseShot = (() => {
    const { SIZE, SHIPS, cellsOf } = JG.seaBattle;
    const pick = list => list[Math.floor(Math.random() * list.length)];

    const beside = cell => [
        ...(cell % SIZE > 0 ? [cell - 1] : []), ...(cell % SIZE < SIZE - 1 ? [cell + 1] : []),
        ...(cell >= SIZE ? [cell - SIZE] : []), ...(cell < SIZE * (SIZE - 1) ? [cell + SIZE] : [])
    ];

    // `sunk` has a { ship, place } for each ship that has gone down.
    return ({ shots, hits, sunk }, level) => {
        const open = Array.from({ length: SIZE * SIZE }, (_, cell) => cell).filter(cell => !shots.includes(cell));
        if (level === 'easy') return pick(open);

        const done = new Set(sunk.flatMap(({ ship, place }) => cellsOf(ship, place)));
        const wounded = shots.filter((cell, i) => hits[i] && !done.has(cell)); // hit, but not sunk
        if (level === 'medium') {
            const near = open.filter(cell => beside(cell).some(other => wounded.includes(other)));
            return pick(near.length > 0 ? near : open);
        }

        // Counts the ways each ship left could lie, favoring ones through cells already hit.
        const blocked = new Set([...shots.filter((_, i) => !hits[i]), ...done]);
        const chances = Array(SIZE * SIZE).fill(0);
        for (const ship of SHIPS.keys()) {
            if (sunk.some(other => other.ship === ship)) continue;
            for (let cell = 0; cell < SIZE * SIZE; cell++) {
                for (const isDown of [false, true]) {
                    const cells = cellsOf(ship, [cell, isDown]);
                    if (!cells || cells.some(other => blocked.has(other))) continue;
                    const known = cells.filter(other => wounded.includes(other)).length;
                    if (wounded.length > 0 && known === 0) continue;
                    for (const other of cells) chances[other] += 20 ** known;
                }
            }
        }
        const best = Math.max(...open.map(cell => chances[cell]));
        return pick(open.filter(cell => chances[cell] === best));
    };
})();
