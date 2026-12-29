// Draws the tiles' faces for Mahjong Solitaire, as SVG so that they look the same everywhere.
// Phones may not have the Mahjong characters that some computers do.
(() => {
    const RED = '#c0272d';
    const GREEN = '#1c7a43';
    const BLUE = '#23518f';
    const INK = '#26221c';

    // Where the shapes go for each number, as [column, row] in a 3 by 3 grid.
    const SPOTS = {
        1: [[1, 1]],
        2: [[1, 0], [1, 2]],
        3: [[0, 0], [1, 1], [2, 2]],
        4: [[0, 0], [2, 0], [0, 2], [2, 2]],
        5: [[0, 0], [2, 0], [1, 1], [0, 2], [2, 2]],
        6: [[0, 0], [2, 0], [0, 1], [2, 1], [0, 2], [2, 2]],
        7: [[0, 0], [1, 0], [2, 0], [1, 1], [0, 2], [1, 2], [2, 2]],
        8: [[0, 0], [1, 0], [2, 0], [0, 1], [2, 1], [0, 2], [1, 2], [2, 2]],
        9: [[0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [2, 1], [0, 2], [1, 2], [2, 2]]
    };
    const WINDS = [['East', '東', 'E'], ['South', '南', 'S'], ['West', '西', 'W'], ['North', '北', 'N']];
    const DRAGONS = [['Red dragon', '中', RED], ['Green dragon', '發', GREEN], ['White dragon']];
    const FLOWERS = [['Tulip', '🌷'], ['Rose', '🌹'], ['Sunflower', '🌻'], ['Blossom', '🌸']];
    const SEASONS = [['Spring', '🌱'], ['Summer', '☀️'], ['Autumn', '🍂'], ['Winter', '❄️']];

    const text = (content, x, y, size, color, weight = 700) =>
        `<text x="${x}" y="${y}" font-size="${size}" fill="${color}" font-weight="${weight}" text-anchor="middle">${content}</text>`;
    // The number or letter in the corner, for anyone who doesn't know the characters.
    const corner = (content, color) => text(content, 5.5, 10, 10, color, 800);

    function shapes(number, draw) {
        if (number === 1) return draw(16, 23, 1.9);
        return SPOTS[number].map(([column, row]) => draw(8 + column * 8.5, 16 + row * 9, 1, row)).join('');
    }

    const dot = (x, y, scale, row) => {
        const color = [BLUE, RED, GREEN][row ?? 1];
        return `<circle cx="${x}" cy="${y}" r="${3.6 * scale}" fill="${color}"/><circle cx="${x}" cy="${y}" r="${1.4 * scale}" fill="#fffdf6"/>`;
    };
    const stick = (x, y, scale, row) => {
        const color = row === 1 ? BLUE : GREEN;
        return `<rect x="${x - 1.7 * scale}" y="${y - 3.9 * scale}" width="${3.4 * scale}" height="${7.8 * scale}" rx="${1.5 * scale}" fill="${color}"/>`
            + `<path d="M${x - 1.7 * scale} ${y}h${3.4 * scale}" stroke="#fffdf6" stroke-width="${scale}"/>`;
    };

    const DRAW = {
        d: n => [`${n} of dots`, corner(n, INK) + shapes(n, dot)],
        b: n => [`${n} of bamboo`, corner(n, INK) + shapes(n, stick)],
        c: n => [`${n} of characters`, text(n, 15, 18, 17, INK, 800) + text('萬', 15, 35, 15, RED)],
        w: n => [`${WINDS[n - 1][0]} wind`, corner(WINDS[n - 1][2], INK) + text(WINDS[n - 1][1], 16.5, 31, 20, INK)],
        g: n => {
            const [name, character, color] = DRAGONS[n - 1];
            return [name, character ? text(character, 15, 29, 23, color)
                : `<rect x="6" y="8" width="18" height="24" rx="2" fill="none" stroke="${BLUE}" stroke-width="3"/>`];
        },
        f: n => [`${FLOWERS[n - 1][0]}, a flower`, corner('F', RED) + text(FLOWERS[n - 1][1], 15.5, 31, 17, INK)],
        s: n => [`${SEASONS[n - 1][0]}, a season`, corner('S', GREEN) + text(SEASONS[n - 1][1], 15.5, 31, 17, INK)]
    };

    // Returns { name, svg } for a face such as 'd5'.
    JG.mahjongFace = face => {
        const [name, content] = DRAW[face[0]](Number(face[1]));
        return { name, svg: `<svg viewBox="0 0 30 40" aria-hidden="true">${content}</svg>` };
    };
})();
