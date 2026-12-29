// The rules of Sea Battle. The server runs this same file for online games, so it can't use
// anything from the page.
//
// The sea is 100 cells, left to right and top to bottom. A fleet has one [cell, isDown] for
// each of SHIPS, in the same order, where the cell is the ship's top or left end.
JG.seaBattle = (() => {
    const SIZE = 10;
    const SHIPS = [
        { name: 'Carrier', length: 5 }, { name: 'Battleship', length: 4 }, { name: 'Cruiser', length: 3 },
        { name: 'Submarine', length: 3 }, { name: 'Destroyer', length: 2 }
    ];
    const HITS_TO_WIN = SHIPS.reduce((total, { length }) => total + length, 0);

    // The cells a ship covers, or null if it would leave the sea.
    function cellsOf(ship, [cell, isDown]) {
        const { length } = SHIPS[ship];
        const end = (isDown ? Math.floor(cell / SIZE) : cell % SIZE) + length;
        return end > SIZE ? null : Array.from({ length }, (_, i) => cell + i * (isDown ? SIZE : 1));
    }

    // Whether every ship is inside the sea, with none on top of another. They may touch.
    function isValidFleet(fleet) {
        if (!Array.isArray(fleet) || fleet.length !== SHIPS.length) return false;
        const isPlace = place => Array.isArray(place) && place.length === 2
            && Number.isInteger(place[0]) && place[0] >= 0 && place[0] < SIZE * SIZE && typeof place[1] === 'boolean';
        if (!fleet.every(isPlace)) return false;
        const cells = fleet.flatMap((place, ship) => cellsOf(ship, place) ?? [null]);
        return !cells.includes(null) && new Set(cells).size === cells.length;
    }

    function randomFleet() {
        for (;;) {
            const fleet = SHIPS.map(() => [Math.floor(Math.random() * SIZE * SIZE), Math.random() < 0.5]);
            if (isValidFleet(fleet)) return fleet;
        }
    }

    // What a list of shots has done to a fleet: { hits, sunk }, with whether each shot hit,
    // and the numbers of the ships that have sunk.
    function report(shots, fleet) {
        const ships = fleet.map((place, ship) => cellsOf(ship, place));
        const covered = new Set(ships.flat());
        return {
            hits: shots.map(cell => covered.has(cell)),
            sunk: SHIPS.map((_, ship) => ship).filter(ship => ships[ship].every(cell => shots.includes(cell)))
        };
    }

    const isBeaten = (shots, fleet) => report(shots, fleet).hits.filter(Boolean).length === HITS_TO_WIN;

    // What one player may see of a game. `moves` has both players' shots, who take turns from
    // `first`, and `fleets` is null for a player who hasn't placed theirs. Returns:
    //   ready   whether each player has placed their ships
    //   fleets  each fleet, or null for the other player's until the game is over
    //   hits    whether each move hit
    //   sunk    for each fleet, the { ship, place } of those that have gone down
    function view({ moves, first, fleets }, seat, isOver) {
        const isReady = fleets.every(Boolean);
        const byPlayer = [1, 2].map(player => moves.filter((_, i) => (i % 2 === 0) === (player === first)));
        const reports = isReady ? fleets.map((fleet, i) => report(byPlayer[1 - i], fleet)) : null;
        return {
            ready: fleets.map(Boolean),
            fleets: fleets.map((fleet, i) => (i + 1 === seat || (isOver && isReady) ? fleet : null)),
            hits: moves.map((_, i) => {
                const player = i % 2 === 0 ? first : 3 - first;
                return reports[2 - player].hits[Math.floor(i / 2)];
            }),
            sunk: fleets.map((fleet, i) => (reports ? reports[i].sunk.map(ship => ({ ship, place: fleet[ship] })) : []))
        };
    }

    return { SIZE, SHIPS, cellsOf, isValidFleet, randomFleet, report, isBeaten, view };
})();
