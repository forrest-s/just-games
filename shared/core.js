// Loaded first on every page. Everything shared lives on the single global `JG`.
// These are plain scripts, not modules, so pages also work when opened as files.
window.JG = {
    // Absolute URL of the site root, so links work from any folder depth.
    root: new URL('../', document.currentScript.src).href,

    // All saved data goes through here. When accounts arrive, this is the
    // one place that needs to change.
    storage: {
        prefix: 'justgames:',
        get(key, fallback = null) {
            try {
                const value = localStorage.getItem(this.prefix + key);
                return value === null ? fallback : JSON.parse(value);
            } catch {
                return fallback;
            }
        },
        set(key, value) {
            try {
                localStorage.setItem(this.prefix + key, JSON.stringify(value));
            } catch {
                // Storage can be blocked or full; the site still works without it.
            }
        }
    }
};
