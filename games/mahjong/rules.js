// The layouts and rules of Mahjong Solitaire.
//
// A layout is a list of places, each { x, y, z }. x and y count half tiles from the top left,
// so a tile is 2 wide and 2 tall and can sit across the ones around it. z is the layer.
// A place is free if nothing lies on it and its left or right side is open.
JG.mahjong = (() => {
    // A block of tiles: its layer, its top left corner in half tiles, and its size in tiles.
    const block = (z, x, y, columns, rows) => Array.from({ length: columns * rows }, (_, i) =>
        ({ x: x + i % columns * 2, y: y + Math.floor(i / columns) * 2, z }));

    // All but Turtle are 8 tiles wide, to fit a phone.
    const LAYOUTS = {
        easy: [...block(0, 0, 0, 8, 6), ...block(1, 2, 2, 6, 4)],
        medium: [...block(0, 0, 0, 8, 8), ...block(1, 2, 2, 6, 6), ...block(2, 4, 6, 4, 2)],
        hard: [
            ...block(0, 0, 0, 8, 8), ...block(1, 2, 1, 6, 7), ...block(2, 4, 2, 4, 6), ...block(3, 6, 2, 2, 6),
            ...block(4, 7, 6, 1, 2)
        ],
        turtle: [
            ...block(0, 2, 0, 12, 1), ...block(0, 6, 2, 8, 1), ...block(0, 4, 4, 10, 1), ...block(0, 2, 6, 12, 2),
            ...block(0, 4, 10, 10, 1), ...block(0, 6, 12, 8, 1), ...block(0, 2, 14, 12, 1),
            ...block(0, 0, 7, 1, 1), ...block(0, 26, 7, 2, 1),
            ...block(1, 8, 2, 6, 6), ...block(2, 10, 4, 4, 4), ...block(3, 12, 6, 2, 2), ...block(4, 13, 7, 1, 1)
        ]
    };

    // Which places block each one, worked out once: those on top, to the left and to the right.
    const NEIGHBORS = Object.fromEntries(Object.entries(LAYOUTS).map(([id, layout]) => {
        const find = isNext => layout.map((_, j) => j).filter(j => isNext(layout[j]));
        return [id, layout.map(({ x, y, z }) => ({
            above: find(other => other.z === z + 1 && Math.abs(other.x - x) < 2 && Math.abs(other.y - y) < 2),
            left: find(other => other.z === z && other.x === x - 2 && Math.abs(other.y - y) < 2),
            right: find(other => other.z === z && other.x === x + 2 && Math.abs(other.y - y) < 2)
        }))];
    }));

    // Each face is a suit and a number: dots, bamboo and characters 1 to 9, winds 1 to 4,
    // dragons 1 to 3, and one each of four flowers and four seasons.
    const SUITS = { d: 9, b: 9, c: 9, w: 4, g: 3 };
    const PLAIN = Object.entries(SUITS).flatMap(([suit, count]) => Array.from({ length: count }, (_, i) => `${suit}${i + 1}`));
    const PAIRS = [
        ...PLAIN.flatMap(face => [[face, face], [face, face]]), ['f1', 'f2'], ['f3', 'f4'], ['s1', 's2'], ['s3', 's4']
    ];

    // Any flower goes with any flower, and any season with any season.
    const isMatch = (a, b) => a === b || (a[0] === b[0] && (a[0] === 'f' || a[0] === 's'));

    // `left` says for each place whether its tile is still there.
    function isFree(id, left, i) {
        const { above, left: before, right } = NEIGHBORS[id][i];
        const isClear = places => places.every(j => !left[j]);
        return left[i] && isClear(above) && (isClear(before) || isClear(right));
    }

    const freePlaces = (id, left) => left.map((_, i) => i).filter(i => isFree(id, left, i));

    // Every pair that can be taken now.
    function findMatches(id, faces, left) {
        const free = freePlaces(id, left);
        return free.flatMap((a, n) => free.slice(n + 1).filter(b => isMatch(faces[a], faces[b])).map(b => [a, b]));
    }

    function shuffled(list) {
        const result = [...list];
        for (let i = result.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [result[i], result[j]] = [result[j], result[i]];
        }
        return result;
    }

    // Puts pairs of faces on the places still in play so that they can all be cleared, by taking
    // the places away two free ones at a time and giving each two a pair. Returns the faces, with
    // null for the empty places, or null if there is no way to clear them, such as when the
    // last two tiles are on top of each other.
    function arrange(id, left, pairs) {
        for (let attempt = 0; attempt < 200; attempt++) {
            const faces = left.map(() => null);
            const remaining = [...left];
            const queue = shuffled(pairs);
            while (queue.length > 0) {
                const [a, b] = shuffled(freePlaces(id, remaining));
                if (b === undefined) break;
                [faces[a], faces[b]] = shuffled(queue.pop());
                remaining[a] = remaining[b] = false;
            }
            if (queue.length === 0) return faces;
        }
        return null;
    }

    function deal(id) {
        const layout = LAYOUTS[id];
        return arrange(id, layout.map(() => true), shuffled(PAIRS).slice(0, layout.length / 2));
    }

    // New faces for the tiles that are left, or null if no order could clear them.
    function reshuffle(id, faces, left) {
        const pairs = [];
        const waiting = [];
        for (const face of faces.filter((_, i) => left[i])) {
            const i = waiting.findIndex(other => isMatch(other, face));
            if (i < 0) waiting.push(face);
            else pairs.push([waiting.splice(i, 1)[0], face]);
        }
        const arranged = arrange(id, left, pairs);
        return arranged && faces.map((face, i) => arranged[i] ?? face);
    }

    return { LAYOUTS, PLAIN, isMatch, isFree, findMatches, deal, reshuffle };
})();
