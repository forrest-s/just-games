// Checkers against someone on another device.
(() => {
    const { legalMoves, jumpedBy, replay } = JG.checkers;
    let viewer = 1;

    const board = JG.createCheckersBoard(document.getElementById('board'), path => page.play(path));

    const page = JG.openOnlinePage({
        id: 'checkers',
        marker(seat) {
            const piece = document.createElement('span');
            piece.className = 'piece';
            piece.dataset.player = seat;
            return piece;
        },
        render({ moves, firstSeat, seat }, { canPlay }) {
            if (seat !== viewer) board.turnTo(viewer = seat);
            const { cells } = replay(moves, firstSeat);
            board.render({ cells, player: canPlay ? seat : 0, last: moves.at(-1) ?? null });
        },
        moved: ({ moves }) => board.slide(moves.at(-1)),
        say({ moves, firstSeat }, { isMine }) {
            if (!isMine) return null;
            const { cells, turn } = replay(moves, firstSeat);
            return jumpedBy(legalMoves(cells, turn)[0]).length > 0 ? 'Your turn. You have to jump.' : null;
        }
    });
})();
