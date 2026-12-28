// The clock used by games that record a time.
JG.timer = {
    format(ms) {
        const seconds = Math.floor(ms / 1000);
        return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
    },

    // A clock shown in `element`, if there is one. It pauses while the page is out of sight.
    create(element) {
        let elapsed = 0;
        let last = 0;
        let interval = null;

        const show = () => { if (element) element.textContent = JG.timer.format(elapsed); };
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
    }
};
