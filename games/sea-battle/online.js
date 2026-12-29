// Sea Battle against someone on another device. The server keeps each fleet to itself until
// the game is over.
(() => {
    let round = null;

    const seas = JG.createSeaBattle({
        onFire: cell => page.play(cell),
        onReady: fleet => page.setUp(fleet)
    });
    const stateOf = (game, canPlay = false) => ({ ...game, first: game.firstSeat, canFire: canPlay, isOver: game.winner !== null });

    const page = JG.openOnlinePage({
        id: 'sea-battle',
        setting: 'Place your ships, then press Ready.',
        render(game, { canPlay }) {
            if (game.round !== round) seas.place(null); // new ships for a rematch
            round = game.round;
            seas.render(stateOf(game, canPlay));
        },
        say: (game, { nameOf, isMine }) =>
            `${seas.describe(stateOf(game), nameOf(3 - game.seat))}${isMine ? 'Your turn to fire.' : `${nameOf(3 - game.seat)}'s turn.`}`
    });
})();
