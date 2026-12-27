// Helpers for puzzles played on a grid, such as Sudoku and Minesweeper.
JG.puzzle = {
    formatTime(ms) {
        const seconds = Math.floor(ms / 1000);
        return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
    },

    // A clock shown in `element`. It pauses while the page is out of sight.
    createTimer(element) {
        let elapsed = 0;
        let last = 0;
        let interval = null;

        const show = () => { element.textContent = JG.puzzle.formatTime(elapsed); };
        const tick = () => {
            const now = performance.now();
            if (!document.hidden) elapsed += Math.min(now - last, 1000);
            last = now;
            show();
        };

        return {
            get elapsed() { return elapsed; },
            start() {
                if (interval !== null) return;
                last = performance.now();
                interval = setInterval(tick, 250);
            },
            stop() {
                if (interval === null) return;
                tick();
                clearInterval(interval);
                interval = null;
            },
            reset(to = 0) {
                clearInterval(interval);
                interval = null;
                elapsed = to;
                show();
            }
        };
    },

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
