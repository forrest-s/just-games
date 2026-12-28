// Runs the site's own scripts outside a browser, so tests check the code players get.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');

// A stand-in for the browser's localStorage. `saved` holds what is in it at the start, by key.
function createLocalStorage(saved) {
    const items = new Map(Object.entries(saved).map(([key, value]) => [`justgames:${key}`, JSON.stringify(value)]));
    return {
        getItem: key => items.get(key) ?? null,
        setItem: (key, value) => { items.set(key, String(value)); }
    };
}

// Opens a "page" with the records code on it and returns its JG object.
// Passing the same `localStorage` again is like reloading the page.
function openPage({ saved = {}, localStorage = createLocalStorage(saved) } = {}) {
    const page = { URL, localStorage, document: { currentScript: { src: 'https://example.test/shared/core.js' } } };
    page.window = page;
    vm.createContext(page);
    for (const file of ['core', 'timer', 'records', 'games']) {
        const name = path.join(root, 'shared', `${file}.js`);
        vm.runInContext(fs.readFileSync(name, 'utf8'), page, { filename: name });
    }
    return page.JG;
}

// Objects made inside the page never strictly equal ones made in a test, so compare copies.
const copy = value => JSON.parse(JSON.stringify(value));

module.exports = { copy, createLocalStorage, openPage };
