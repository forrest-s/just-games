// Four in a Row against someone on another device.
(() => {
    const { COLUMNS, ROWS, landing, winningLine } = JG.fourInARow;
    let cells = [];
    let last = null; // the last cell played

    const board = JG.createFourInARowBoard(document.getElementById('board'), column => {
        if (cells[column] === 0) page.play(column); // not full
    });

    const page = JG.openOnlinePage({
        id: 'four-in-a-row',
        marker(seat) {
            const disc = document.createElement('span');
            disc.className = 'disc';
            disc.dataset.player = seat;
            return disc;
        },
        render({ moves, firstSeat, seat }, { canPlay, nameOf }) {
            cells = Array(COLUMNS * ROWS).fill(0);
            last = null;
            moves.forEach((column, i) => {
                last = landing(cells, column);
                cells[last] = i % 2 === 0 ? firstSeat : 3 - firstSeat;
            });
            const winLine = (last !== null && winningLine(cells, last)) || null;
            board.render({ cells, winLine, player: canPlay ? seat : 0, nameOf });
        },
        moved: () => board.drop(last)
    });
})();
