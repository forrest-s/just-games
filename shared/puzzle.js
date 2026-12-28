// Helpers for puzzles played on a grid, such as Sudoku and Minesweeper.
JG.puzzle = {
    // The cell an arrow key leads to, or null for any other key. Stops at the edges.
    arrowTarget(key, index, columns, rows) {
        const step = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[key];
        if (!step) return null;
        const row = Math.floor(index / columns) + step[0];
        const column = index % columns + step[1];
        return row < 0 || row >= rows || column < 0 || column >= columns ? index : row * columns + column;
    },

    // Asks before a change of difficulty throws away a game in progress. Puts the menu
    // back and returns false if the player would rather keep playing.
    confirmLevel(select, currentLevel, isPlaying) {
        if (!isPlaying || window.confirm('Changing the difficulty starts a new game. Leave this one?')) return true;
        select.value = currentLevel;
        return false;
    }
};
